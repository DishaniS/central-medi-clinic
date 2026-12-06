from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from threading import Barrier
from unittest.mock import patch
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db import connections, close_old_connections, OperationalError, transaction
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient
from .models import PharmaceuticalItem, Category
from .validation import validate_and_save
from .concurrency import record_version, StaleRecord

@override_settings(PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'])
class ConditionalWritesTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user('version-user', password='test-only')
        self.client = APIClient(enforce_csrf_checks=True)
        self.client.force_login(self.user)
        token = self.client.get('/api/auth/csrf/').json()['csrfToken']
        self.client.credentials(HTTP_X_CSRFTOKEN=token)
        self.item = validate_and_save(PharmaceuticalItem(category=Category.objects.first(), brand_name='Bexitil 500', generic_name='Cefuroxime', manufacturing_date=date(2025,1,1), expiry_date=date(2027,1,1), remaining_expiry_units='10 boxes'))
        self.url = f'/api/items/{self.item.pk}/'
        self.version = record_version(self.item)

    def send(self, method='patch', data=None, version=None, url=None):
        return getattr(self.client, method)(url or self.url, data, format='json', **({'HTTP_IF_MATCH': version} if version is not None else {}))

    def test_detail_and_list_supply_identical_strong_version(self):
        response = self.client.get(self.url)
        self.assertEqual(response['ETag'], self.version)
        self.assertEqual(response.json()['record_version'], self.version)
        self.assertEqual(self.client.get('/api/items/').json()['results'][0]['record_version'], self.version)

    def test_all_existing_record_mutations_require_precondition(self):
        for method in ['patch','put','delete','post']:
            with self.subTest(method=method):
                response = self.send(method, {} if method != 'delete' else None, url=self.url+'restore/' if method=='post' else None)
                self.assertEqual(response.status_code,428)
                self.assertEqual(response.json()['code'],'precondition_required')

    def test_invalid_preconditions_reject_wildcard_weak_multiple_and_garbage(self):
        for token in ['*','W/'+self.version,self.version+','+self.version,'garbage','']:
            with self.subTest(token=token):
                self.assertEqual(self.send(data={'brand_name':'No'},version=token).status_code,400)
        self.item.refresh_from_db();self.assertEqual(self.item.brand_name,'Bexitil 500')

    def test_stale_same_and_different_field_edits_are_rejected_atomically(self):
        response=self.send(data={'remaining_expiry_units':'7 boxes'},version=self.version)
        self.assertEqual(response.status_code,200)
        for payload in [{'remaining_expiry_units':'old edit'},{'brand_name':'Different field'}]:
            rejected=self.send(data=payload,version=self.version)
            self.assertEqual(rejected.status_code,412)
            self.assertEqual(rejected.json()['code'],'record_conflict')
        self.item.refresh_from_db();self.assertEqual(self.item.remaining_expiry_units,'7 boxes');self.assertEqual(self.item.brand_name,'Bexitil 500')

    def test_explicitly_reviewed_version_can_be_submitted_without_automatic_retry(self):
        first=self.send(data={'brand_name':'Client A'},version=self.version)
        latest=self.client.get(self.url).json()
        second=self.send(data={'remaining_expiry_units':'3 boxes'},version=latest['record_version'])
        self.assertEqual(second.status_code,200)
        self.assertNotEqual(first.json()['record_version'],second.json()['record_version'])
        self.item.refresh_from_db();self.assertEqual(self.item.brand_name,'Client A')

    def test_archive_restore_and_repeated_stale_actions(self):
        self.assertEqual(self.send('delete',version=self.version).status_code,204)
        self.assertEqual(self.send('patch',{'brand_name':'Late'},self.version).status_code,412)
        self.assertEqual(self.send('post',{},self.version,self.url+'restore/').status_code,412)
        current=self.client.get('/api/items/archived/').json()['results'][0]['record_version']
        restored=self.send('post',{},current,self.url+'restore/')
        self.assertEqual(restored.status_code,200)
        self.assertEqual(self.send('post',{},current,self.url+'restore/').status_code,412)
        self.assertEqual(self.send('delete',version=self.version).status_code,412)

    def test_fresh_precondition_cannot_update_archived_record(self):
        self.send('delete',version=self.version)
        self.item.refresh_from_db()
        response=self.send(data={'brand_name':'Invalid'},version=record_version(self.item))
        self.assertEqual(response.status_code,404)

    def test_version_metadata_and_validation_cannot_be_manipulated(self):
        for data in [{'record_version':'fake'},{'updated_at':'2030-01-01T00:00:00Z'},{'brand_name':''}]:
            self.assertEqual(self.send(data=data,version=self.version).status_code,400)
            self.item.refresh_from_db();self.assertEqual(record_version(self.item),self.version)

    def test_frozen_and_backwards_clock_still_advances_timestamp(self):
        stamp=self.item.updated_at
        with patch('django.utils.timezone.now',return_value=stamp-timedelta(days=1)):
            response=self.send(data={'brand_name':'Changed'},version=self.version)
        self.assertEqual(response.status_code,200)
        self.item.refresh_from_db();self.assertGreater(self.item.updated_at,stamp)
        self.assertNotEqual(record_version(self.item),self.version)

    def test_model_stale_instance_cannot_bypass_api_guard(self):
        other=PharmaceuticalItem.objects.get(pk=self.item.pk)
        other.brand_name='Model change';validate_and_save(other)
        self.item.brand_name='Obsolete'
        with self.assertRaises(StaleRecord):validate_and_save(self.item)
        other.refresh_from_db();self.assertEqual(other.brand_name,'Model change')

    def test_admin_edit_advances_version_and_rejects_stale_frontend(self):
        instance=PharmaceuticalItem.objects.get(pk=self.item.pk)
        instance.remaining_expiry_units='Admin change'
        request=type('Request',(),{'user':self.user})()
        admin.site._registry[PharmaceuticalItem].save_model(request,instance,None,True)
        self.assertNotEqual(record_version(instance),self.version)
        self.assertEqual(self.send(data={'brand_name':'Stale frontend'},version=self.version).status_code,412)

    def test_admin_post_rejects_missing_or_stale_review_version(self):
        model_admin=admin.site._registry[PharmaceuticalItem]
        request=type('Request',(),{'user':self.user})()
        form=model_admin.get_form(request,obj=self.item)
        data={field:getattr(self.item,field) for field in ['brand_name','generic_name','manufacturing_date','expiry_date','remaining_expiry_units']};data['category']=self.item.category_id
        for supplied in ['', '"stale"']:
            candidate=form(data={**data,'expected_version':supplied},instance=PharmaceuticalItem.objects.get(pk=self.item.pk))
            self.assertFalse(candidate.is_valid());self.assertIn('This item changed',str(candidate.errors))

    def test_missing_csrf_and_anonymous_still_rejected_before_mutation(self):
        self.client.credentials()
        self.assertEqual(self.send(data={'brand_name':'No'},version=self.version).json()['code'],'csrf_failed')
        anonymous=APIClient()
        self.assertEqual(anonymous.patch(self.url,{'brand_name':'No'},format='json',HTTP_IF_MATCH=self.version).json()['code'],'authentication_required')

    def test_operational_lock_failure_returns_safe_conflict(self):
        error = OperationalError('database is locked')
        if connections['default'].vendor == 'postgresql':
            cause = RuntimeError('private contention details')
            cause.sqlstate = '40001'
            error.__cause__ = cause
        with patch('inventory.models.PharmaceuticalItem.save',side_effect=error):
            response=self.send(data={'brand_name':'No'},version=self.version)
        self.assertEqual(response.status_code,409)
        self.assertEqual(response.json()['code'],'write_busy')
        self.assertNotIn('database is locked',response.content.decode())
        self.item.refresh_from_db();self.assertEqual(record_version(self.item),self.version)

    def test_post_save_failure_rolls_back_version_and_fields(self):
        original=PharmaceuticalItem.save
        def fail(instance,*args,**kwargs):
            original(instance,*args,**kwargs)
            raise RuntimeError('test rollback')
        self.client.raise_request_exception=False
        with patch.object(PharmaceuticalItem,'save',fail):
            response=self.send(data={'brand_name':'No'},version=self.version)
        self.assertEqual(response.status_code,500)
        self.assertEqual(response.json()['code'], 'server_error')
        self.assertNotIn('test rollback', response.content.decode())
        self.item.refresh_from_db();self.assertEqual(record_version(self.item),self.version)
        self.assertEqual(self.item.brand_name,'Bexitil 500')

    def test_admin_bulk_action_requires_review_and_rejects_a_changed_snapshot(self):
        from django.core import signing
        from django.test import RequestFactory
        self.user.is_staff=True;self.user.is_superuser=True;self.user.save()
        request=RequestFactory().post('/admin/inventory/pharmaceuticalitem/',{})
        request.user=self.user
        model_admin=admin.site._registry[PharmaceuticalItem]
        queryset=PharmaceuticalItem.objects.filter(pk=self.item.pk)
        review=model_admin.archive_items(request,queryset)
        self.assertEqual(review.status_code,200)
        self.item.refresh_from_db();self.assertFalse(self.item.is_archived)
        versions=review.context_data['versions']
        self.send(data={'brand_name':'Changed after review'},version=self.version)
        request.POST={'_confirm_versioned_action':'1','expected_versions':versions}
        rejected=model_admin.archive_items(request,queryset)
        self.assertEqual(rejected.status_code,409)
        self.item.refresh_from_db();self.assertFalse(self.item.is_archived)
        request.POST={'_confirm_versioned_action':'1','expected_versions':'tampered'}
        self.assertEqual(model_admin.archive_items(request,queryset).status_code,409)

    def test_admin_bulk_conflict_rolls_back_earlier_records_and_audit_entries(self):
        from django.core import signing
        from django.test import RequestFactory
        from django.contrib.admin.models import LogEntry
        other=validate_and_save(PharmaceuticalItem(category=self.item.category,brand_name='Zulu',generic_name='Generic',manufacturing_date=date(2025,1,1),expiry_date=date(2027,1,1),remaining_expiry_units='2 boxes'))
        expected=signing.dumps({str(self.item.pk):self.version,str(other.pk):record_version(other)},salt='admin-inventory-lifecycle')
        other.remaining_expiry_units='New committed units';validate_and_save(other)
        request=RequestFactory().post('/admin/inventory/pharmaceuticalitem/',{'_confirm_versioned_action':'1','expected_versions':expected});request.user=self.user
        response=admin.site._registry[PharmaceuticalItem].archive_items(request,PharmaceuticalItem.objects.filter(pk__in=[self.item.pk,other.pk]))
        self.assertEqual(response.status_code,409)
        self.item.refresh_from_db();other.refresh_from_db()
        self.assertFalse(self.item.is_archived);self.assertEqual(record_version(self.item),self.version)
        self.assertFalse(other.is_archived);self.assertEqual(other.remaining_expiry_units,'New committed units')
        self.assertFalse(LogEntry.objects.filter(object_id=str(self.item.pk)).exists())

    def test_constructor_with_existing_identity_cannot_overwrite_a_record(self):
        from django.db import IntegrityError
        candidate=PharmaceuticalItem(pk=self.item.pk,category=self.item.category,brand_name='Bypass',generic_name='Generic',manufacturing_date=date(2025,1,1),expiry_date=date(2027,1,1),remaining_expiry_units='bad')
        with self.assertRaises(IntegrityError),transaction.atomic():candidate.save()
        self.item.refresh_from_db();self.assertEqual(self.item.brand_name,'Bexitil 500')

class OverlappingWritesTests(TransactionTestCase):
    def setUp(self):
        # TransactionTestCase flushes seed data between cases: create a local category.
        self.category=Category.objects.create(name='Concurrency fixture')
        self.item=PharmaceuticalItem.objects.create(category=self.category,brand_name='Overlap',generic_name='Generic',manufacturing_date=date(2025,1,1),expiry_date=date(2027,1,1),remaining_expiry_units='10 boxes')

    def race(self,fields):
        barrier=Barrier(2)
        def writer(field,value):
            close_old_connections()
            try:
                instance=PharmaceuticalItem.objects.get(pk=self.item.pk)
                setattr(instance,field,value)
                barrier.wait(timeout=10)
                try:
                    validate_and_save(instance)
                    return 'saved'
                except StaleRecord:return 'stale'
                except OperationalError as error:
                    if 'locked' in str(error).lower():return 'busy'
                    raise
            finally:connections['default'].close()
        with ThreadPoolExecutor(max_workers=2) as pool:
            futures=[pool.submit(writer,*entry) for entry in fields]
            results=[future.result(timeout=20) for future in futures]
        self.assertEqual(results.count('saved'),1,results)
        self.assertTrue(set(results)<= {'saved','stale','busy'})
        self.item.refresh_from_db()
        return results

    def test_overlapping_same_field_independent_connections_only_one_commits(self):
        self.race([('remaining_expiry_units','A'),('remaining_expiry_units','B')])
        self.assertIn(self.item.remaining_expiry_units,['A','B'])

    def test_overlapping_different_fields_cannot_lose_an_update(self):
        self.race([('brand_name','Writer A'),('remaining_expiry_units','Writer B')])
        self.assertTrue((self.item.brand_name=='Writer A') != (self.item.remaining_expiry_units=='Writer B'))

    def test_overlapping_update_archive_share_same_atomic_boundary(self):
        self.race([('brand_name','Updated'),('is_archived',True)])
        self.assertTrue((self.item.brand_name=='Updated') != self.item.is_archived)

    def test_overlapping_restore_restore_only_one_commits(self):
        self.item.is_archived=True;validate_and_save(self.item)
        self.race([('is_archived',False),('is_archived',False)])
        self.assertFalse(self.item.is_archived)

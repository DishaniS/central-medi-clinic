from pathlib import Path
from contextlib import closing
from tempfile import TemporaryDirectory
from unittest.mock import patch
import sqlite3
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient
from config.production import validate_production
from inventory.backup import snapshot_sqlite, inspect_snapshot

class ProductionPolicyTests(SimpleTestCase):
    def config(self, **changes):
        values=dict(secret='aB3!?xY7'*10,hosts=['clinic.example.invalid'],csrf=['https://clinic.example.invalid'],cors=[],engine='django.db.backends.postgresql',rate_mode='single-process')
        values.update(changes);return values
    def test_explicit_production_config_is_accepted(self):validate_production(**self.config())
    def test_unsafe_production_configs_fail_closed(self):
        for changes in [dict(secret='replace-with-key'),dict(hosts=['*']),dict(hosts=[]),dict(csrf=[]),dict(csrf=['http://clinic.example.invalid']),dict(cors=['https://*.example.invalid']),dict(csrf=['https://clinic.example.invalid/path']),dict(engine='django.db.backends.sqlite3'),dict(rate_mode='unconfigured')]:
            with self.subTest(changes=list(changes)),self.assertRaises(ImproperlyConfigured):validate_production(**self.config(**changes))
    @override_settings(SECURE_SSL_REDIRECT=True,SECURE_CONTENT_TYPE_NOSNIFF=True,SECURE_REFERRER_POLICY='same-origin',X_FRAME_OPTIONS='DENY')
    def test_https_and_security_headers_are_enforced(self):
        client=APIClient()
        self.assertEqual(client.get('/api/health/').status_code,301)
        response=client.get('/api/health/',secure=True)
        self.assertEqual(response.status_code,200)
        self.assertEqual(response['X-Content-Type-Options'],'nosniff')
        self.assertEqual(response['X-Frame-Options'],'DENY')
        self.assertEqual(response['Referrer-Policy'],'same-origin')
    @override_settings(SECURE_SSL_REDIRECT=True,SECURE_PROXY_SSL_HEADER=None)
    def test_untrusted_forwarded_scheme_cannot_bypass_https(self):
        self.assertEqual(APIClient().get('/api/health/',HTTP_X_FORWARDED_PROTO='https').status_code,301)

@override_settings(PASSWORD_HASHERS=['django.contrib.auth.hashers.MD5PasswordHasher'])
class LoginCacheFailureTests(TestCase):
    def setUp(self):
        self.user=get_user_model().objects.create_user('cache-failure',password='test-only')
        self.client=APIClient(enforce_csrf_checks=True)
        token=self.client.get('/api/auth/csrf/').json()['csrfToken'];self.client.credentials(HTTP_X_CSRFTOKEN=token)
    def test_unavailable_rate_limit_cache_fails_closed_without_internal_details(self):
        with patch('accounts.throttles.cache.get',side_effect=RuntimeError('internal secret database location')):
            response=self.client.post('/api/auth/login/',{'username':'cache-failure','password':'test-only'},format='json')
        self.assertEqual(response.status_code,503)
        self.assertEqual(response.json()['code'],'rate_limit_unavailable')
        self.assertNotIn('internal secret',response.content.decode())
        self.assertEqual(self.client.get('/api/auth/me/').status_code,403)
    def test_counter_reset_failure_cannot_create_a_session_then_report_failed_login(self):
        with patch('accounts.throttles.cache.delete',side_effect=RuntimeError('cache down')):
            response=self.client.post('/api/auth/login/',{'username':'cache-failure','password':'test-only'},format='json')
        self.assertEqual(response.status_code,503)
        self.assertEqual(self.client.get('/api/auth/me/').status_code,403)

class ConsistentBackupTests(SimpleTestCase):
    def fixture(self,path):
        with closing(sqlite3.connect(path)) as c:
            c.executescript('CREATE TABLE auth_user(id INTEGER PRIMARY KEY);CREATE TABLE inventory_category(id INTEGER PRIMARY KEY);CREATE TABLE inventory_pharmaceuticalitem(id INTEGER PRIMARY KEY,category_id INTEGER REFERENCES inventory_category(id));INSERT INTO auth_user VALUES(1);INSERT INTO inventory_category VALUES(1);INSERT INTO inventory_pharmaceuticalitem VALUES(1,1);')
    def test_backup_and_separate_restore_preserve_integrity_schema_and_counts(self):
        with TemporaryDirectory() as t:
            root=Path(t);source=root/'source.sqlite3';self.fixture(source)
            original=inspect_snapshot(source)
            backup=snapshot_sqlite(source,root/'backup.sqlite3')
            restored=snapshot_sqlite(root/'backup.sqlite3',root/'restored.sqlite3')
            self.assertEqual(original['counts'],restored['counts']);self.assertEqual(original['schema'],restored['schema'])
            self.assertEqual(original['sha256'],inspect_snapshot(source)['sha256'])
            self.assertEqual(backup['integrity'],'ok');self.assertEqual(restored['foreign_keys'],'ok')
    def test_backup_refuses_overwrites_and_source_equals_destination(self):
        with TemporaryDirectory() as t:
            source=Path(t)/'source.sqlite3';self.fixture(source)
            with self.assertRaises(ValueError):snapshot_sqlite(source,source)
            output=Path(t)/'existing.sqlite3';output.write_bytes(b'keep')
            with self.assertRaises(FileExistsError):snapshot_sqlite(source,output)
            self.assertEqual(output.read_bytes(),b'keep')
    def test_corrupt_backup_is_rejected_without_leaving_partial_output(self):
        with TemporaryDirectory() as t:
            source=Path(t)/'bad.sqlite3';source.write_bytes(b'not a database');output=Path(t)/'new.sqlite3'
            with self.assertRaises(sqlite3.DatabaseError):snapshot_sqlite(source,output)
            self.assertFalse(output.exists())

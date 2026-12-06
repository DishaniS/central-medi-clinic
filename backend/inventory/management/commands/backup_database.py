from pathlib import Path
from django.core.management.base import BaseCommand, CommandError
from django.conf import settings
from inventory.backup import snapshot_sqlite

class Command(BaseCommand):
    help = 'Create and verify a consistent SQLite backup. Never overwrites an existing file.'
    def add_arguments(self, parser):
        parser.add_argument('--output', required=True)
        parser.add_argument('--source-backup', help='Verify/restore this backup to a separate new file instead of backing up the configured DB.')
    def handle(self, *args, **options):
        database = settings.DATABASES['default']
        if database['ENGINE'] != 'django.db.backends.sqlite3':
            raise CommandError('Use the documented pg_dump/pg_restore procedure for PostgreSQL.')
        source = Path(options['source_backup'] or database['NAME']).resolve()
        destination = Path(options['output']).resolve()
        if destination == Path(database['NAME']).resolve():
            raise CommandError('Refusing to overwrite the configured database.')
        try:
            result = snapshot_sqlite(source, destination)
        except Exception as error:
            raise CommandError('Snapshot failed; check paths, access and database integrity. Existing files were not overwritten.') from error
        self.stdout.write(self.style.SUCCESS('Snapshot integrity and foreign keys verified.'))
        self.stdout.write('Counts: ' + str(result['counts']))

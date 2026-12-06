from django.core.management.base import BaseCommand, CommandError
from accounts.postgres_limits import cleanup_expired


class Command(BaseCommand):
    help = "Delete at most 1000 expired PostgreSQL login counters (no credentials logged)."

    def handle(self, *args, **options):
        try:
            count = cleanup_expired(limit=1000)
        except Exception:
            raise CommandError("Login counter cleanup unavailable.") from None
        self.stdout.write(f"Deleted {count} expired counters.")

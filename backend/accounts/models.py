from django.db import models


class LoginFailureBucket(models.Model):
    """HMAC identifiers only; the reserved capacity row has no expiry."""

    key = models.CharField(max_length=80, primary_key=True)
    failures = models.PositiveIntegerField(default=0)
    expires_at = models.DateTimeField(null=True, db_index=True)

# Create your models here.

"""Consistent SQLite snapshots for explicit operator backup/recovery commands."""
from pathlib import Path
from contextlib import closing
import hashlib
import os
import sqlite3

def inspect_snapshot(path):
    path = Path(path).resolve()
    with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as connection:
        integrity = connection.execute('PRAGMA integrity_check').fetchall()
        foreign_keys = connection.execute('PRAGMA foreign_key_check').fetchall()
        if integrity != [('ok',)] or foreign_keys:
            raise ValueError('Database integrity verification failed.')
        schema = connection.execute("SELECT name,sql FROM sqlite_master WHERE type='table' ORDER BY name").fetchall()
        counts = {name: connection.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0] for name, table in [('users','auth_user'),('categories','inventory_category'),('items','inventory_pharmaceuticalitem')]}
    return {'sha256': hashlib.sha256(path.read_bytes()).hexdigest(), 'counts': counts, 'schema': schema, 'integrity': 'ok', 'foreign_keys': 'ok'}

def snapshot_sqlite(source, destination):
    source, destination = Path(source).resolve(), Path(destination).resolve()
    if source == destination or not source.is_file():
        raise ValueError('Choose an existing source and a distinct new destination.')
    # Exclusive creation also prevents accidental backup/restore overwrites.
    descriptor = os.open(destination, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(descriptor)
    try:
        with closing(sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)) as reader:
            with closing(sqlite3.connect(destination)) as writer:
                reader.backup(writer)
        return inspect_snapshot(destination)
    except Exception:
        destination.unlink(missing_ok=True)
        raise

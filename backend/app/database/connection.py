"""SQLite connections for the local demo databases."""
import sqlite3


def connect_sqlite(path, *, shared=False):
    connection = sqlite3.connect(path, check_same_thread=not shared, timeout=10)
    connection.row_factory = sqlite3.Row
    return connection

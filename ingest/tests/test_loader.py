"""Stopping when FotMob blocks us, and the migration runner. No network is used."""
from __future__ import annotations

import contextlib
import types
import uuid
from collections import Counter

import psycopg
import pytest

from previouslyon import cli
from previouslyon.competitions import BY_ID
from previouslyon.fetch import Blocked, FotMob
from previouslyon.load import apply_migrations, infer_coaches


class FakeConn:
    def execute(self, *_):  # "which matches are already saved": none
        return types.SimpleNamespace(fetchall=lambda: [])

    def transaction(self):
        return contextlib.nullcontext()

    def commit(self):
        pass


class FakeFotMob:
    def __init__(self, error: Exception, n_matches: int = 50):
        self.error, self.calls, self.requests_made = error, 0, 0
        self.fixtures = [{"id": i, "home": {"id": 1}, "away": {"id": 2},
                          "status": {"finished": True, "utcTime": "2020-01-01T15:00:00Z"}} for i in range(n_matches)]

    def league(self, *a, **k):
        return {"details": {"selectedSeason": "2020/2021"}, "fixtures": {"allMatches": self.fixtures}}

    def match(self, *a, **k):
        self.calls += 1
        raise self.error

    def has_match(self, *a):
        return False


ARGS = types.SimpleNamespace(mode="backfill", season=["2020/2021"], limit=None, verbose=False)


def test_run_stops_after_twenty_failures_in_a_row():
    fm = FakeFotMob(ValueError("boom"))
    with pytest.raises(cli.Abort):
        cli.load_matches(FakeConn(), fm, ARGS, [BY_ID[47]], 2020, Counter())
    assert fm.calls == cli.MAX_CONSECUTIVE_ERRORS


def test_run_stops_at_once_when_blocked():
    fm = FakeFotMob(Blocked("HTTP 403"))
    with pytest.raises(Blocked):
        cli.load_matches(FakeConn(), fm, ARGS, [BY_ID[47]], 2020, Counter())
    assert fm.calls == 1


def test_rerun_skips_matches_already_saved():
    fm = FakeFotMob(ValueError("should not be fetched"), n_matches=30)

    class SavedConn(FakeConn):
        def execute(self, *_):
            return types.SimpleNamespace(fetchall=lambda: [(i,) for i in range(30)])

    cli.load_matches(SavedConn(), fm, ARGS, [BY_ID[47]], 2020, Counter())
    assert fm.calls == 0


def test_fetcher_raises_blocked_on_403_without_retrying(tmp_path, monkeypatch):
    fm = FotMob(delay=0, cache_dir=tmp_path)
    calls = []

    def fake_get(url, params=None, timeout=None):
        calls.append(url)
        return types.SimpleNamespace(status_code=403)

    monkeypatch.setattr(fm.session, "get", fake_get)
    with pytest.raises(Blocked):
        fm.match(123)
    assert len(calls) == 1
    assert not list(tmp_path.rglob("*.gz"))  # nothing cached


# ---- migrations (needs the local Postgres; skipped if it isn't running) ----------------

@pytest.fixture
def scratch_db():
    admin_url = cli.db_url()
    name = f"previouslyon_test_{uuid.uuid4().hex[:8]}"
    try:
        admin = psycopg.connect(admin_url, autocommit=True, connect_timeout=3)
    except psycopg.OperationalError:
        pytest.skip("local Postgres not running")
    admin.execute(f'CREATE DATABASE "{name}"')
    url = admin_url.rsplit("/", 1)[0] + f"/{name}"
    try:
        yield url
    finally:
        admin.execute(f'DROP DATABASE "{name}" WITH (FORCE)')
        admin.close()


def test_migrations_apply_once_in_order(scratch_db, tmp_path):
    (tmp_path / "001_create.sql").write_text("CREATE TABLE t (a int);", encoding="utf-8")
    (tmp_path / "002_alter.sql").write_text("ALTER TABLE t ADD COLUMN b int;\nINSERT INTO t VALUES (1, 2);", encoding="utf-8")
    with psycopg.connect(scratch_db) as conn:
        assert apply_migrations(conn, tmp_path) == ["001_create.sql", "002_alter.sql"]
        conn.commit()
        assert apply_migrations(conn, tmp_path) == []  # already recorded: nothing re-runs
        assert conn.execute("SELECT a, b FROM t").fetchall() == [(1, 2)]


def test_failed_migration_is_not_recorded(scratch_db, tmp_path):
    (tmp_path / "001_bad.sql").write_text("ALTER TABLE does_not_exist ADD COLUMN x int;", encoding="utf-8")
    with psycopg.connect(scratch_db) as conn:
        with pytest.raises(psycopg.errors.UndefinedTable):
            apply_migrations(conn, tmp_path)
        conn.rollback()
        assert conn.execute("SELECT count(*) FROM schema_migrations").fetchone() == (0,)


def test_coach_inferred_across_a_summer_break_but_not_across_a_change(scratch_db):
    with psycopg.connect(scratch_db) as conn:
        conn.execute("""CREATE TABLE team_matches (match_id int, team_id int, kickoff timestamptz,
                                                   coach_id int, coach_source text)""")
        conn.execute("""INSERT INTO team_matches VALUES
            (1, 10, '2026-05-20', 7, 'fotmob'),  (2, 10, '2026-08-22', NULL, NULL), (3, 10, '2026-08-29', 7, 'fotmob'),
            (4, 20, '2026-05-20', 8, 'fotmob'),  (5, 20, '2026-08-22', NULL, NULL), (6, 20, '2026-08-29', 9, 'fotmob')""")
        assert infer_coaches(conn) == 1
        rows = dict(conn.execute("SELECT match_id, coach_id FROM team_matches WHERE match_id IN (2, 5)").fetchall())
        assert rows == {2: 7, 5: None}  # same coach either side of the summer: filled; new coach: left empty

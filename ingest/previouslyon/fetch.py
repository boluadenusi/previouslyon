"""Polite, cached access to FotMob's public data endpoints.

Every response is stored gzipped under data/cache, so a match is fetched once.
Past-season fixture lists and finished matches are cached forever; the current
season's fixture list expires after `ttl_hours`.
"""
from __future__ import annotations

import gzip
import json
import random
import time
from pathlib import Path

import requests

BASE = "https://www.fotmob.com/api/data"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/130.0 Safari/537.36")
CACHE = Path(__file__).resolve().parents[2] / "data" / "cache"


class Blocked(Exception):
    """FotMob refused us (401/403). Stop the run instead of retrying thousands of times."""


class FotMob:
    def __init__(self, delay: float = 2.0, cache_dir: Path = CACHE):
        self.delay = delay
        self.cache_dir = cache_dir
        self.session = requests.Session()
        self.session.headers["User-Agent"] = UA
        self._last = 0.0
        self.requests_made = 0

    # -- low level -----------------------------------------------------------
    def _path(self, kind: str, key: str) -> Path:
        return self.cache_dir / kind / f"{key}.json.gz"

    def _read(self, p: Path, ttl_hours: float | None):
        if not p.exists():
            return None
        if ttl_hours is not None and time.time() - p.stat().st_mtime > ttl_hours * 3600:
            return None
        with gzip.open(p, "rt", encoding="utf-8") as f:
            return json.load(f)

    def _write(self, p: Path, data) -> None:
        p.parent.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        with gzip.open(tmp, "wt", encoding="utf-8") as f:
            json.dump(data, f)
        tmp.replace(p)

    def _get(self, url: str, params: dict):
        for attempt in range(5):
            wait = self.delay + random.uniform(0, 0.8) - (time.time() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.time()
            self.requests_made += 1
            try:
                r = self.session.get(url, params=params, timeout=30)
            except requests.RequestException:
                time.sleep(10 * (attempt + 1))
                continue
            if r.status_code == 200:
                return r.json()
            if r.status_code in (401, 403):
                raise Blocked(f"HTTP {r.status_code} from {url}")
            if r.status_code in (429, 500, 502, 503, 504):
                time.sleep(30 * (attempt + 1))
                continue
            r.raise_for_status()
        raise RuntimeError(f"giving up on {url} {params}")

    # -- endpoints -----------------------------------------------------------
    def league(self, league_id: int, season: str, *, current: bool = False,
               ttl_hours: float = 6, refresh: bool = False):
        p = self._path("leagues", f"{league_id}_{season.replace('/', '-')}")
        if not refresh:
            cached = self._read(p, ttl_hours if current else None)
            if cached is not None:
                return cached
        data = self._get(f"{BASE}/leagues", {"id": league_id, "season": season})
        self._write(p, data)
        return data

    def match(self, match_id: int | str, *, refresh: bool = False):
        p = self._path("matches", str(match_id))
        if not refresh:
            cached = self._read(p, None)
            if cached is not None:
                return cached
        data = self._get(f"{BASE}/matchDetails", {"matchId": match_id})
        general = data.get("general") or {}
        if general.get("finished"):  # never cache a match that isn't over
            self._write(p, data)
        return data

    def has_match(self, match_id) -> bool:
        return self._path("matches", str(match_id)).exists()

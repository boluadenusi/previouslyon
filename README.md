# previouslyon

"When was the last time X happened?" for the top 5 European leagues, their domestic cups
and the UEFA club competitions, from 2016/17 onward.

## How it works

1. **Ingest** (`ingest/`, Python): pulls matches from FotMob's public data endpoints into a
   local cache (`data/cache`, gzipped JSON, each match fetched once), parses them and loads Postgres.
2. **Database** (`db/schema.sql`): `matches`, `team_matches` (one row per club per match: result,
   coach), `player_matches` (minutes, goals, assists, cards), `match_events` (timeline).
3. **Scenario engine** (`engine/`, TypeScript): scenarios are definitions, not code
   (`engine/src/scenarios/*.ts`). Each has a scope (player/club/manager/league), a shape
   (`single` match, `run` of N in a row, or `window` total over N games), a condition built
   from a fixed field list (`engine/src/fields.ts`), and its dropdown inputs. The engine turns a
   definition plus the user's picks into parameterised SQL and returns the latest occurrence,
   the one before (and the gap), ongoing runs, a "close result" one notch easier, the earliest
   date covered ("not since at least Aug 2016") and a note when matches lacked data.
   The web app (not built yet) will call `ask()` and `search()` from it.

Answers are computed from the database at question time, so a new match is reflected as soon
as it is loaded.

### Data gaps and how they're handled

| Gap (mostly older cup games) | Handling |
|---|---|
| Minutes missing | Derived from lineup + sub times + red cards (`minutes_source = 'derived'`) |
| Assist given only as a name | Matched to that match's lineup |
| No lineups | `detail_level = 'events'`: counts for goals/results, not appearances |
| Goal events don't add up to the score | `detail_level = 'score'`: results only |
| Coach missing | Filled from the club's previous and next matches when they agree (`coach_source = 'inferred'`) |
| Lower-league cup ties | Not loaded: cup games only load if a top-flight club played |

## Running it

```powershell
docker compose up -d                       # Postgres on localhost:5433, schema applied on first start
python -m venv .venv
.venv\Scripts\python -m pip install "psycopg[binary]==3.2.3" "requests==2.32.4"
copy .env.example .env
cd ingest
..\.venv\Scripts\python -m previouslyon.cli backfill                 # everything (~10-15 h first time)
..\.venv\Scripts\python -m previouslyon.cli backfill --comp 47 --season 2016/2017
..\.venv\Scripts\python -m previouslyon.cli update                   # after each matchday
..\.venv\Scripts\python -m previouslyon.cli reload                   # rebuild DB from cache, no network
```

Scenario engine:

```powershell
cd engine
npm install
npm run ask -- list                                                  # all scenarios
npm run ask -- club_won_run club=Liverpool n=10 --comp=league --venue=home
npm run ask -- player_scored_n player=messi n=3 --as-of=2020-01-01
npm test                                                             # validation + known-fact tests
```

Web app (`web/`, Next.js; npm workspaces at the repo root):

```powershell
npm install                                   # once, at the repo root
copy .env.example web\.env.local              # then set ADMIN_PASSWORD and IP_SALT
npm run dev                                   # http://localhost:3000
npm run feed -w web                           # after each update: "just happened" + streaks (last 8 days)
npm test -w web
```

Pages: `/` builder + feed + streaks, `/q/<scenario>?...` answer (shareable; preview image at
`/api/og/<scenario>?...`), `/suggest`, `/admin` (password = `ADMIN_PASSWORD`; unset = off).
After the first full backfill, clear and rebuild the feed so it sees every season:
`DELETE FROM feed_items;` then `npm run feed -w web -- 30`.

To add a scenario, add a definition to the right file in `engine/src/scenarios/`; it is
validated when the catalogue loads.

Tests:

```powershell
cd ingest; ..\.venv\Scripts\python -m pytest      # parser + loader (real-match tests use the local cache)
cd engine; npm test                               # scenario engine (needs the database)
```

Requests are spaced ~2-3 s apart. A 401/403 from FotMob, or 20 failures in a row, stops the
run; everything loaded so far is kept and a rerun resumes from the cache.

Schema changes: `db/schema.sql` only runs when the Docker volume is first created. Every later
change goes in a numbered file in `db/migrations/`; the loader applies new ones at the start of
every command and records them in `schema_migrations`.

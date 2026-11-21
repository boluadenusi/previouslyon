-- Web app tables.

-- Rate limiting for the public suggestion form and admin login. Only a salted hash of
-- the IP is stored, and rows older than a day are deleted on every check.
CREATE TABLE IF NOT EXISTS rate_hits (
    bucket  text NOT NULL,            -- 'suggest:<hash>' / 'login:<hash>'
    at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_hits_bucket ON rate_hits (bucket, at);

-- "Just happened": a new occurrence whose previous one was at least a year earlier.
CREATE TABLE IF NOT EXISTS feed_items (
    id          bigserial PRIMARY KEY,
    match_id    bigint NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    happened_on timestamptz NOT NULL,
    headline    text NOT NULL,        -- "Inter won 7 in a row"
    detail      text NOT NULL,        -- "first time since Mar 2021"
    href        text NOT NULL,        -- /q/... link to the full answer
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (href, happened_on)        -- re-running the job doesn't duplicate items
);
CREATE INDEX IF NOT EXISTS feed_items_recent ON feed_items (happened_on DESC);

-- Ongoing runs worth showing, replaced on every feed run.
CREATE TABLE IF NOT EXISTS streaks (
    href        text PRIMARY KEY,
    headline    text NOT NULL,        -- "Liverpool: 9 unbeaten"
    length      int NOT NULL,
    since       timestamptz NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

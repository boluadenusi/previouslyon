-- ESPN team / player id -> our id. Ours is the FotMob id when the two could be matched
-- (same match, or same name at the same club), else 1_000_000_000 + the ESPN id.
CREATE TABLE IF NOT EXISTS espn_ids (
    kind     text NOT NULL CHECK (kind IN ('team', 'player')),
    espn_id  integer NOT NULL,
    id       integer NOT NULL,
    PRIMARY KEY (kind, espn_id)
);

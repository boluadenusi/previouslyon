-- previouslyon: "when was the last time X happened"

CREATE EXTENSION IF NOT EXISTS unaccent;  -- accent-insensitive name search (Suárez = suarez)
-- Source of truth is FotMob match data; every id below is FotMob's own id.

CREATE TABLE competitions (
    id            integer PRIMARY KEY,
    name          text NOT NULL,
    kind          text NOT NULL CHECK (kind IN ('league', 'cup', 'uefa')),
    country       text,                       -- NULL for UEFA comps
    first_season  text NOT NULL
);

CREATE TABLE teams (
    id          integer PRIMARY KEY,
    name        text NOT NULL,
    short_name  text
);

CREATE TABLE players (
    id    integer PRIMARY KEY,
    name  text NOT NULL
);

CREATE TABLE coaches (
    id    integer PRIMARY KEY,
    name  text NOT NULL
);

-- detail_level says what a match can answer:
--   full    both lineups + events: anything
--   events  goal/card events but lineups missing: goals, assists, results; not appearances/minutes
--   score   only the score: results and team goals only
CREATE TABLE matches (
    id              bigint PRIMARY KEY,
    competition_id  integer NOT NULL REFERENCES competitions(id),
    season          text NOT NULL,              -- '2016/2017'
    round           text,
    kickoff         timestamptz NOT NULL,
    home_team_id    integer NOT NULL REFERENCES teams(id),
    away_team_id    integer NOT NULL REFERENCES teams(id),
    home_score      smallint NOT NULL,          -- after 90 or 120 min, shootout excluded
    away_score      smallint NOT NULL,
    decided_by      text NOT NULL DEFAULT 'regular'
                    CHECK (decided_by IN ('regular', 'extra_time', 'penalties', 'awarded')),
    home_pens       smallint,                   -- shootout score, if any
    away_pens       smallint,
    aggregate       text,                       -- two-legged ties, e.g. '4 - 3'
    detail_level    text NOT NULL CHECK (detail_level IN ('full', 'events', 'score')),
    added_h1        smallint,                   -- stoppage minutes announced on the board, per period
    added_h2        smallint,                   -- (FotMob "AddedTime"; NULL when not reported; play
    added_et1       smallint,                   --  can run past the board, so a minimum)
    added_et2       smallint,
    fetched_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX matches_kickoff ON matches (kickoff);
CREATE INDEX matches_comp_season ON matches (competition_id, season);

-- One row per team per match. Most club and manager questions read only this table.
-- result is the result on the day (W/D/L after 90/120 min); shootout_won is separate,
-- so "won N in a row" can choose whether a shootout win counts.
CREATE TABLE team_matches (
    match_id        bigint NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    team_id         integer NOT NULL REFERENCES teams(id),
    opponent_id     integer NOT NULL REFERENCES teams(id),
    is_home         boolean NOT NULL,
    kickoff         timestamptz NOT NULL,       -- copied from matches for fast ordering
    competition_id  integer NOT NULL,
    goals_for       smallint NOT NULL,
    goals_against   smallint NOT NULL,
    result          char(1) NOT NULL CHECK (result IN ('W', 'D', 'L')),
    shootout_won    boolean,                    -- NULL when there was no shootout
    coach_id        integer REFERENCES coaches(id),
    coach_source    text CHECK (coach_source IN ('fotmob', 'inferred')),
    red_cards       smallint,                   -- players only; filled by the loader's derive step
    yellow_cards    smallint,                   -- (NULL until computed)
    PRIMARY KEY (match_id, team_id)
);
CREATE INDEX team_matches_team ON team_matches (team_id, kickoff);
CREATE INDEX team_matches_coach ON team_matches (coach_id, kickoff);

-- One row per player who was in a matchday squad (or who scored, for matches without lineups).
CREATE TABLE player_matches (
    match_id        bigint NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    player_id       integer NOT NULL REFERENCES players(id),
    team_id         integer NOT NULL REFERENCES teams(id),
    kickoff         timestamptz NOT NULL,
    competition_id  integer NOT NULL,
    started         boolean,                    -- NULL when the lineup is unknown
    minutes         smallint,                   -- NULL when unknown; 0 = unused sub
    minutes_source  text CHECK (minutes_source IN ('fotmob', 'derived')),
    goals           smallint NOT NULL DEFAULT 0, -- excludes own goals and shootout kicks
    penalty_goals   smallint NOT NULL DEFAULT 0,
    headed_goals    smallint NOT NULL DEFAULT 0,
    free_kick_goals smallint NOT NULL DEFAULT 0,
    own_goals       smallint NOT NULL DEFAULT 0,
    assists         smallint NOT NULL DEFAULT 0,
    penalties_missed smallint NOT NULL DEFAULT 0,
    yellow_cards    smallint NOT NULL DEFAULT 0,
    red_cards       smallint NOT NULL DEFAULT 0, -- straight red or second yellow
    rating          real,
    PRIMARY KEY (match_id, player_id)
);
CREATE INDEX player_matches_player ON player_matches (player_id, kickoff);
CREATE INDEX player_matches_team ON player_matches (team_id, kickoff);

-- Raw timeline, for "scored in the 90th minute", "came off the bench and scored", etc.
CREATE TABLE match_events (
    match_id        bigint NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    seq             smallint NOT NULL,
    minute          smallint NOT NULL,
    added_minute    smallint,
    type            text NOT NULL CHECK (type IN
                    ('goal', 'own_goal', 'penalty_goal', 'missed_penalty',
                     'yellow', 'second_yellow', 'red', 'sub')),
    team_id         integer REFERENCES teams(id),
    player_id       integer REFERENCES players(id),   -- scorer / booked / sub on
    related_id      integer REFERENCES players(id),   -- assister / sub off
    PRIMARY KEY (match_id, seq)
);
CREATE INDEX match_events_player ON match_events (player_id);

-- Scenario suggestions from the public page (no accounts). Reviewed by hand.
CREATE TABLE suggestions (
    id          bigserial PRIMARY KEY,
    scope       text CHECK (scope IN ('player', 'club', 'league', 'manager')),
    text        text NOT NULL CHECK (length(text) BETWEEN 5 AND 500),
    status      text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'accepted', 'rejected', 'duplicate')),
    created_at  timestamptz NOT NULL DEFAULT now()
);

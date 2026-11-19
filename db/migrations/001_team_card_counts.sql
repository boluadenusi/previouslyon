-- Card counts per club per match (players only, staff excluded), filled by
-- `python -m previouslyon.cli derive`. NULL = not computed yet.
ALTER TABLE team_matches ADD COLUMN IF NOT EXISTS red_cards smallint;
ALTER TABLE team_matches ADD COLUMN IF NOT EXISTS yellow_cards smallint;

-- Results of each game in an ongoing streak ("WWDWW"), for the form strip on the home page.
ALTER TABLE streaks ADD COLUMN IF NOT EXISTS form text NOT NULL DEFAULT '';

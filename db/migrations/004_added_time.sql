-- Stoppage time announced on the board for each period (FotMob "AddedTime" entries), in minutes.
-- NULL when FotMob didn't report it. Play can run past the board, so this is a minimum.
ALTER TABLE matches ADD COLUMN IF NOT EXISTS added_h1 smallint;   -- end of first half (45')
ALTER TABLE matches ADD COLUMN IF NOT EXISTS added_h2 smallint;   -- end of second half (90')
ALTER TABLE matches ADD COLUMN IF NOT EXISTS added_et1 smallint;  -- end of extra time, first half (105')
ALTER TABLE matches ADD COLUMN IF NOT EXISTS added_et2 smallint;  -- end of extra time (120')

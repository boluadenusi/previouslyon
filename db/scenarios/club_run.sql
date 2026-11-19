-- Runs of consecutive matches where club X met a condition (gaps-and-islands).
-- Default condition: won the match on the day. Swap the CASE for other conditions
-- (scored 3+, kept a clean sheet, unbeaten...).
-- params: team_id, n (minimum run length), limit
WITH seq AS (
    SELECT tm.*, (tm.result = 'W') AS ok,
           row_number() OVER (ORDER BY tm.kickoff) AS rn
    FROM team_matches tm
    WHERE tm.team_id = %(team_id)s
),
islands AS (
    SELECT *, rn - row_number() OVER (ORDER BY kickoff) AS grp
    FROM seq WHERE ok
),
runs AS (
    SELECT grp, count(*) AS length, min(kickoff) AS started, max(kickoff) AS ended,
           max(rn) = (SELECT max(rn) FROM seq) AS ongoing
    FROM islands GROUP BY grp
)
SELECT length, started, ended, ongoing
FROM runs WHERE length >= %(n)s
ORDER BY ended DESC
LIMIT %(limit)s;

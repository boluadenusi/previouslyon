-- Runs of consecutive wins for a manager, across every club they coached (in data).
-- A run ends at a non-win; moving clubs does not break it unless a non-win happens.
-- params: coach_id, n, limit
WITH seq AS (
    SELECT tm.*, (tm.result = 'W') AS ok,
           row_number() OVER (ORDER BY tm.kickoff) AS rn
    FROM team_matches tm
    WHERE tm.coach_id = %(coach_id)s
),
islands AS (
    SELECT *, rn - row_number() OVER (ORDER BY kickoff) AS grp FROM seq WHERE ok
)
SELECT count(*) AS length, min(kickoff) AS started, max(kickoff) AS ended,
       max(rn) = (SELECT max(rn) FROM seq) AS ongoing
FROM islands GROUP BY grp
HAVING count(*) >= %(n)s
ORDER BY ended DESC
LIMIT %(limit)s;

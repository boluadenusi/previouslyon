-- Last time a player of club X scored N or more goals in one game (any competition).
-- Counts the player's record while at that club, even if they have since left.
-- params: team_id, n, limit
SELECT pm.kickoff, p.name AS player, pm.goals, m.id AS match_id, c.name AS competition,
       ht.name AS home, m.home_score, m.away_score, at.name AS away
FROM player_matches pm
JOIN players p ON p.id = pm.player_id
JOIN matches m ON m.id = pm.match_id
JOIN competitions c ON c.id = m.competition_id
JOIN teams ht ON ht.id = m.home_team_id
JOIN teams at ON at.id = m.away_team_id
WHERE pm.team_id = %(team_id)s AND pm.goals >= %(n)s
ORDER BY pm.kickoff DESC
LIMIT %(limit)s;

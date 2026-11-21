import { db } from "./db.ts";
import type { EntityKind } from "./types.ts";

export interface EntityHit {
  id: number;
  name: string;
  /** players: latest club; clubs/coaches/competitions: nothing or the latest club */
  detail: string | null;
  matches: number;
}

// Accent- and case-insensitive name search for the dropdowns, most-played first.
const SQL: Record<EntityKind, string> = {
  player: `
    SELECT p.id, p.name, count(*)::int AS matches,
           (SELECT t.name FROM player_matches x JOIN teams t ON t.id = x.team_id
             WHERE x.player_id = p.id ORDER BY x.kickoff DESC LIMIT 1) AS detail
    FROM players p JOIN player_matches pm ON pm.player_id = p.id
    WHERE unaccent(lower(p.name)) LIKE '%' || unaccent(lower($1)) || '%'
    GROUP BY p.id ORDER BY matches DESC LIMIT $2`,
  club: `
    SELECT t.id, t.name, count(*)::int AS matches, NULL AS detail
    FROM teams t JOIN team_matches tm ON tm.team_id = t.id
    WHERE unaccent(lower(t.name)) LIKE '%' || unaccent(lower($1)) || '%'
    GROUP BY t.id ORDER BY matches DESC LIMIT $2`,
  coach: `
    SELECT c.id, c.name, count(*)::int AS matches,
           (SELECT t.name FROM team_matches x JOIN teams t ON t.id = x.team_id
             WHERE x.coach_id = c.id ORDER BY x.kickoff DESC LIMIT 1) AS detail
    FROM coaches c JOIN team_matches tm ON tm.coach_id = c.id
    WHERE unaccent(lower(c.name)) LIKE '%' || unaccent(lower($1)) || '%'
    GROUP BY c.id ORDER BY matches DESC LIMIT $2`,
  competition: `
    SELECT c.id, c.name, count(m.id)::int AS matches, c.kind AS detail
    FROM competitions c LEFT JOIN matches m ON m.competition_id = c.id
    WHERE unaccent(lower(c.name)) LIKE '%' || unaccent(lower($1)) || '%'
    GROUP BY c.id ORDER BY matches DESC LIMIT $2`,
};

export async function search(kind: EntityKind, q: string, limit = 10): Promise<EntityHit[]> {
  const term = q.trim().slice(0, 60).replace(/[%_\\]/g, "");
  if (!term && kind !== "competition") return [];
  const res = await db().query<EntityHit>(SQL[kind], [term, Math.min(Math.max(limit, 1), 50)]);
  return res.rows;
}

const NAME_TABLE: Record<EntityKind, string> = { player: "players", club: "teams", coach: "coaches", competition: "competitions" };

/** Name for an id (to show a saved question's picks again), or null if unknown. */
export async function entityName(kind: EntityKind, id: number): Promise<string | null> {
  const res = await db().query<{ name: string }>(`SELECT name FROM ${NAME_TABLE[kind]} WHERE id = $1`, [id]);
  return res.rows[0]?.name ?? null;
}

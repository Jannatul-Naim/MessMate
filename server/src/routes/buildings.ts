import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { userOf } from '../auth/middleware.js';
import { notFound } from '../lib/errors.js';
import { likePattern } from '../lib/sql.js';
import { id, parse } from '../lib/validate.js';
import { activeMembership } from '../services/flats.js';

export function buildingRoutes(ctx: AppContext): Router {
  const r = Router();

  r.get('/', (req, res) => {
    const { q } = parse(z.object({ q: z.string().trim().max(80).default('') }), req.query);
    const rows = ctx.db
      .prepare(
        `SELECT b.id, b.name, b.address, b.area,
                (SELECT COUNT(*) FROM flats f WHERE f.building_id = b.id) AS flat_count
           FROM buildings b
          WHERE b.name LIKE @p ESCAPE '\\' OR b.area LIKE @p ESCAPE '\\' OR b.address LIKE @p ESCAPE '\\'
          ORDER BY b.name COLLATE NOCASE
          LIMIT 20`,
      )
      .all({ p: likePattern(q) }) as {
      id: number;
      name: string;
      address: string;
      area: string;
      flat_count: number;
    }[];
    res.json({
      buildings: rows.map((b) => ({
        id: b.id,
        name: b.name,
        address: b.address,
        area: b.area,
        flatCount: b.flat_count,
      })),
    });
  });

  /**
   * Building directory. Anyone signed in sees the building and its flats;
   * member names (and opted-in phone numbers) are only shown to residents of
   * the same building.
   */
  r.get('/:id', (req, res) => {
    const user = userOf(req);
    const buildingId = parse(id, req.params.id);
    const building = ctx.db
      .prepare('SELECT id, name, address, area FROM buildings WHERE id = ?')
      .get(buildingId) as { id: number; name: string; address: string; area: string } | undefined;
    if (!building) throw notFound('Building not found');

    const mine = activeMembership(ctx.db, user.id);
    const isResident = mine?.flat.building_id === building.id;

    const flats = ctx.db
      .prepare('SELECT id, name FROM flats WHERE building_id = ? ORDER BY name COLLATE NOCASE')
      .all(building.id) as { id: number; name: string }[];
    const memberStmt = ctx.db.prepare(
      `SELECT u.id, u.name, u.avatar_url, CASE WHEN u.share_phone = 1 THEN u.phone END AS phone
         FROM memberships m JOIN users u ON u.id = m.user_id
        WHERE m.flat_id = ? AND m.left_at IS NULL
        ORDER BY m.rotation_order`,
    );

    res.json({
      building,
      isResident,
      flats: flats.map((f) => {
        const members = memberStmt.all(f.id) as {
          id: number;
          name: string;
          avatar_url: string | null;
          phone: string | null;
        }[];
        return {
          id: f.id,
          name: f.name,
          isMine: mine?.flat.id === f.id,
          memberCount: members.length,
          members: isResident
            ? members.map((m) => ({
                userId: m.id,
                name: m.name,
                avatarUrl: m.avatar_url,
                phone: m.phone,
              }))
            : [],
        };
      }),
    });
  });

  return r;
}

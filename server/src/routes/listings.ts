import { Router } from 'express';
import { z } from 'zod';
import type { AppContext } from '../context.js';
import { userOf } from '../auth/middleware.js';
import { badRequest, forbidden, notFound } from '../lib/errors.js';
import { likePattern } from '../lib/sql.js';
import { dateStr, id, parse, phone, text } from '../lib/validate.js';

const KINDS = ['offer', 'wanted'] as const;
const TYPES = ['seat', 'room', 'flat'] as const;
const GENDERS = ['male', 'female', 'any'] as const;

const listingBody = z
  .object({
    kind: z.enum(KINDS),
    type: z.enum(TYPES),
    title: text(4, 100),
    area: text(2, 60),
    address: text(0, 200).default(''),
    rent: z.number().int().min(0).max(10_000_000),
    availableFrom: dateStr,
    gender: z.enum(GENDERS),
    description: text(0, 1500).default(''),
    contactPhone: phone,
    buildingId: id.nullable().default(null),
  })
  .strict();

interface ListingRow {
  id: number;
  user_id: number;
  kind: string;
  type: string;
  title: string;
  area: string;
  address: string;
  rent: number;
  available_from: string;
  gender: string;
  description: string;
  contact_phone: string;
  building_id: number | null;
  building_name: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  owner_name: string;
  owner_avatar: string | null;
}

const SELECT = `
  SELECT l.*, b.name AS building_name, u.name AS owner_name, u.avatar_url AS owner_avatar
    FROM listings l
    JOIN users u ON u.id = l.user_id
    LEFT JOIN buildings b ON b.id = l.building_id`;

function toJson(l: ListingRow, viewerId: number) {
  return {
    id: l.id,
    kind: l.kind,
    type: l.type,
    title: l.title,
    area: l.area,
    address: l.address,
    rent: l.rent,
    availableFrom: l.available_from,
    gender: l.gender,
    description: l.description,
    contactPhone: l.contact_phone,
    buildingId: l.building_id,
    buildingName: l.building_name,
    status: l.status,
    createdAt: l.created_at,
    updatedAt: l.updated_at,
    owner: { userId: l.user_id, name: l.owner_name, avatarUrl: l.owner_avatar },
    isMine: l.user_id === viewerId,
  };
}

export function listingRoutes(ctx: AppContext): Router {
  const r = Router();
  const db = ctx.db;

  r.get('/', (req, res) => {
    const user = userOf(req);
    const q = parse(
      z.object({
        kind: z.enum(KINDS).optional(),
        type: z.enum(TYPES).optional(),
        gender: z.enum(GENDERS).optional(),
        area: z.string().trim().max(60).optional(),
        maxRent: z.coerce.number().int().min(0).optional(),
        page: z.coerce.number().int().min(1).max(100).default(1),
      }),
      req.query,
    );
    const where = ["l.status = 'active'"];
    const params: Record<string, unknown> = {};
    if (q.kind) {
      where.push('l.kind = @kind');
      params.kind = q.kind;
    }
    if (q.type) {
      where.push('l.type = @type');
      params.type = q.type;
    }
    if (q.gender) {
      where.push("l.gender IN (@gender, 'any')");
      params.gender = q.gender;
    }
    if (q.area) {
      where.push("(l.area LIKE @area ESCAPE '\\' OR l.address LIKE @area ESCAPE '\\')");
      params.area = likePattern(q.area);
    }
    if (q.maxRent !== undefined) {
      where.push('l.rent <= @maxRent');
      params.maxRent = q.maxRent;
    }
    const pageSize = 20;
    const rows = db
      .prepare(
        `${SELECT} WHERE ${where.join(' AND ')} ORDER BY l.updated_at DESC, l.id DESC LIMIT @limit OFFSET @offset`,
      )
      .all({ ...params, limit: pageSize + 1, offset: (q.page - 1) * pageSize }) as ListingRow[];
    res.json({
      listings: rows.slice(0, pageSize).map((l) => toJson(l, user.id)),
      hasMore: rows.length > pageSize,
    });
  });

  r.get('/mine', (req, res) => {
    const user = userOf(req);
    const rows = db
      .prepare(`${SELECT} WHERE l.user_id = ? ORDER BY l.id DESC`)
      .all(user.id) as ListingRow[];
    res.json({ listings: rows.map((l) => toJson(l, user.id)) });
  });

  r.get('/:id', (req, res) => {
    const user = userOf(req);
    const row = db.prepare(`${SELECT} WHERE l.id = ?`).get(parse(id, req.params.id)) as
      ListingRow | undefined;
    if (!row || (row.status !== 'active' && row.user_id !== user.id))
      throw notFound('Listing not found');
    res.json({ listing: toJson(row, user.id) });
  });

  /** Limits spam: at most 10 active listings per person. */
  function assertUnderCap(userId: number, exceptId: number) {
    const active = db
      .prepare(
        "SELECT COUNT(*) AS n FROM listings WHERE user_id = ? AND status = 'active' AND id != ?",
      )
      .get(userId, exceptId) as { n: number };
    if (active.n >= 10) throw badRequest('You can have at most 10 active listings');
  }

  function checkBuilding(buildingId: number | null) {
    if (
      buildingId !== null &&
      !db.prepare('SELECT 1 FROM buildings WHERE id = ?').get(buildingId)
    ) {
      throw badRequest('Building not found');
    }
  }

  r.post('/', (req, res) => {
    const user = userOf(req);
    const b = parse(listingBody, req.body);
    checkBuilding(b.buildingId);
    assertUnderCap(user.id, 0);
    const info = db
      .prepare(
        `INSERT INTO listings (user_id, kind, type, title, area, address, rent, available_from, gender,
                               description, contact_phone, building_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        user.id,
        b.kind,
        b.type,
        b.title,
        b.area,
        b.address,
        b.rent,
        b.availableFrom,
        b.gender,
        b.description,
        b.contactPhone,
        b.buildingId,
      );
    res.status(201).json({ id: Number(info.lastInsertRowid) });
  });

  function ownListing(listingId: number, userId: number): ListingRow {
    const row = db.prepare('SELECT * FROM listings WHERE id = ?').get(listingId) as
      ListingRow | undefined;
    if (!row) throw notFound('Listing not found');
    if (row.user_id !== userId) throw forbidden('This is not your listing');
    return row;
  }

  r.put('/:id', (req, res) => {
    const user = userOf(req);
    const listingId = parse(id, req.params.id);
    ownListing(listingId, user.id);
    const b = parse(listingBody, req.body);
    checkBuilding(b.buildingId);
    db.prepare(
      `UPDATE listings SET kind = ?, type = ?, title = ?, area = ?, address = ?, rent = ?, available_from = ?,
              gender = ?, description = ?, contact_phone = ?, building_id = ?, updated_at = datetime('now')
        WHERE id = ?`,
    ).run(
      b.kind,
      b.type,
      b.title,
      b.area,
      b.address,
      b.rent,
      b.availableFrom,
      b.gender,
      b.description,
      b.contactPhone,
      b.buildingId,
      listingId,
    );
    res.json({ ok: true });
  });

  r.patch('/:id/status', (req, res) => {
    const user = userOf(req);
    const listingId = parse(id, req.params.id);
    ownListing(listingId, user.id);
    const { status } = parse(z.object({ status: z.enum(['active', 'closed']) }).strict(), req.body);
    if (status === 'active') assertUnderCap(user.id, listingId);
    db.prepare("UPDATE listings SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
      status,
      listingId,
    );
    res.json({ ok: true });
  });

  r.delete('/:id', (req, res) => {
    const user = userOf(req);
    const listingId = parse(id, req.params.id);
    ownListing(listingId, user.id);
    db.prepare('DELETE FROM listings WHERE id = ?').run(listingId);
    res.json({ ok: true });
  });

  return r;
}

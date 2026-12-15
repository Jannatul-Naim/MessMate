/**
 * Ordered, append-only list of schema migrations. Never edit a migration that
 * has shipped; add a new one instead.
 */
export const migrations: { id: number; name: string; sql: string }[] = [
  {
    id: 1,
    name: 'initial schema',
    sql: `
      CREATE TABLE users (
        id          INTEGER PRIMARY KEY,
        google_sub  TEXT    NOT NULL UNIQUE,
        email       TEXT    NOT NULL,
        name        TEXT    NOT NULL,
        avatar_url  TEXT,
        phone       TEXT,
        share_phone INTEGER NOT NULL DEFAULT 0 CHECK (share_phone IN (0, 1)),
        created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE sessions (
        token_hash TEXT    PRIMARY KEY,
        user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT    NOT NULL DEFAULT (datetime('now')),
        expires_at TEXT    NOT NULL
      );
      CREATE INDEX sessions_user ON sessions(user_id);

      CREATE TABLE buildings (
        id         INTEGER PRIMARY KEY,
        name       TEXT    NOT NULL,
        address    TEXT    NOT NULL,
        area       TEXT    NOT NULL,
        created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
        created_at TEXT    NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX buildings_area ON buildings(area COLLATE NOCASE);

      CREATE TABLE flats (
        id          INTEGER PRIMARY KEY,
        building_id INTEGER NOT NULL REFERENCES buildings(id),
        name        TEXT    NOT NULL,
        invite_code TEXT    NOT NULL UNIQUE,
        currency    TEXT    NOT NULL DEFAULT '৳',
        timezone    TEXT    NOT NULL DEFAULT 'Asia/Dhaka',
        created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
      );
      CREATE UNIQUE INDEX flats_building_name ON flats(building_id, name COLLATE NOCASE);

      CREATE TABLE memberships (
        id             INTEGER PRIMARY KEY,
        flat_id        INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role           TEXT    NOT NULL CHECK (role IN ('admin', 'member')),
        rotation_order INTEGER NOT NULL,
        joined_at      TEXT    NOT NULL,
        left_at        TEXT
      );
      -- A user can belong to only one flat at a time.
      CREATE UNIQUE INDEX memberships_one_active ON memberships(user_id) WHERE left_at IS NULL;
      CREATE INDEX memberships_flat ON memberships(flat_id);

      CREATE TABLE month_managers (
        flat_id INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        month   TEXT    NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id),
        PRIMARY KEY (flat_id, month)
      );

      CREATE TABLE closed_months (
        flat_id   INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        month     TEXT    NOT NULL,
        closed_by INTEGER REFERENCES users(id),
        closed_at TEXT    NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (flat_id, month)
      );

      CREATE TABLE meals (
        flat_id    INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        user_id    INTEGER NOT NULL REFERENCES users(id),
        date       TEXT    NOT NULL,
        count      REAL    NOT NULL CHECK (count >= 0 AND count <= 20),
        updated_by INTEGER REFERENCES users(id),
        updated_at TEXT    NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (flat_id, user_id, date)
      );
      CREATE INDEX meals_flat_date ON meals(flat_id, date);

      CREATE TABLE deposits (
        id         INTEGER PRIMARY KEY,
        flat_id    INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        user_id    INTEGER NOT NULL REFERENCES users(id),
        month      TEXT    NOT NULL,
        date       TEXT    NOT NULL,
        amount     INTEGER NOT NULL CHECK (amount > 0),
        note       TEXT    NOT NULL DEFAULT '',
        created_by INTEGER REFERENCES users(id),
        created_at TEXT    NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX deposits_flat_month ON deposits(flat_id, month);

      CREATE TABLE expenses (
        id          INTEGER PRIMARY KEY,
        flat_id     INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        month       TEXT    NOT NULL,
        date        TEXT    NOT NULL,
        category    TEXT    NOT NULL CHECK (category IN ('market', 'shared')),
        description TEXT    NOT NULL,
        amount      INTEGER NOT NULL CHECK (amount > 0),
        paid_by     INTEGER REFERENCES users(id),
        created_by  INTEGER REFERENCES users(id),
        created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX expenses_flat_month ON expenses(flat_id, month);

      CREATE TABLE market_duties (
        flat_id INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        date    TEXT    NOT NULL,
        user_id INTEGER NOT NULL REFERENCES users(id),
        PRIMARY KEY (flat_id, date)
      );

      CREATE TABLE notices (
        id         INTEGER PRIMARY KEY,
        flat_id    INTEGER NOT NULL REFERENCES flats(id) ON DELETE CASCADE,
        user_id    INTEGER NOT NULL REFERENCES users(id),
        body       TEXT    NOT NULL,
        created_at TEXT    NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX notices_flat ON notices(flat_id, id DESC);

      CREATE TABLE listings (
        id             INTEGER PRIMARY KEY,
        user_id        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        kind           TEXT    NOT NULL CHECK (kind IN ('offer', 'wanted')),
        type           TEXT    NOT NULL CHECK (type IN ('seat', 'room', 'flat')),
        title          TEXT    NOT NULL,
        area           TEXT    NOT NULL,
        address        TEXT    NOT NULL DEFAULT '',
        rent           INTEGER NOT NULL CHECK (rent >= 0),
        available_from TEXT    NOT NULL,
        gender         TEXT    NOT NULL CHECK (gender IN ('male', 'female', 'any')),
        description    TEXT    NOT NULL DEFAULT '',
        contact_phone  TEXT    NOT NULL,
        building_id    INTEGER REFERENCES buildings(id) ON DELETE SET NULL,
        status         TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
        created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
        updated_at     TEXT    NOT NULL DEFAULT (datetime('now'))
      );
      CREATE INDEX listings_browse ON listings(status, kind, type, rent);
    `,
  },
];

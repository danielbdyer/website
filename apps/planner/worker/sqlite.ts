// Stores one person's shared log (log.ts) in their PlannerRoom's SQLite. The pieces table holds every
// piece a device sent. The events table holds each complete event's origin, origin step, piece count and
// seq. An event's text is stored only in its pieces.

import type { Piece, SharedPiece } from '../src/sync/protocol';
import { SNAPSHOT_VERSION } from '../src/sync/snapshot';
import type { Store } from './log';

type Row = Record<string, SqlStorageValue>;

const text = (value: SqlStorageValue | undefined) => (typeof value === 'string' ? value : '');
const count = (value: SqlStorageValue | undefined) => (typeof value === 'number' ? value : 0);

const pieceOf = (row: Row): Piece => ({
  origin: text(row.origin),
  originStep: count(row.origin_step),
  index: count(row.idx),
  count: count(row.count),
  text: text(row.text),
});

const sharedPieceOf = (row: Row): SharedPiece => ({ ...pieceOf(row), seq: count(row.seq) });

const rowsOf =
  (sql: SqlStorage) =>
  (query: string, ...bindings: readonly SqlStorageValue[]): readonly Row[] =>
    sql.exec(query, ...bindings).toArray();

/** The latest snapshot of the shared log (snapshots.ts), its text in parts, one part in each row. */
const snapshotStore = (
  sql: SqlStorage,
): Pick<Store, 'snapshot' | 'snapshotSeq' | 'saveSnapshot'> => {
  const rows = rowsOf(sql);
  sql.exec(`CREATE TABLE IF NOT EXISTS snapshot (
    idx INTEGER PRIMARY KEY, seq INTEGER NOT NULL, version INTEGER NOT NULL, text TEXT NOT NULL)`);
  return {
    snapshot: () => {
      const parts = rows(
        'SELECT seq, text FROM snapshot WHERE version = ? ORDER BY idx',
        SNAPSHOT_VERSION,
      );
      const [first] = parts;
      return first && { seq: count(first.seq), parts: parts.map((row) => text(row.text)) };
    },
    snapshotSeq: () =>
      count(rows('SELECT seq FROM snapshot WHERE version = ? LIMIT 1', SNAPSHOT_VERSION)[0]?.seq),
    saveSnapshot: ({ seq, parts }) => {
      sql.exec('DELETE FROM snapshot');
      parts.forEach((part, index) => {
        sql.exec(
          'INSERT INTO snapshot (idx, seq, version, text) VALUES (?, ?, ?, ?)',
          index,
          seq,
          SNAPSHOT_VERSION,
          part,
        );
      });
    },
  };
};

/** Returns a Store backed by a Durable Object's SQLite, creating the tables if they do not exist. */
export const sqliteStore = (sql: SqlStorage): Store => {
  const rows = rowsOf(sql);
  sql.exec(`CREATE TABLE IF NOT EXISTS pieces (
    origin TEXT NOT NULL, origin_step INTEGER NOT NULL, idx INTEGER NOT NULL,
    count INTEGER NOT NULL, text TEXT NOT NULL,
    PRIMARY KEY (origin, origin_step, idx))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    origin TEXT NOT NULL, origin_step INTEGER NOT NULL, count INTEGER NOT NULL,
    UNIQUE (origin, origin_step))`);
  // One row for each event that typing was combined into, with the first step it covers.
  sql.exec(`CREATE TABLE IF NOT EXISTS covering (
    origin TEXT NOT NULL, origin_step INTEGER NOT NULL, first_step INTEGER NOT NULL,
    PRIMARY KEY (origin, origin_step))`);
  return {
    head: () => count(rows('SELECT COALESCE(MAX(seq), 0) AS head FROM events')[0]?.head),
    sharedAfter: (after, most = -1) =>
      rows(
        `SELECT e.seq, p.origin, p.origin_step, p.idx, p.count, p.text
         FROM (SELECT * FROM events WHERE seq > ? ORDER BY seq LIMIT ?) e
         JOIN pieces p ON p.origin = e.origin AND p.origin_step = e.origin_step
         ORDER BY e.seq, p.idx`,
        after,
        most,
      ).map(sharedPieceOf),
    piecesOfEvent: (origin, originStep) =>
      rows(
        `SELECT p.origin, p.origin_step, p.idx, p.count, p.text, e.seq
         FROM pieces p LEFT JOIN events e ON e.origin = p.origin AND e.origin_step = p.origin_step
         WHERE p.origin = ? AND p.origin_step = ? ORDER BY p.idx`,
        origin,
        originStep,
      ).map((row) => (typeof row.seq === 'number' ? sharedPieceOf(row) : pieceOf(row))),
    storePiece: (piece) => {
      sql.exec(
        'INSERT OR IGNORE INTO pieces (origin, origin_step, idx, count, text) VALUES (?, ?, ?, ?, ?)',
        piece.origin,
        piece.originStep,
        piece.index,
        piece.count,
        piece.text,
      );
    },
    assignSeq: (origin, originStep, pieces, covers) => {
      if (covers.length > 0)
        sql.exec(
          'INSERT OR IGNORE INTO covering (origin, origin_step, first_step) VALUES (?, ?, ?)',
          origin,
          originStep,
          Math.min(...covers),
        );
      return count(
        rows(
          'INSERT INTO events (origin, origin_step, count) VALUES (?, ?, ?) RETURNING seq',
          origin,
          originStep,
          pieces,
        )[0]?.seq,
      );
    },
    mayCover: (origin, originStep) =>
      rows(
        'SELECT origin_step FROM covering WHERE origin = ? AND origin_step > ? AND first_step <= ?',
        origin,
        originStep,
        originStep,
      ).map((row) => count(row.origin_step)),
    ...snapshotStore(sql),
    deleteEvent: (origin, originStep) => {
      sql.exec('DELETE FROM pieces WHERE origin = ? AND origin_step = ?', origin, originStep);
    },
  };
};

// The store of one person's log (log.ts), kept in their Durable Object's SQLite. Two tables: every piece a
// device sent, and every event made whole, with its place in the log. An event's text lives only in its
// pieces; the events table says which pieces make an event, and where it stands. Written here, so it meets
// the house's bar from birth.

import type { Piece, SharedPiece } from '../src/sync/protocol';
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

/** The store, over a Durable Object's SQLite: its tables made if they aren't there yet. */
export const sqliteStore = (sql: SqlStorage): Store => {
  const rows = (query: string, ...bindings: readonly SqlStorageValue[]): readonly Row[] =>
    sql.exec(query, ...bindings).toArray();
  sql.exec(`CREATE TABLE IF NOT EXISTS pieces (
    origin TEXT NOT NULL, origin_step INTEGER NOT NULL, idx INTEGER NOT NULL,
    count INTEGER NOT NULL, text TEXT NOT NULL,
    PRIMARY KEY (origin, origin_step, idx))`);
  sql.exec(`CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    origin TEXT NOT NULL, origin_step INTEGER NOT NULL, count INTEGER NOT NULL,
    UNIQUE (origin, origin_step))`);
  return {
    head: () => count(rows('SELECT COALESCE(MAX(seq), 0) AS head FROM events')[0]?.head),
    sharedAfter: (after) =>
      rows(
        `SELECT e.seq, p.origin, p.origin_step, p.idx, p.count, p.text
         FROM events e JOIN pieces p ON p.origin = e.origin AND p.origin_step = e.origin_step
         WHERE e.seq > ? ORDER BY e.seq, p.idx`,
        after,
      ).map(sharedPieceOf),
    heldOf: (origin, originStep) =>
      rows(
        `SELECT p.origin, p.origin_step, p.idx, p.count, p.text, e.seq
         FROM pieces p LEFT JOIN events e ON e.origin = p.origin AND e.origin_step = p.origin_step
         WHERE p.origin = ? AND p.origin_step = ? ORDER BY p.idx`,
        origin,
        originStep,
      ).map((row) => (typeof row.seq === 'number' ? sharedPieceOf(row) : pieceOf(row))),
    keep: (piece) => {
      sql.exec(
        'INSERT OR IGNORE INTO pieces (origin, origin_step, idx, count, text) VALUES (?, ?, ?, ?, ?)',
        piece.origin,
        piece.originStep,
        piece.index,
        piece.count,
        piece.text,
      );
    },
    share: (origin, originStep, pieces) =>
      count(
        rows(
          'INSERT INTO events (origin, origin_step, count) VALUES (?, ?, ?) RETURNING seq',
          origin,
          originStep,
          pieces,
        )[0]?.seq,
      ),
    forget: (origin, originStep) => {
      sql.exec('DELETE FROM pieces WHERE origin = ? AND origin_step = ?', origin, originStep);
    },
  };
};

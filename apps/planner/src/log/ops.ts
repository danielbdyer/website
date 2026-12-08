// The grain of the planner's log: the difference between two versions of the document, as a
// list of operations, and the operations applied back. Written here (DECISIONS.md D-008), so it
// meets the house's bar from birth.
//
// A path walks the document by key, and through a list of things with ids by id, never by
// position. An edit to a block lands on that block wherever it sits by the time the edit is
// applied, which is what lets two devices' edits meet (Phase 2). The store shares every
// unchanged subtree between versions, so the diff skips them by reference and costs the size of
// the change, not the size of the document.

/** One step of a path: a key in an object, or the item with this id in a list of them. */
export type Segment = string | { readonly id: string };
export type Path = readonly Segment[];

export type Op =
  | { readonly op: 'set'; readonly path: Path; readonly value: unknown }
  | { readonly op: 'unset'; readonly path: Path }
  | {
      readonly op: 'order';
      readonly path: Path;
      readonly ids: readonly string[];
      readonly added: Readonly<Record<string, unknown>>;
    };

type Rec = Readonly<Record<string, unknown>>;
type Identified = Rec & { readonly id: string };

const isRecord = (value: unknown): value is Rec =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasId = (value: unknown): value is Identified =>
  isRecord(value) && typeof value.id === 'string';

/** A list whose items all carry distinct ids: addressed by id, not by position. */
const isIdList = (value: unknown): value is readonly Identified[] =>
  Array.isArray(value) &&
  value.every((item) => hasId(item)) &&
  new Set(value.map((item: Identified) => item.id)).size === value.length;

/** Structural equality where a missing key and an `undefined` value are the same thing. */
export const deepEqual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]));
  }
  if (!isRecord(a) || !isRecord(b)) return false;
  const keys = (rec: Rec) => Object.keys(rec).filter((key) => rec[key] !== undefined);
  const aKeys = keys(a);
  return aKeys.length === keys(b).length && aKeys.every((key) => deepEqual(a[key], b[key]));
};

const diffRecords = (prev: Rec, next: Rec, path: Path): readonly Op[] =>
  [...new Set([...Object.keys(prev), ...Object.keys(next)])].flatMap((key): readonly Op[] => {
    const before = prev[key];
    const after = next[key];
    if (after === undefined)
      return before === undefined ? [] : [{ op: 'unset', path: [...path, key] }];
    if (before === undefined) return [{ op: 'set', path: [...path, key], value: after }];
    return diff(before, after, [...path, key]);
  });

const diffIdLists = (
  prev: readonly Identified[],
  next: readonly Identified[],
  path: Path,
): readonly Op[] => {
  const before = new Map(prev.map((item) => [item.id, item]));
  const ids = next.map((item) => item.id);
  const reordered = ids.length !== prev.length || ids.some((id, index) => prev[index]?.id !== id);
  const added = Object.fromEntries(
    next.flatMap((item) => (before.has(item.id) ? [] : [[item.id, item]])),
  );
  const order: readonly Op[] = reordered ? [{ op: 'order', path, ids, added }] : [];
  const edits = next.flatMap((item) => {
    const was = before.get(item.id);
    return was === undefined ? [] : diff(was, item, [...path, { id: item.id }]);
  });
  return [...order, ...edits];
};

/** What changed from `prev` to `next`, as operations that turn the one into the other. */
export const diff = (prev: unknown, next: unknown, path: Path = []): readonly Op[] => {
  if (prev === next) return [];
  if (isRecord(prev) && isRecord(next)) return diffRecords(prev, next, path);
  if (isIdList(prev) && isIdList(next)) return diffIdLists(prev, next, path);
  return deepEqual(prev, next) ? [] : [{ op: 'set', path, value: next }];
};

/** `node` with the value at `path` replaced by `change(value)`. A path through an id that is
 *  no longer there changes nothing: the thing it named was removed meanwhile. */
const updateAt = (node: unknown, path: Path, change: (value: unknown) => unknown): unknown => {
  const [head, ...rest] = path;
  if (head === undefined) return change(node);
  if (typeof head === 'string') {
    const rec = isRecord(node) ? node : {};
    return { ...rec, [head]: updateAt(rec[head], rest, change) };
  }
  if (!Array.isArray(node)) return node;
  return node.map((item: unknown) =>
    hasId(item) && item.id === head.id ? updateAt(item, rest, change) : item,
  );
};

const withoutKey = (node: unknown, key: string): unknown => {
  if (!isRecord(node)) return node;
  const { [key]: _gone, ...rest } = node;
  return rest;
};

const ordered = (node: unknown, ids: readonly string[], added: Rec): unknown => {
  const present = Array.isArray(node) ? node.filter((item) => hasId(item)) : [];
  const byId = new Map<string, unknown>(present.map((item) => [item.id, item]));
  return ids.flatMap((id) => {
    const item = byId.get(id) ?? added[id];
    return item === undefined ? [] : [item];
  });
};

/** One operation, applied without changing `doc`. */
export const applyOp = (doc: unknown, op: Op): unknown => {
  if (op.op === 'order') return updateAt(doc, op.path, (node) => ordered(node, op.ids, op.added));
  const parent = op.path.slice(0, -1);
  const last = op.path.at(-1);
  if (op.op === 'set') {
    return last === undefined ? op.value : updateAt(doc, op.path, () => op.value);
  }
  return typeof last === 'string' ? updateAt(doc, parent, (node) => withoutKey(node, last)) : doc;
};

/** Operations, applied in order. */
export const applyOps = (doc: unknown, ops: readonly Op[]): unknown => ops.reduce(applyOp, doc);

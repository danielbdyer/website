// Computes the difference between two versions of the document as a list of ops, and applies ops
// to a document (DECISIONS.md D-008).
//
// A path addresses the document by key, and a list of items with ids by id, never by position. An
// edit to a block applies to that block wherever it is when the edit is applied, so two devices'
// edits can merge (Phase 2). A list changes by insert, move and remove, each naming one item and the
// item it follows, so when two devices add to the same day at once, both additions are kept: neither
// change rewrites the whole list. The store reuses every unchanged subtree between versions, so the
// diff skips them by reference and costs the size of the change, not the size of the document.

/** One segment of a path: a key in an object, or the id of an item in a list. */
export type Segment = string | { readonly id: string };
export type Path = readonly Segment[];

export type Op =
  | { readonly op: 'set'; readonly path: Path; readonly value: unknown }
  | { readonly op: 'unset'; readonly path: Path }
  | {
      readonly op: 'insert';
      readonly path: Path;
      readonly id: string;
      /** The id of the item it follows; null for the head of the list. */
      readonly after: string | null;
      readonly value: unknown;
    }
  | { readonly op: 'remove'; readonly path: Path; readonly id: string }
  | {
      readonly op: 'move';
      readonly path: Path;
      readonly id: string;
      readonly after: string | null;
    };

type Rec = Readonly<Record<string, unknown>>;
type WithId = Rec & { readonly id: string };

const isRecord = (value: unknown): value is Rec =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const hasId = (value: unknown): value is WithId => isRecord(value) && typeof value.id === 'string';

/** True for a list whose items all have distinct ids. Such a list is addressed by id, not position. */
const isIdList = (value: unknown): value is readonly WithId[] =>
  Array.isArray(value) &&
  value.every((item) => hasId(item)) &&
  new Set(value.map((item: WithId) => item.id)).size === value.length;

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

/** Returns the indexes of the longest increasing subsequence of `values`: items a reorder need not move. */
const longestRising = (values: readonly number[]): ReadonlySet<number> => {
  const runs = values.reduce<readonly (readonly number[])[]>((found, value, index) => {
    const best = found
      .filter((run, at) => (values[at] ?? Infinity) < value && run.length > 0)
      .reduce<
        readonly number[]
      >((longest, run) => (run.length > longest.length ? run : longest), []);
    return [...found, [...best, index]];
  }, []);
  return new Set(runs.reduce<readonly number[]>((a, b) => (b.length > a.length ? b : a), []));
};

const diffIdLists = (
  prev: readonly WithId[],
  next: readonly WithId[],
  path: Path,
): readonly Op[] => {
  const before = new Map(prev.map((item) => [item.id, item]));
  const nextIds = new Set(next.map((item) => item.id));
  const removed: readonly Op[] = prev.flatMap((item) =>
    nextIds.has(item.id) ? [] : [{ op: 'remove', path, id: item.id } as const],
  );
  const place = new Map(prev.map((item, index) => [item.id, index]));
  const kept = next.filter((item) => before.has(item.id));
  const stays = longestRising(kept.map((item) => place.get(item.id) ?? 0));
  const staying = new Set(kept.flatMap((item, index) => (stays.has(index) ? [item.id] : [])));
  const placed: readonly Op[] = next.flatMap((item, index): readonly Op[] => {
    const after = next[index - 1]?.id ?? null;
    if (!before.has(item.id)) return [{ op: 'insert', path, id: item.id, after, value: item }];
    return staying.has(item.id) ? [] : [{ op: 'move', path, id: item.id, after }];
  });
  const edits = next.flatMap((item) => {
    const was = before.get(item.id);
    return was === undefined ? [] : diff(was, item, [...path, { id: item.id }]);
  });
  return [...removed, ...placed, ...edits];
};

/** Returns the ops that turn `prev` into `next`. */
export const diff = (prev: unknown, next: unknown, path: Path = []): readonly Op[] => {
  if (prev === next) return [];
  if (isRecord(prev) && isRecord(next)) return diffRecords(prev, next, path);
  if (isIdList(prev) && isIdList(next)) return diffIdLists(prev, next, path);
  return deepEqual(prev, next) ? [] : [{ op: 'set', path, value: next }];
};

/** Returns `node` with the value at `path` replaced by `change(value)`. If the path goes through an
 *  id that is no longer in its list, nothing changes: the item was removed in the meantime. */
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

const listOf = (node: unknown): readonly unknown[] => (Array.isArray(node) ? node : []);

const withoutId = (list: readonly unknown[], id: string) =>
  list.filter((item) => !(hasId(item) && item.id === id));

/** Inserts `item` after the item with id `after`: at the head for null, at the end if it is gone. */
const insertAfter = (list: readonly unknown[], item: unknown, after: string | null) => {
  if (after === null) return [item, ...list];
  const at = list.findIndex((other) => hasId(other) && other.id === after);
  return at === -1 ? [...list, item] : [...list.slice(0, at + 1), item, ...list.slice(at + 1)];
};

const findById = (list: readonly unknown[], id: string) =>
  list.find((item) => hasId(item) && item.id === id);

/** Applies a list op (insert, move or remove one item by id) to the list at the op's path. */
const applyListOp = (doc: unknown, op: Exclude<Op, { op: 'set' | 'unset' }>): unknown =>
  updateAt(doc, op.path, (node) => {
    const list = listOf(node);
    if (op.op === 'remove') return withoutId(list, op.id);
    if (op.op === 'insert') return insertAfter(withoutId(list, op.id), op.value, op.after);
    const item = findById(list, op.id);
    // Moving an item that was already removed changes nothing; it stays removed.
    return item === undefined ? list : insertAfter(withoutId(list, op.id), item, op.after);
  });

/** Applies one op and returns a new document; `doc` is not changed. */
export const applyOp = (doc: unknown, op: Op): unknown => {
  if (op.op !== 'set' && op.op !== 'unset') return applyListOp(doc, op);
  const parent = op.path.slice(0, -1);
  const last = op.path.at(-1);
  if (op.op === 'set') {
    return last === undefined ? op.value : updateAt(doc, op.path, () => op.value);
  }
  return typeof last === 'string' ? updateAt(doc, parent, (node) => withoutKey(node, last)) : doc;
};

/** Applies ops in order. */
export const applyOps = (doc: unknown, ops: readonly Op[]): unknown => ops.reduce(applyOp, doc);

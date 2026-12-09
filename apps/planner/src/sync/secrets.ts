// What stays on this device: the keys the person gives the planner for other services. They are
// written into this device's own log like any change, and never into the shared log, so the server
// never holds them; what the person sees is the shared planner with this device's keys laid back on.
// Written here, so it meets the house's bar from birth.

import type { NewEvent } from '../log/events';
import type { Op } from '../log/ops';

/** The settings that are this device's alone (types.ts: "stored locally only"). */
export const SECRETS = ['anthropicKey', 'unsplashKey', 'geminiKey'] as const;

export type Secrets = Readonly<Partial<Record<(typeof SECRETS)[number], unknown>>>;

type Doc = Readonly<Record<string, unknown>>;

const isRecord = (value: unknown): value is Doc =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const SECRET_KEYS = new Set<unknown>(SECRETS);
const isSecret = (key: unknown): boolean => SECRET_KEYS.has(key);

const withoutSecrets = (settings: unknown): unknown =>
  isRecord(settings)
    ? Object.fromEntries(Object.entries(settings).filter(([key]) => !isSecret(key)))
    : settings;

/** A document with its keys taken out. */
const withoutKeys = (document: unknown): unknown =>
  isRecord(document) && 'settings' in document
    ? { ...document, settings: withoutSecrets(document.settings) }
    : document;

/** An op as it may be shared: one that sets a key is dropped; one that sets what holds keys sets it without them. */
const shareableOp = (op: Op): readonly Op[] => {
  const [first, second] = op.path;
  if (first === 'settings' && isSecret(second)) return [];
  if (op.op !== 'set') return [op];
  if (op.path.length === 0) return [{ ...op, value: withoutKeys(op.value) }];
  if (op.path.length === 1 && first === 'settings') {
    return [{ ...op, value: withoutSecrets(op.value) }];
  }
  return [op];
};

/** An event as it may be shared, or nothing when all it changed was a key. */
export const toShareable = (event: NewEvent): NewEvent | undefined => {
  switch (event.kind) {
    case 'planner.seeded': {
      const document = withoutKeys(event.payload.document);
      return isRecord(document) ? { ...event, payload: { document } } : event;
    }
    case 'planner.changed': {
      const ops = event.payload.ops.flatMap(shareableOp);
      return ops.length === 0 ? undefined : { ...event, payload: { ops } };
    }
    case 'planner.drafted': {
      return event;
    }
  }
};

/** This device's keys, as they stand in a document. */
export const secretsOf = (document: unknown): Secrets => {
  const settings = isRecord(document) && isRecord(document.settings) ? document.settings : {};
  return Object.fromEntries(
    SECRETS.flatMap((key) => (key in settings ? [[key, settings[key]]] : [])),
  );
};

/** A shared document with this device's keys laid back on. */
export const withSecrets = (document: Doc | undefined, secrets: Secrets): Doc | undefined =>
  document === undefined || Object.keys(secrets).length === 0
    ? document
    : {
        ...document,
        settings: { ...(isRecord(document.settings) ? document.settings : {}), ...secrets },
      };

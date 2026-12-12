// API keys the person enters in settings (secrets). They are written to this device's log like any
// other change but are removed before an event is shared, so the server never stores them. The planner
// shown on this device is the shared planner with this device's keys added back.

import type { NewEvent } from '../log/events';
import type { Op } from '../log/ops';

/** The settings that stay on this device (types.ts: "stored locally only"). */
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

/** Removes the secrets from a document's settings. */
const withoutKeys = (document: unknown): unknown =>
  isRecord(document) && 'settings' in document
    ? { ...document, settings: withoutSecrets(document.settings) }
    : document;

/** Removes secrets from an op: an op on a secret is dropped; a set of the document or settings drops them. */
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

/** Removes secrets from an event before it is shared; returns undefined if it only changed secrets. */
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
    case 'planner.drafted':
    case 'schema.defined':
    case 'schema.chosen':
    case 'schema.withdrawn':
    case 'discussion.opened':
    case 'discussion.commented':
    case 'discussion.decided':
    case 'retrieval.surfaced':
    case 'planner.opened': {
      return event;
    }
  }
};

/** Returns the secrets in a document's settings. */
export const secretsOf = (document: unknown): Secrets => {
  const settings = isRecord(document) && isRecord(document.settings) ? document.settings : {};
  return Object.fromEntries(
    SECRETS.flatMap((key) => (key in settings ? [[key, settings[key]]] : [])),
  );
};

/** Adds this device's secrets back into a shared document. */
export const withSecrets = (document: Doc | undefined, secrets: Secrets): Doc | undefined =>
  document === undefined || Object.keys(secrets).length === 0
    ? document
    : {
        ...document,
        settings: { ...(isRecord(document.settings) ? document.settings : {}), ...secrets },
      };

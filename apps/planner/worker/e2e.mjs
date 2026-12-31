// End-to-end test of the planner's Worker against `wrangler dev` (EPIC.md Phase 2): two devices of one
// person syncing, a reconnect, a seed of several megabytes, and an image upload and download. Run by hand
// from the house's root, not part of planner:check:
//
//   pnpm exec tsx apps/planner/worker/e2e.mjs
//
// It starts its own `wrangler dev` on a spare port, with fresh local state and DEV_TENANT set, and stops it
// at the end. To run against a Worker already running instead, set PLANNER_URL (e.g.
// http://localhost:8787). It uses the planner's own helpers to build what it sends (tsx reads them).

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { authored, changedEvent, seededEvent } from '../src/log/events.ts';
import { project } from '../src/log/project.ts';
import { assemble, toBatches, toPieces } from '../src/sync/protocol.ts';
import { readSnapshot, SNAPSHOT_EVERY, SNAPSHOT_VERSION } from '../src/sync/snapshot.ts';

const PLANNER = path.join(import.meta.dirname, '..');
const AT = '2026-12-08T09:00:00.000Z';

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok });
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : ` (${detail})`}`);
};

/** Starts `wrangler dev` for the planner on its own port and state, and resolves when it is ready. */
const startWorker = async () => {
  const port = 8800 + Math.floor(Math.random() * 100);
  const state = mkdtempSync(path.join(tmpdir(), 'planner-e2e-'));
  const child = spawn(
    'pnpm',
    [
      'exec',
      'wrangler',
      'dev',
      '--port',
      String(port),
      '--persist-to',
      state,
      '--infer-origin-from-routes=false',
      ...['DEV_TENANT:test@example.com', 'ACCESS_TEAM_DOMAIN:', 'ACCESS_AUD:'].flatMap((value) => [
        '--var',
        value,
      ]),
    ],
    { cwd: PLANNER, stdio: ['ignore', 'pipe', 'pipe'], detached: true },
  );
  const output = [];
  child.stdout.on('data', (chunk) => output.push(String(chunk)));
  child.stderr.on('data', (chunk) => output.push(String(chunk)));
  const stop = () => {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      // already gone
    }
    rmSync(state, { recursive: true, force: true });
  };
  const deadline = Date.now() + 60_000;
  while (!output.join('').includes('Ready on')) {
    if (Date.now() > deadline || child.exitCode !== null) {
      stop();
      throw new Error(`wrangler dev did not start:\n${output.join('')}`);
    }
    await sleep(200);
  }
  return { url: `http://localhost:${String(port)}`, stop };
};

/** Connects a device to the sync and records every message it receives and every event it assembles. */
const device = (base, name, after, snapshots) =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(`${base.replace(/^http/, 'ws')}/sync`);
    const heard = [];
    const state = { waiting: [], whole: [] };
    socket.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      heard.push(message);
      if (message.type === 'shared') {
        const { whole, waiting } = assemble(state.waiting, message.pieces);
        state.waiting = waiting;
        state.whole = [...state.whole, ...whole];
      }
    });
    socket.addEventListener('error', () => reject(new Error(`${name} could not connect`)));
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'hello', device: name, after, snapshots }));
      resolve({
        name,
        heard,
        state,
        append: (step, event) =>
          toBatches(toPieces(name, step, event)).forEach((pieces) =>
            socket.send(JSON.stringify({ type: 'append', pieces })),
          ),
        close: () =>
          new Promise((done) => {
            socket.addEventListener('close', done);
            socket.close();
          }),
      });
    });
  });

const until = async (what, ok, ms = 20_000) => {
  const deadline = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
    await sleep(25);
  }
};

const note = (text) =>
  changedEvent(authored, AT, [{ op: 'set', path: ['days', 'mon', 'note'], value: text }]);
const order = (d) =>
  d.state.whole.map((e) => `${String(e.seq)}:${e.origin}/${String(e.originStep)}`);
const lastSeq = (d) => Math.max(0, ...d.state.whole.map((e) => e.seq));

/** A device that is far behind receives a snapshot, and one that reads no snapshots every event. Typing
 *  that another event covers is not stored again. */
const snapshots = async (base) => {
  const phone = await device(base, 'desk', 0);
  await until('welcome', () => phone.heard.some((m) => m.type === 'welcome'));
  const head = phone.heard[0].head;
  for (let step = 1; step <= SNAPSHOT_EVERY; step += 1) phone.append(step, note(String(step)));
  phone.append(SNAPSHOT_EVERY + 3, {
    ...note('typed'),
    covers: [SNAPSHOT_EVERY + 1, SNAPSHOT_EVERY + 2],
  });
  const last = head + SNAPSHOT_EVERY + 1;
  await until('every event', () => lastSeq(phone) === last, 60_000);
  phone.append(SNAPSHOT_EVERY + 2, { ...note('type'), covers: [SNAPSHOT_EVERY + 1] });
  phone.append(SNAPSHOT_EVERY + 4, note('last'));
  await until('the last event', () => lastSeq(phone) === last + 1);
  check(
    'a shorter run of typing that another event covers takes no place',
    phone.state.whole.filter((e) => e.originStep === SNAPSHOT_EVERY + 2).length === 0,
  );

  const every = await device(base, 'every', 0);
  await until('the whole log', () => lastSeq(every) === last + 1, 60_000);
  const tablet = await device(base, 'tablet', 0, SNAPSHOT_VERSION);
  await until('the snapshot', () => {
    const parts = tablet.heard.filter((m) => m.type === 'snapshot');
    return parts.length > 0 && parts.length === parts[0].count;
  });
  await sleep(300);
  const parts = tablet.heard.filter((m) => m.type === 'snapshot');
  const snapshot = readSnapshot({ seq: parts[0].seq, parts: parts.map((m) => m.text) });
  const planner = (events, from) =>
    project(
      events.map((e) => ({ ...e.event, step: e.seq })),
      from,
    );
  check(
    'a device far behind gets the same planner from a snapshot as from every event',
    JSON.stringify(planner(tablet.state.whole, snapshot).document) ===
      JSON.stringify(planner(every.state.whole).document),
    `snapshot at ${String(parts[0].seq)} in ${String(parts.length)} parts, then ${String(tablet.state.whole.length)} events of ${String(last + 1)}`,
  );
  check(
    'a device that does not read snapshots is sent none',
    !every.heard.some((m) => m.type === 'snapshot'),
  );
  await Promise.all([phone, every, tablet].map((d) => d.close()));
};

const sync = async (base) => {
  const phone = await device(base, 'phone', 0);
  const laptop = await device(base, 'laptop', 0);
  await until('welcome', () => [phone, laptop].every((d) => d.heard[0]?.type === 'welcome'));
  check('both devices are welcomed to an empty log', phone.heard[0].head === 0);

  phone.append(1, note('phone one'));
  laptop.append(1, note('laptop one'));
  phone.append(2, note('phone two'));
  laptop.append(2, note('laptop two'));
  phone.append(3, note('phone three'));
  await until('five events on both', () =>
    [phone, laptop].every((d) => d.state.whole.length === 5),
  );
  check(
    'both devices hear the same events in the same order',
    order(phone).join() === order(laptop).join(),
    order(phone).join(' '),
  );
  check('the seqs run 1 to 5', phone.state.whole.map((e) => e.seq).join() === '1,2,3,4,5');
  check(
    'the sender hears its own events back',
    phone.state.whole.filter((e) => e.origin === 'phone').length === 3,
  );

  const laptopHeard = laptop.heard.length;
  phone.append(1, note('phone one'));
  await until('the repeat answered', () => phone.state.whole.length === 6);
  await sleep(300);
  const repeat = phone.state.whole.at(-1);
  check(
    'an event sent again comes back in its old place, to the sender only',
    repeat.seq === phone.state.whole.find((e) => e.origin === 'phone' && e.originStep === 1).seq &&
      laptop.heard.length === laptopHeard,
    `seq ${String(repeat.seq)}`,
  );

  phone.append(4, { ...note('bad'), kind: 'planner.vanished' });
  await until('a refusal', () => phone.heard.some((m) => m.type === 'refused'));
  await sleep(300);
  check(
    'an invalid event is refused to the sender only, and takes no place',
    !laptop.heard.some((m) => m.type === 'refused') && laptop.state.whole.length === 5,
  );

  const holds = lastSeq(laptop);
  await laptop.close();
  phone.append(5, note('while the laptop was away'));
  phone.append(6, note('and again'));
  await until('seven events on the phone', () => lastSeq(phone) === 7);
  const back = await device(base, 'laptop', holds);
  await until('the replay', () => back.state.whole.length === 2);
  await sleep(300);
  check(
    'a device coming back hears only what it missed',
    back.heard[0].head === 7 && back.state.whole.map((e) => e.seq).join() === '6,7',
    `welcome head ${String(back.heard[0].head)}, replayed ${back.state.whole.map((e) => e.seq).join()}`,
  );

  const weeks = Array.from({ length: 2600 }, (_, n) => ({
    id: `week-${String(n)}`,
    note: `${'ünïcødé and plain text, '.repeat(40)}${String(n)}`,
  }));
  const document = { weeks };
  const size = JSON.stringify(seededEvent(authored, AT, document)).length;
  const started = Date.now();
  back.append(3, seededEvent(authored, AT, document));
  await until('the seed on both', () => [phone, back].every((d) => lastSeq(d) === 8), 60_000);
  const [onPhone, onLaptop] = [phone, back].map((d) => d.state.whole.find((e) => e.seq === 8));
  check(
    `a ${(size / 1e6).toFixed(1)} MB seed round-trips to both devices`,
    onPhone.event.kind === 'planner.seeded' &&
      JSON.stringify(onPhone.event.payload.document) === JSON.stringify(document) &&
      JSON.stringify(onLaptop.event.payload.document) === JSON.stringify(document),
    `${String(Date.now() - started)} ms`,
  );

  const fresh = await device(base, 'tablet', 0);
  await until('the whole log', () => lastSeq(fresh) === 8, 60_000);
  check(
    'a new device hears the whole log, in the same order',
    order(fresh).join() ===
      [...order(phone).slice(0, 5), '6:phone/5', '7:phone/6', '8:laptop/3'].join(),
  );
  await Promise.all([phone.close(), back.close(), fresh.close()]);
};

const images = async (base) => {
  const bytes = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from(String(Date.now())),
  ]);
  const key = createHash('sha256').update(bytes).digest('hex');
  const put = await fetch(`${base}/images/${key}`, {
    method: 'PUT',
    body: bytes,
    headers: { 'Content-Type': 'image/png' },
  });
  check('an image is put under its sha-256', put.status === 201, `status ${String(put.status)}`);
  const got = await fetch(`${base}/images/${key}`);
  const body = Buffer.from(await got.arrayBuffer());
  check(
    'the image comes back, bytes and type',
    got.status === 200 && body.equals(bytes) && got.headers.get('content-type') === 'image/png',
    `status ${String(got.status)}, ${got.headers.get('content-type')}`,
  );
  const wrong = await fetch(`${base}/images/${'0'.repeat(64)}`, {
    method: 'PUT',
    body: bytes,
    headers: { 'Content-Type': 'image/png' },
  });
  check('an image under a key not its own is refused', wrong.status === 400);
  const missing = await fetch(`${base}/images/${'1'.repeat(64)}`);
  check('an image never put is not found', missing.status === 404);
};

const main = async () => {
  const worker = process.env.PLANNER_URL
    ? { url: process.env.PLANNER_URL, stop: () => {} }
    : await startWorker();
  try {
    console.log(`against ${worker.url}`);
    await sync(worker.url);
    await snapshots(worker.url);
    await images(worker.url);
  } finally {
    worker.stop();
  }
  const failed = checks.filter((c) => !c.ok).length;
  console.log(`${String(checks.length - failed)} of ${String(checks.length)} checks passed`);
  process.exitCode = failed === 0 ? 0 : 1;
};

await main();

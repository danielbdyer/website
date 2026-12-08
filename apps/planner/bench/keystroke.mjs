#!/usr/bin/env node
// The keystroke budget, measured. EPIC.md names the requirement: p99 time from a keystroke to its
// persisted write at or under 16 ms. This drives the built app in Chromium, types like a person,
// and pairs each keydown with the first event the planner commits to its log after it.
//
//   npm run build && node bench/keystroke.mjs [--keys 120] [--delay 70]
//
// Two paths, because typing reaches storage in two ways:
//   edit  typing into an item that already exists: each keystroke changes the document
//   add   typing a new item into a day card's "+ Add" line: kept as a draft, then entered
// Each at three sizes: fresh, a year of weeks and a daily journal, and five years of both.
//
// "Persisted" means the IndexedDB transaction that appends the event completed (the page hears
// 'planner:persisted'): a closed tab keeps it. The flush to disk is the browser's own, relaxed,
// and is not timed. Timings come from the keydown's timeStamp and performance.now() on the same
// clock. The numbers are the machine's that ran this, so say which machine when you report them.
//
// A planner of a given size is made the way a real one arrives: kept where the old storage kept
// it, and brought into the log as its first event when the app opens.

import { createRequire } from 'node:module';
import { preview } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
};
const KEYS = arg('keys', 120);
const DELAY = arg('delay', 70);
const DATA_KEY = 'badumching:data';
const BUDGET_MS = 16;
/** Planner sizes, in years of use: a fresh planner, one lived in for a year, and for five. */
const SIZES = { fresh: 0, 'a year': 1, 'five years': 5 };

const INSTRUMENT = `
  window.__bench = { keys: [], writes: [] }
  addEventListener('keydown', (e) => window.__bench.keys.push(e.timeStamp), true)
  addEventListener('planner:persisted', (e) =>
    window.__bench.writes.push({ t: performance.now(), step: e.detail.step }))
`;

/** Every event in the page's log, read through a second connection to it. */
const readLog = () =>
  new Promise((resolve, reject) => {
    const open = indexedDB.open('planner');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const all = open.result.transaction('events').objectStore('events').getAll();
      all.onsuccess = () => {
        open.result.close();
        resolve(all.result);
      };
    };
  });

/** A new planner's document, as the app seeds it on a device that has never held one. */
async function freshDocument(browser, url) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.addInitScript(INSTRUMENT);
  await page.goto(url);
  await page.waitForFunction(() => window.__bench.writes.length > 0);
  const [first] = await page.evaluate(readLog);
  await context.close();
  return first.payload.document;
}

let n = 0;
const id = () => `bench${(n++).toString(36)}`;
const todo = (text, done = false) => ({ id: id(), type: 'todo', text, done });
const iso = (d) => d.toISOString().slice(0, 10);
const LINE = 'Call about the will, then a walk by the water before the light goes';

/** Years of weeks, each day with a handful of to-dos, and a journal with an entry every day. */
function livedIn(doc, years) {
  const monday = new Date(`${doc.week.start}T12:00:00Z`);
  const archive = Array.from({ length: 52 * years }, (_, w) => {
    const start = new Date(monday);
    start.setUTCDate(start.getUTCDate() - 7 * (w + 1));
    const day = (k) =>
      Array.from({ length: k }, (_, i) => todo(`${LINE} (${w}.${i})`, i % 3 !== 0));
    return {
      id: id(),
      start: iso(start),
      reviewed: true,
      intention: 'Stay with what matters',
      days: {
        mon: day(8),
        tue: day(8),
        wed: day(8),
        thu: day(8),
        fri: day(8),
        weekend: day(4),
        notes: day(6),
      },
    };
  });
  const entries = Array.from({ length: 365 * years }, (_, i) => {
    const d = new Date(monday);
    d.setUTCDate(d.getUTCDate() - i);
    return {
      id: id(),
      date: iso(d),
      blocks: [0, 1, 2].map((j) => ({ id: id(), type: 'text', text: `${LINE}, ${j}` })),
    };
  });
  return {
    ...doc,
    archive,
    lists: [...doc.lists, { id: id(), name: 'Daybook', kind: 'journal', items: [], entries }],
  };
}

function percentile(sorted, p) {
  if (!sorted.length) return NaN;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}

/** Each keydown paired with the first write after it and before the next keydown, or null. */
function pair({ keys, writes }) {
  return keys.map((k, i) => {
    const next = keys[i + 1] ?? Infinity;
    const w = writes.find((x) => x.t >= k && x.t < next);
    return w ? w.t - k : null;
  });
}

async function run(browser, url, fresh, size, path) {
  const seeded = {
    ...fresh,
    week: {
      ...fresh.week,
      days: { ...fresh.week.days, mon: [todo('Morning pages'), ...fresh.week.days.mon] },
    },
  };
  const doc = size === 'fresh' ? seeded : livedIn(seeded, SIZES[size]);
  const json = JSON.stringify(doc);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [DATA_KEY, json]);
  await page.addInitScript(INSTRUMENT);
  await page.goto(url);
  await page.waitForFunction(() => window.__appStarted === true);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');

  const target =
    path === 'edit'
      ? page.locator('.block-text.todo', { hasText: 'Morning pages' }).first()
      : page.locator('.add-input').first();
  await target.click();
  if (path === 'edit') await page.keyboard.press('End');
  await page.evaluate(() => {
    window.__bench.keys.length = 0;
    window.__bench.writes.length = 0;
  });
  const text = ' and then the slow part of the morning, tea and the notebook, '
    .repeat(4)
    .slice(0, KEYS);
  await page.keyboard.type(text, { delay: DELAY });
  await page.waitForTimeout(200);
  const typed = await page.evaluate(() => structuredClone(window.__bench));
  let untilEnter = null;
  if (path === 'add') {
    await page.evaluate(() => (window.__bench.keys.length = 0));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(200);
    const enter = await page.evaluate(() => structuredClone(window.__bench));
    untilEnter = pair(enter)[0];
  }
  const log = await page.evaluate(readLog);
  const during = new Set(typed.writes.map((w) => w.step));
  const sizes = log.filter((_, i) => during.has(i + 1)).map((e) => JSON.stringify(e).length);
  const eventBytes = sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : NaN;
  await context.close();

  const paired = pair(typed);
  const hit = paired.filter((x) => x !== null).sort((a, b) => a - b);
  return {
    path,
    size,
    bytes: json.length,
    eventBytes,
    keys: paired.length,
    persisted: hit.length,
    p50: percentile(hit, 50),
    p95: percentile(hit, 95),
    p99: percentile(hit, 99),
    max: hit.at(-1),
    untilEnter,
  };
}

const server = await preview({ preview: { port: 4317, strictPort: true }, logLevel: 'silent' });
const url = 'http://localhost:4317/';
const browser = await chromium.launch();
const results = [];
try {
  const fresh = await freshDocument(browser, url);
  for (const size of Object.keys(SIZES))
    for (const path of ['edit', 'add']) results.push(await run(browser, url, fresh, size, path));
} finally {
  await browser.close();
  await server.close();
}

const ms = (x) => (x == null || Number.isNaN(x) ? '—' : x.toFixed(2));
const ms0 = (x) => (Number.isNaN(x) ? '—' : x.toFixed(0));
const kb = (b) => `${(b / 1024).toFixed(0)} KB`;
console.log(
  `\nKeystroke to committed event · ${KEYS} keys at ${DELAY} ms · budget p99 ≤ ${BUDGET_MS} ms\n`,
);
console.log(
  '| Path | Planner | Document | Event | Keys persisted | p50 ms | p95 ms | p99 ms | max ms | Within budget |',
);
console.log('|---|---|---|---|---|---|---|---|---|---|');
for (const r of results) {
  const within = r.persisted < r.keys ? 'no: held until Enter' : r.p99 <= BUDGET_MS ? 'yes' : 'no';
  console.log(
    `| ${r.path} | ${r.size} | ${kb(r.bytes)} | ${ms0(r.eventBytes)} B | ${r.persisted} of ${r.keys} | ${ms(r.p50)} | ${ms(r.p95)} | ${ms(r.p99)} | ${ms(r.max)} | ${within} |`,
  );
}
for (const r of results.filter((r) => r.path === 'add')) {
  console.log(
    `\nadd, ${r.size}: the Enter that commits the line persists in ${ms(r.untilEnter)} ms`,
  );
}
console.log(`\nJSON ${JSON.stringify(results)}`);

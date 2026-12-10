// Carries the planner's review into a session and the person's answers back (EPIC.md Phase 4,
// "Reviewing from a session"). It connects to the planner as the person's device `relay`, reads the
// shared log, and writes only what the person answered in the session (src/relay/relay.ts).
//
//   pnpm --filter @dbd/planner relay <server address> queue
//   pnpm --filter @dbd/planner relay <server address> trees
//   pnpm --filter @dbd/planner relay <server address> answer < sheet.txt
//   pnpm --filter @dbd/planner relay <server address> answer 7.2 all but 1
//   pnpm --filter @dbd/planner relay <server address> write <day or today> <text, or - for the input>
//
// An answer sheet has one answer a line: `7.2 all`, `7.2 all but 1 3`, `7.2 later`,
// `7.2.5 revise <words>` or `7 say <words>`, where 7 is a discussion's number, 7.2 its second packet
// and 7.2.5 that packet's fifth part. `relay queue` shows the numbers.
//
// Today it reaches a planner run on this machine with `wrangler dev`. The live planner sits behind
// Cloudflare Access, and a script that signs in as the person's device is held (EPIC.md). A write to
// today goes to the day in the time zone TZ names, so run it with the person's.

import { text } from 'node:stream/consumers';
import type { NewEvent } from '../src/log/events';
import { renderTrees } from '../src/discussion/tree';
import { project } from '../src/log/project';
import {
  describeEvents,
  parseCommand,
  RELAY_DEVICE,
  relayWrites,
  renderQueue,
} from '../src/relay/relay';
import {
  assemble,
  toPieces,
  type ServerMessage,
  type SharedEvent,
  type SharedPiece,
} from '../src/sync/protocol';
import type { DayKey } from '../src/fabric/document';

const WAIT_MS = 10_000;

/** The day key for each day of the week, Sunday first. */
const DAY_OF_WEEK: readonly DayKey[] = ['weekend', 'mon', 'tue', 'wed', 'thu', 'fri', 'weekend'];

interface Device {
  /** The shared log as received so far, in seq order. */
  readonly log: () => readonly SharedEvent[];
  /** True once every event the server had at hello has arrived. */
  readonly caughtUp: () => boolean;
  /** The reasons the server gave for events it refused. */
  readonly refusals: () => readonly string[];
  readonly send: (step: number, event: NewEvent) => void;
  readonly close: () => void;
}

const connect = (base: string): Promise<Device> =>
  new Promise((resolve, reject) => {
    const socket = new WebSocket(`${base.replace(/^http/u, 'ws')}/sync`);
    let waiting: readonly SharedPiece[] = [];
    let log: readonly SharedEvent[] = [];
    let head: number | undefined;
    let refusals: readonly string[] = [];
    socket.addEventListener('message', (message) => {
      const reply = JSON.parse(String(message.data)) as ServerMessage;
      if (reply.type === 'welcome') head = reply.head;
      if (reply.type === 'refused') refusals = [...refusals, reply.reason];
      if (reply.type !== 'shared') return;
      const assembled = assemble(waiting, reply.pieces);
      waiting = assembled.waiting;
      log = [...log, ...assembled.whole];
    });
    socket.addEventListener('error', () => {
      reject(new Error(`Could not connect to ${base}/sync.`));
    });
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'hello', device: RELAY_DEVICE, after: 0 }));
      resolve({
        log: () => log,
        caughtUp: () => head !== undefined && (log.at(-1)?.seq ?? 0) >= head,
        refusals: () => refusals,
        send: (step, event) => {
          socket.send(
            JSON.stringify({ type: 'append', pieces: toPieces(RELAY_DEVICE, step, event) }),
          );
        },
        close: () => {
          socket.close();
        },
      });
    });
  });

const pause = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** Waits until `ready` is true, or throws after ten seconds. */
const waitFor = async (what: string, ready: () => boolean, until = Date.now() + WAIT_MS) => {
  if (ready()) return;
  if (Date.now() > until) throw new Error(`Timed out waiting for ${what}.`);
  await pause(50);
  await waitFor(what, ready, until);
};

/** Returns the next origin step for the relay: one past the last it wrote to the shared log. */
const nextStep = (log: readonly SharedEvent[]): number =>
  Math.max(0, ...log.flatMap((one) => (one.origin === RELAY_DEVICE ? [one.originStep] : []))) + 1;

/** Sends the events, then waits until the server has shared each, or refused one. */
const write = async (device: Device, events: readonly NewEvent[]) => {
  const first = nextStep(device.log());
  const steps = events.map((event, index) => {
    device.send(first + index, event);
    return first + index;
  });
  const isEachShared = () =>
    steps.every((step) =>
      device.log().some((one) => one.origin === RELAY_DEVICE && one.originStep === step),
    );
  await waitFor(
    'the server to share what was written',
    () => isEachShared() || device.refusals().length > 0,
  );
  const [refusal] = device.refusals();
  if (refusal !== undefined) throw new Error(`The planner refused it: ${refusal}`);
};

/** Reads everything sent on the input, or nothing when the input is a terminal. */
const readInput = async (): Promise<string> => (process.stdin.isTTY ? '' : text(process.stdin));

const needsInput = (words: readonly string[]): boolean =>
  (words[0] === 'answer' && words.length === 1) || (words[0] === 'write' && words[2] === '-');

const main = async () => {
  const [base, ...words] = process.argv.slice(2);
  if (base === undefined) throw new Error('Give the planner server address, then a command.');
  const input = needsInput(words) ? await readInput() : '';
  const command = parseCommand(words, DAY_OF_WEEK[new Date().getDay()] ?? 'notes', input);
  const device = await connect(base);
  try {
    await waitFor('the shared log', device.caughtUp);
    const projection = project(device.log().map(({ event }) => event));
    const now = new Date().toISOString();
    if (command.kind === 'trees') {
      console.log(renderTrees(projection.discussions));
      return;
    }
    const written = relayWrites(projection, command, now, () => crypto.randomUUID());
    if (command.kind === 'queue') console.log(renderQueue(projection, now));
    await write(
      device,
      written.flatMap(({ events }) => events),
    );
    if (command.kind === 'queue') return;
    written.forEach(({ said, events }) => {
      console.log(`${said} → ${describeEvents(events)}`);
    });
    console.log(`Written as ${RELAY_DEVICE}.`);
  } finally {
    device.close();
  }
};

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

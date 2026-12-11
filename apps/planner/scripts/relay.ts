// Carries the planner's review into a session and the person's answers back (EPIC.md Phase 4,
// "Reviewing from a session"). It connects to the planner as the person's device `relay`, reads the
// shared log, and writes only what the person answered in the session (src/relay/relay.ts).
//
//   pnpm --filter @dbd/planner relay <server address> queue
//   pnpm --filter @dbd/planner relay <server address> trees
//   pnpm --filter @dbd/planner relay <server address> place
//   pnpm --filter @dbd/planner relay <server address> answer < sheet.txt
//   pnpm --filter @dbd/planner relay <server address> answer 7.2 all but 1
//   pnpm --filter @dbd/planner relay <server address> write <day or today> <text, or - for the input>
//
// Place writes the trees the person has into the planner, as pages, adding only what isn't placed
// yet (src/outline/place.ts).
// A write takes in the text as a source of the person's, with a line in the day that opens it. A first
// line that starts with "# " names it; otherwise its first words do.
//
// An answer sheet has one answer a line: `7.2 all`, `7.2 all but 1 3`, `7.2 later`,
// `7.2.5 revise <words>` or `7 say <words>`, where 7 is a discussion's number, 7.2 its second packet
// and 7.2.5 that packet's fifth part. `relay queue` shows the numbers.
//
// It reaches the planner through its sync door, `POST /sync`, so it needs no socket. The live planner
// lets it in with a service token the person issued (EPIC.md Phase 4, "The relay reaches his planner").
// The relay sends the token's client id from PLANNER_ACCESS_CLIENT_ID. The session's network adds its
// secret. Behind a proxy, run it with NODE_USE_ENV_PROXY=1.
// A write to today goes to the day in the time zone TZ names, so run it with the person's.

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
  type ClientMessage,
  type ServerMessage,
  type SharedEvent,
} from '../src/sync/protocol';
import type { DayKey } from '../src/fabric/document';

/** The day key for each day of the week, Sunday first. */
const DAY_OF_WEEK: readonly DayKey[] = ['weekend', 'mon', 'tue', 'wed', 'thu', 'fri', 'weekend'];

/** Returns the header that names the service token, when PLANNER_ACCESS_CLIENT_ID is set. The id opens
 *  nothing without the secret, which the session's network adds. */
const tokenIdHeader = (): Readonly<Record<string, string>> => {
  const id = process.env.PLANNER_ACCESS_CLIENT_ID ?? '';
  return id === '' ? {} : { 'CF-Access-Client-Id': id };
};

/** Sends messages to the planner's sync door and returns its replies. */
const exchange = async (
  base: string,
  messages: readonly ClientMessage[],
): Promise<readonly ServerMessage[]> => {
  const response = await fetch(`${base}/sync`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...tokenIdHeader() },
    body: JSON.stringify(messages),
    redirect: 'manual',
  });
  if (response.status >= 300 && response.status < 400)
    throw new Error('Cloudflare Access did not let the relay in. Check its service token.');
  if (!response.ok)
    throw new Error(`The planner answered ${String(response.status)}: ${await response.text()}`);
  return (await response.json()) as readonly ServerMessage[];
};

const hello = (after: number): ClientMessage => ({ type: 'hello', device: RELAY_DEVICE, after });

/** Returns the events the replies carry, whole, in seq order. */
const eventsIn = (replies: readonly ServerMessage[]): readonly SharedEvent[] =>
  assemble(
    [],
    replies.flatMap((reply) => (reply.type === 'shared' ? reply.pieces : [])),
  ).whole;

/** Reads the whole shared log. */
const readLog = async (base: string): Promise<readonly SharedEvent[]> =>
  eventsIn(await exchange(base, [hello(0)]));

/** Returns the next origin step for the relay: one past the last it wrote to the shared log. */
const nextStep = (log: readonly SharedEvent[]): number =>
  Math.max(0, ...log.flatMap((one) => (one.origin === RELAY_DEVICE ? [one.originStep] : []))) + 1;

/** Sends the events in one request, and throws if the planner refused any of them. */
const write = async (base: string, log: readonly SharedEvent[], events: readonly NewEvent[]) => {
  if (events.length === 0) return;
  const first = nextStep(log);
  const appends = events.map(
    (event, index): ClientMessage => ({
      type: 'append',
      pieces: toPieces(RELAY_DEVICE, first + index, event),
    }),
  );
  const replies = await exchange(base, [hello(log.at(-1)?.seq ?? 0), ...appends]);
  const refusal = replies.find((reply) => reply.type === 'refused');
  if (refusal !== undefined) throw new Error(`The planner refused it: ${refusal.reason}`);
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
  const log = await readLog(base);
  const projection = project(log.map(({ event }) => event));
  const now = new Date().toISOString();
  if (command.kind === 'trees') {
    console.log(renderTrees(projection.discussions));
    return;
  }
  const written = relayWrites(projection, command, now, () => crypto.randomUUID());
  if (command.kind === 'queue') console.log(renderQueue(projection, now));
  await write(
    base,
    log,
    written.flatMap(({ events }) => events),
  );
  if (command.kind === 'queue') return;
  written.forEach(({ said, events }) => {
    console.log(`${said} → ${describeEvents(events)}`);
  });
  console.log(`Written as ${RELAY_DEVICE}.`);
};

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}

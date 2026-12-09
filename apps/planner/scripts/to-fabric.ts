// The planner's log, written as the folder the fabric reads (DECISIONS.md D-009).
//
//   pnpm --filter @dbd/planner to-fabric <server address or downloaded log> [folder]
//
// From the server, it reads `GET /export` with the person's own Cloudflare Access token: the one in
// CF_ACCESS_TOKEN, or the one `cloudflared access token` gives once `cloudflared access login` has
// been run for the planner's address. From a file, it reads a log downloaded from Settings › Kept.
// The folder (by default the house's fabric/.memory/planner, which git ignores) is made anew each
// time, whole: the same log always makes the same folder.

import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { eventsOf } from '../src/fabric/export';
import { isReplaceable, sourceOf, summarizeWrite, type LogSource } from '../src/fabric/pull';
import { folderOf } from '../src/fabric/render';

const HOUSE = path.resolve(import.meta.dirname, '../../..');
/** Where the person ran it from: pnpm runs a package's script in the package, and says where it began. */
const HERE = process.env.INIT_CWD ?? process.cwd();
const FOLDER = path.join(HOUSE, 'fabric/.memory/planner');

const accessToken = (origin: string): string | undefined => {
  const given = process.env.CF_ACCESS_TOKEN;
  if (given !== undefined && given !== '') return given;
  try {
    return execFileSync('cloudflared', ['access', 'token', `-app=${origin}`], {
      encoding: 'utf8',
    }).trim();
  } catch {
    return undefined;
  }
};

const read = async (source: LogSource): Promise<unknown> => {
  if (source.kind === 'file') return JSON.parse(await readFile(source.path, 'utf8'));
  const token = accessToken(source.origin);
  const response = await fetch(source.url, {
    headers: token === undefined ? {} : { 'cf-access-token': token },
  });
  if (!response.ok)
    throw new Error(
      `${source.url} answered ${String(response.status)}: ${await response.text()}${
        token === undefined ? ' (no Access token: run `cloudflared access login` first)' : ''
      }`,
    );
  return response.json();
};

const entriesOf = async (folder: string): Promise<readonly string[]> =>
  readdir(folder).catch(() => []);

const write = async (folder: string, files: ReadonlyMap<string, string>): Promise<void> => {
  if (!isReplaceable(await entriesOf(folder)))
    throw new Error(`${folder} holds more than weeks/ and pages/; to-fabric leaves it as it is`);
  const next = `${folder}.next`;
  await rm(next, { recursive: true, force: true });
  await Promise.all(
    [...files].map(async ([name, text]) => {
      const file = path.join(next, name);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, text);
    }),
  );
  await mkdir(next, { recursive: true });
  await rm(folder, { recursive: true, force: true });
  await mkdir(path.dirname(folder), { recursive: true });
  await rename(next, folder);
};

const [given, out = FOLDER] = process.argv.slice(2);
if (given === undefined) throw new Error('to-fabric <server address or log file> [folder]');
const source = sourceOf(given);
const files = folderOf(
  eventsOf(
    await read(
      source.kind === 'file' ? { ...source, path: path.resolve(HERE, source.path) } : source,
    ),
  ),
);
const folder = path.resolve(HERE, out);
await write(folder, files);
const touched = [...files.values()].flatMap((text) => /^touched: "(.*)"$/m.exec(text)?.[1] ?? []);
console.log(
  `${path.relative(process.cwd(), folder) || '.'}: ${summarizeWrite([...files.keys()], touched)}`,
);

import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { attributeTool } from './agents';
import { storage } from './storage';
import type { AppData } from './types';
import type { ToolSpec } from './webmcp';

const planner = (text: string) =>
  ({
    version: 1,
    updatedAt: 1,
    week: { days: { mon: [{ id: 'a', text }] } },
  }) as unknown as AppData;

const writer = (text: string): ToolSpec => ({
  name: 'edit_item',
  description: 'Edits an item.',
  inputSchema: { type: 'object', properties: { item: { type: 'string' } } },
  execute: () => {
    void storage.save(planner(text));
    return 'Edited.';
  },
});

const lastEvent = async () => {
  const events = await storage.exportLog();
  return events.at(-1);
};

describe('attributeTool', () => {
  it('attributes the change to the agent, with the reason it gave', async () => {
    await storage.load();
    await storage.save(planner('Morning pages'));
    const tool = attributeTool(writer('Morning pages, done'), 'agent:webmcp');
    await tool.execute({ item: 'a', because: 'Danny said the pages are done' });
    await storage.save(planner('Morning pages, done'));
    expect(await lastEvent()).toMatchObject({
      actor: 'agent:webmcp',
      because: 'Danny said the pages are done',
    });
  });

  it('records the tool name and arguments when no reason was given', async () => {
    const tool = attributeTool(writer('Walk by the water'), 'agent:webmcp');
    await tool.execute({ item: 'a' });
    expect(await lastEvent()).toMatchObject({
      actor: 'agent:webmcp',
      because: 'called edit_item with {"item":"a"}, without a reason',
    });
  });

  it('passes the tool its arguments without because, and adds because to its schema', async () => {
    const seen: unknown[] = [];
    const tool = attributeTool(
      { ...writer(''), execute: (args) => String(seen.splice(0, 0, args).length) },
      'agent:webmcp',
    );
    await tool.execute({ item: 'a', because: 'asked' });
    expect(seen).toEqual([{ item: 'a' }]);
    expect(tool.inputSchema).toMatchObject({
      properties: { item: {}, because: { type: 'string' } },
    });
  });

  it('returns a read-only tool unchanged', () => {
    const reader: ToolSpec = { ...writer(''), annotations: { readOnlyHint: true } };
    expect(attributeTool(reader, 'agent:webmcp')).toBe(reader);
  });

  it('attributes later edits to the author once the tool has run', async () => {
    await storage.save(planner('typed by hand'));
    expect(await lastEvent()).toMatchObject({ actor: 'author:danny' });
  });
});

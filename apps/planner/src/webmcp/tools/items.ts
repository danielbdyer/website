// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { formatMinutes, parseMinutes } from '../../capacity';
import { canHoldCalendar } from '../../months';
import { useStore } from '../../store';
import {
  calendarPageOf,
  describeAdded,
  landing,
  prepareAdd,
  unplacedDays,
  type PreparedBlock,
} from '../adding';
import { isIsoDate } from '../days';
import { describe } from '../describe';
import { listPlace, listWeek } from '../listing';
import {
  allItems,
  blocksAt,
  calendarNote,
  ensureCalendar,
  findItem,
  openEntry,
  pickItem,
  resolvePlace,
  sameLocLoose,
  type FoundBlock,
  type Place,
} from '../places';
import { listSocial } from '../posts';
import { groupBy, isSaid, str, toolError, type Args, type ToolSpec } from '../spec';
import { BLOCK_TYPE, EDITABLE_KINDS, esc, plain, shortId } from '../words';

/** One item is a list of one; an item's fields given bare, with no list around them, are read as that. */
function itemsOf(items: unknown, rest: Args): Args[] {
  if (Array.isArray(items)) return items as Args[];
  if (items && typeof items === 'object') return [items as Args];
  return str(rest.text).trim() || str(rest.type).trim() ? [rest] : [];
}

/** What the note on items dealt across the week calls them: all of the call's items, or some. */
function dealtWhat(loose: number, all: number): string {
  if (loose === all) return loose === 1 ? 'it was' : 'they were';
  return `${loose} of them ${loose === 1 ? 'was' : 'were'}`;
}

/** Every item checked before any lands: they all land, or none do and the answer names the problem. */
function prepareAll(list: Args[], fallback: string, dealt?: { where: string[] }): PreparedBlock[] {
  const namesPlace = (it: Args) => !!str(it.where).trim();
  return list.map((it, i) => {
    // An item that names nowhere takes the next of the days dealt out.
    const dealtTo = dealt?.where[list.slice(0, i).filter((x) => !namesPlace(x)).length] ?? '';
    try {
      return prepareAdd(it, namesPlace(it) ? '' : fallback || dealtTo);
    } catch (error) {
      const what = str(it.text).trim();
      throw toolError(
        `Item ${i + 1}${what ? ` ("${what}")` : ''}: ${error instanceof Error ? error.message : String(error)} Nothing was added.`,
      );
    }
  });
}

const CLEAR = /^(none|clear|0)$/i;

/** An edit's fields, every one checked before anything changes, so a bad one leaves the item as it was. */
function checkEdit(f: FoundBlock, { text, type, estimate, repeat }: Args) {
  const newText = str(text).trim();
  const newType = str(type).trim().toLowerCase();
  const est = str(estimate).trim();
  if (!newText && !newType && !est && typeof repeat !== 'boolean')
    throw toolError('Give new text, a new type, an estimate, repeat, or a mix of them.');
  const { loc, parentId } = f.ref;
  if (
    typeof repeat === 'boolean' &&
    (loc.kind !== 'day' ||
      loc.day === 'notes' ||
      parentId ||
      f.block.type !== 'todo' ||
      f.block.eventId)
  ) {
    throw toolError(
      'Only a top-level to-do on a weekday can repeat. Move it to a day first. Nothing was changed.',
    );
  }
  const clearEstimate = CLEAR.test(est);
  const minutes = est && !clearEstimate ? parseMinutes(est) : undefined;
  if (est && !clearEstimate && !minutes)
    throw toolError(
      'estimate should be a length of time, such as 30m, 2h, or 1h30, or none to clear it. Nothing was changed.',
    );
  const kind = newType ? BLOCK_TYPE[newType] : undefined;
  // Only the kinds a line of text can turn into: goals, dividers and calendars are added, not converted to.
  if (newType && (!kind || !EDITABLE_KINDS.has(kind)))
    throw toolError(
      'type must be one of todo, bullet, number, heading, text. Nothing was changed.',
    );
  if (kind && !EDITABLE_KINDS.has(f.block.type)) {
    throw toolError(
      `"${plain(f.block.text) || f.block.type}" is a ${f.block.type}, which cannot be turned into another kind of item. Nothing was changed.`,
    );
  }
  return { newText, newType, kind, clearEstimate, minutes, repeat };
}

/** Make a checked edit, field by field; what changed, in words. */
function applyEdit(f: FoundBlock, e: ReturnType<typeof checkEdit>): string[] {
  const store = useStore.getState();
  const { loc, parentId, id } = f.ref;
  const repeatChange = (): string | undefined => {
    if (e.repeat === true && !f.block.routineId) {
      store.setRepeat(loc, id, 'weekdays');
      return 'it now repeats every weekday';
    }
    if (e.repeat !== false || !f.block.routineId) return undefined;
    store.setRepeat(loc, id, false);
    return 'it no longer repeats';
  };
  const estimateChange = (): string | undefined => {
    if (e.clearEstimate) {
      store.updateBlock(loc, id, { minutes: undefined }, parentId);
      return 'the estimate is cleared';
    }
    if (!e.minutes) return undefined;
    store.updateBlock(loc, id, { minutes: e.minutes }, parentId);
    return `it should take ${formatMinutes(e.minutes)}`;
  };
  const textChange = (): string | undefined => {
    if (!e.newText) return undefined;
    store.updateBlock(loc, id, { text: esc(e.newText) }, parentId);
    return `text is now "${e.newText}"`;
  };
  const kindChange = (): string | undefined => {
    if (!e.kind) return undefined;
    store.convertBlock(loc, id, e.kind, parentId);
    return `it is now a ${e.newType}`;
  };
  // In this order: each change sees the ones before it.
  return [repeatChange(), estimateChange(), textChange(), kindChange()].filter(isSaid);
}

/** Where in the destination a moved item goes: above the item named in `before`, else at the end. */
function anchorIn(dest: Place, anchor: string): { index?: number; name: string } {
  if (!anchor) return { name: '' };
  // Looked for among the destination's own top-level items, whatever kind of place it is.
  const loc = dest.loc;
  const there: FoundBlock[] = loc
    ? blocksAt(loc).map((b) => ({ ref: { id: b.id, loc }, block: b, where: dest.label }))
    : [];
  const target = pickItem(
    anchor,
    there,
    `at the top level of ${dest.label}`,
    ' Name an item that is there, or leave "before" out. Nothing was moved.',
  );
  return {
    index: there.findIndex((t) => t.block.id === target.block.id),
    name: plain(target.block.text),
  };
}

export const getItemsTool: ToolSpec = {
  name: 'get_items',
  description:
    'Read what is on the planner: the whole week (default), one day, or a page such as Icebox, a board, a journal, a Gantt, or a social media page (its lanes, posts to confirm, and five weeks of posts). A page with a calendar lists its lines, then its dated items by day. Each item comes with its done state, any estimate, and a short id the other tools take; each weekday shows its hours against its capacity. A very full week shows its fullest days as a count: ask for those days by name.',
  inputSchema: {
    type: 'object',
    properties: {
      where: {
        type: 'string',
        description:
          'A day (Monday…Friday, Weekend, Notes, today) or a page name. Leave out for the whole week.',
      },
      date: {
        type: 'string',
        description:
          'YYYY-MM-DD. Journal: that entry (default: the newest five). Social: first of five weeks shown (default this week). Ordinary page: one calendar day.',
      },
    },
  },
  // Meeting titles come from calendar invites, which anyone can send: not the user's own words.
  annotations: { readOnlyHint: true, untrustedContentHint: true },
  execute: ({ where, date }) => {
    const w = str(where).trim();
    if (!w || /^(this )?week$/i.test(w)) return listWeek();
    const d = str(date).trim();
    if (d && !isIsoDate(d)) throw toolError('date must be written as YYYY-MM-DD.');
    const place = resolvePlace(w, undefined, d || undefined);
    if (place.list?.kind === 'social') return listSocial(place.list, d || undefined);
    if (d && place.missingEntry && place.list) {
      const dates = (place.list.entries ?? []).slice(0, 8).map((e) => e.date);
      return `${place.list.name} has no entry for ${d}. ${dates.length > 0 ? `Its newest entries: ${dates.join(', ')}.` : 'It has no entries yet.'} add_journal_entry starts one.`;
    }
    if (d && place.loc?.kind === 'entry') {
      const items = allItems(place);
      return items.length > 0
        ? `${place.label}:\n` +
            items.map((f) => `${describe(f.block)} (id ${shortId(f.block.id)})`).join('\n')
        : `${place.label} is empty.`;
    }
    return listPlace(place);
  },
};

export const addItemsTool: ToolSpec = {
  name: 'add_items',
  description:
    "Add one item or many, each to its own day of this week or page: a single to-do, or a whole brain dump sorted in one call. Each is a to-do unless typed. Items with no where are spread at random across the weekdays still ahead. On a board an item becomes a card (first column unless one is named); in a journal it goes into today's entry; with a date on an ordinary page it goes on that day of the page's calendar. All are checked first: they all land, or none do and the answer names the problem.",
  inputSchema: {
    type: 'object',
    properties: {
      items: {
        type: 'array',
        description:
          'One to 30 items, in the order they should appear. A single item is a list of one.',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', description: 'The item, as the user phrased it.' },
            where: {
              type: 'string',
              description:
                "Day (Monday…Friday, Weekend, Notes, today, tomorrow) or page name. Falls back to the call's where; with neither, a random weekday still ahead.",
            },
            type: {
              type: 'string',
              enum: ['todo', 'bullet', 'number', 'heading', 'text', 'divider', 'calendar', 'goal'],
              description:
                'Kind of item; todo by default. calendar: a month view on a page, one per page. goal: a Goal block on a page.',
            },
            column: { type: 'string', description: 'Board pages only: the column.' },
            date: {
              type: 'string',
              description:
                "YYYY-MM-DD. Journal pages: the entry. Ordinary pages: the day of the page's calendar.",
            },
            estimate: {
              type: 'string',
              description: 'How long it will take, such as 30m, 2h, or 1h30.',
            },
            goal: { type: 'string', description: 'A goal this item serves, by name.' },
          },
          required: ['text'],
        },
      },
      where: {
        type: 'string',
        description:
          'Where items without a where of their own go. Leave out to spread them at random across the weekdays still ahead; say Notes to park them there.',
      },
    },
    required: ['items'],
  },
  execute: ({ items, where, ...rest }) => {
    const list = itemsOf(items, rest);
    if (list.length === 0)
      throw toolError(
        'Give at least one item: items: [{ text, where?, type?, estimate?, goal? }].',
      );
    if (list.length > 30)
      throw toolError('At most 30 items in one call; send the rest in another.');
    const fallback = str(where).trim();
    // Items that name nowhere, with no call-wide where either, are dealt across the week.
    const loose = fallback ? 0 : list.filter((it) => !str(it.where).trim()).length;
    const dealt = loose ? unplacedDays(loose, dealtWhat(loose, list.length)) : undefined;
    // Everything checked out: journal entries that were missing are started now, not before.
    const prepared = prepareAll(list, fallback, dealt).map((p) => ({ ...p, loc: landing(p) }));
    const cal = prepared.flatMap((p) => {
      const page = calendarPageOf(p);
      return page && ensureCalendar(page.id) ? [page.name] : [];
    });
    // One insert per landing spot keeps the order the items were given in.
    for (const ps of groupBy(prepared, (p) => JSON.stringify([p.loc, p.parentId ?? ''])).values()) {
      useStore.getState().insertBlocks(
        ps[0].loc,
        undefined,
        ps.map((p) => p.block),
        ps[0].parentId,
        false,
      );
    }
    const byLabel = groupBy(prepared, (p) =>
      p.underGoal ? `${p.label} › under "${p.goalName}"` : p.label,
    );
    return (
      `Added ${prepared.length} ${prepared.length === 1 ? 'item' : 'items'}.${dealt ? ` ${dealt.note}` : ''}${calendarNote(cal)}\n` +
      [...byLabel].map(([label, ps]) => `${label}: ${ps.map(describeAdded).join('; ')}`).join('\n')
    );
  },
};

export const completeItemTool: ToolSpec = {
  name: 'complete_item',
  description:
    'Mark a to-do done, or not done. Find it by its text (part of it is fine) or by the id from get_items; name the day or page when the same text appears in several places.',
  inputSchema: {
    type: 'object',
    properties: {
      item: { type: 'string', description: 'The to-do, by text or id.' },
      where: { type: 'string', description: 'Day or page to look in. Optional.' },
      done: { type: 'boolean', description: 'true to check it off (default), false to reopen it.' },
    },
    required: ['item'],
  },
  execute: ({ item, where, done }) => {
    const f = findItem(str(item), str(where) || undefined);
    if (f.block.type !== 'todo')
      throw toolError(
        `"${plain(f.block.text)}" is a ${f.block.type}, not a to-do. Use edit_item to turn it into one first.`,
      );
    const value = done === undefined ? true : Boolean(done);
    useStore.getState().updateBlock(f.ref.loc, f.ref.id, { done: value }, f.ref.parentId);
    return `${value ? 'Checked off' : 'Reopened'} "${plain(f.block.text)}" on ${f.where}.`;
  },
};

export const editItemTool: ToolSpec = {
  name: 'edit_item',
  description:
    "Change an item's text, turn it into another kind of item (todo, bullet, heading, text), or set how long a to-do will take. Find it by text or id, naming the day or page if needed.",
  inputSchema: {
    type: 'object',
    properties: {
      item: { type: 'string', description: 'The item to change, by text or id.' },
      where: { type: 'string', description: 'Day or page to look in. Optional.' },
      text: { type: 'string', description: 'New text for the item.' },
      type: {
        type: 'string',
        enum: ['todo', 'bullet', 'number', 'heading', 'text'],
        description: 'New kind of item.',
      },
      estimate: {
        type: 'string',
        description: 'How long it will take, such as 30m, 2h, or 1h30; "none" clears it.',
      },
      repeat: {
        type: 'boolean',
        description: 'true makes a weekday to-do repeat every weekday (a routine); false stops it.',
      },
    },
    required: ['item'],
  },
  execute: (args) => {
    const f = findItem(str(args.item), str(args.where) || undefined);
    const changes = applyEdit(f, checkEdit(f, args));
    if (changes.length === 0)
      return `"${plain(f.block.text)}" on ${f.where} was already like that; nothing changed.`;
    return `Updated "${plain(f.block.text)}" on ${f.where}: ${changes.join('; ')}.`;
  },
};

export const moveItemTool: ToolSpec = {
  name: 'move_item',
  description:
    'Move an item to another day of this week or to a page, or reorder it within its list. It lands at the end unless "before" names the item it should sit above. With a date and an ordinary page it goes onto that day of the page\'s calendar (added if the page has none); a date of "none" takes it off the calendar back onto the page. Find it by text or id, naming where it is now if the text is not unique.',
  inputSchema: {
    type: 'object',
    properties: {
      item: { type: 'string', description: 'The item to move, by text or id.' },
      to: {
        type: 'string',
        description: 'Destination day (Monday…Friday, Weekend, Notes, today, tomorrow) or page.',
      },
      from: { type: 'string', description: 'Where the item is now. Optional.' },
      column: { type: 'string', description: 'Board destinations only: the column to move it to.' },
      date: {
        type: 'string',
        description:
          'Ordinary pages: the day of the page\'s calendar to put it on, as YYYY-MM-DD; "none" takes it off the calendar.',
      },
      before: {
        type: 'string',
        description:
          'An item already at the destination, by text or id, to place this one directly above. Leave out for the end.',
      },
    },
    required: ['item', 'to'],
  },
  execute: ({ item, to, from, column, date, before }) => {
    const f = findItem(str(item), str(from) || undefined);
    const day = str(date).trim();
    const dest = resolvePlace(
      str(to),
      str(column) || undefined,
      /^none$/i.test(day) ? undefined : day || undefined,
    );
    if (!dest.loc && !dest.missingEntry)
      throw toolError(`"${dest.label}" is a timeline and holds tasks, not items.`);
    const anchor = anchorIn(dest, str(before).trim());
    // Nothing can fail from here on: only now is a missing journal entry or calendar added.
    const loc =
      dest.missingEntry && dest.list ? openEntry(dest.list.id, dest.missingEntry) : dest.loc;
    if (!loc) throw toolError(`"${dest.label}" is a timeline and holds tasks, not items.`);
    const cal =
      loc.kind === 'schedule' &&
      dest.list &&
      canHoldCalendar(dest.list) &&
      ensureCalendar(dest.list.id)
        ? [dest.list.name]
        : [];
    useStore.getState().moveMany([f.ref], loc, anchor.index);
    const placed = anchor.name ? ` above "${anchor.name}"` : '';
    return (
      (sameLocLoose(f.ref.loc, loc)
        ? `Moved "${plain(f.block.text)}" within ${dest.label}${placed}.`
        : `Moved "${plain(f.block.text)}" from ${f.where} to ${dest.label}${placed}.`) +
      calendarNote(cal)
    );
  },
};

export const deleteItemTool: ToolSpec = {
  name: 'delete_item',
  description:
    'Remove an item from the planner for good. Find it by text or id, naming the day or page when needed. Prefer complete_item when the user just finished something.',
  inputSchema: {
    type: 'object',
    properties: {
      item: { type: 'string', description: 'The item to delete, by text or id.' },
      where: { type: 'string', description: 'Day or page to look in. Optional.' },
    },
    required: ['item'],
  },
  annotations: { consequentialHint: true },
  execute: ({ item, where }) => {
    const f = findItem(str(item), str(where) || undefined);
    useStore.getState().deleteBlock(f.ref.loc, f.ref.id, f.ref.parentId);
    return `Deleted "${plain(f.block.text)}" from ${f.where}.`;
  },
};

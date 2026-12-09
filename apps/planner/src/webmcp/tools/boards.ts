// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import type { CardFieldDef, List } from '../../types';
import { formatEstimate, parseEstimate } from '../../workback';
import { isIsoDate } from '../days';
import { pageByName } from '../find';
import { findItem, type FoundBlock } from '../places';
import { resolvePlatforms } from '../posts';
import { csv, str, toolError, type ToolSpec } from '../spec';
import { plain } from '../words';

/** A value for a card field, as stored and as said back. */
interface FieldValue {
  stored: string;
  shown: string;
}

/** What a card's field holds once the value given is read the way the field reads it. */
function fieldValue(list: List, card: FoundBlock, def: CardFieldDef, raw: string): FieldValue {
  if (raw && def.type === 'date' && !isIsoDate(raw))
    throw toolError(`${def.name} needs a date written as YYYY-MM-DD.`);
  if (raw && def.type === 'estimate') {
    const days = parseEstimate(raw);
    if (days == null)
      throw toolError(`${def.name} needs a number of working days, such as 3, 3d, or 2w.`);
    return { stored: String(days), shown: formatEstimate(days) };
  }
  if (def.type === 'depends') {
    const names = /^(none|nothing|clear|-)$/i.test(raw) ? [] : csv(raw);
    const found = names.map((n) => findItem(n, list.name));
    if (found.some((c) => c.block.id === card.block.id))
      throw toolError(`"${plain(card.block.text)}" can't depend on itself.`);
    return {
      stored: [...new Set(found.map((c) => c.block.id))].join(','),
      shown: found.map((c) => `"${plain(c.block.text)}"`).join(', '),
    };
  }
  if (def.type === 'tags') {
    // Tags are named the way the board shows them; new names are added to the board.
    return { stored: resolvePlatforms(list, raw).join(','), shown: csv(raw).join(', ') };
  }
  return { stored: raw, shown: raw };
}

export const setCardFieldTool: ToolSpec = {
  name: 'set_card_field',
  description:
    "Fill in a field on a board card: assignee, due date (YYYY-MM-DD), description, tags (comma-separated; new names are created), estimate (working days, e.g. 3d or 2w), or what it depends on (other cards by name, comma-separated; 'none' clears). Field names are the board's own, such as Assignee, Due, Estimate, Depends on.",
  inputSchema: {
    type: 'object',
    properties: {
      item: { type: 'string', description: 'The card, by text or id.' },
      board: { type: 'string', description: 'The board page. Optional when there is only one.' },
      field: { type: 'string', description: 'Field name, e.g. Assignee, Due, Tags, Description.' },
      value: {
        type: 'string',
        description:
          'The value; empty clears it. Tags, or the cards a card depends on, as a comma-separated list.',
      },
    },
    required: ['item', 'field', 'value'],
  },
  execute: ({ item, board, field, value }) => {
    const list = pageByName(str(board), 'board');
    const f = findItem(str(item), list.name);
    const fname = str(field).trim().toLowerCase();
    const fields = list.cardFields ?? [];
    const def =
      fields.find((c) => c.name.toLowerCase() === fname) ??
      fields.find((c) => c.name.toLowerCase().includes(fname));
    if (!def)
      throw toolError(
        `"${list.name}" has no field "${String(field)}". Fields: ${fields.map((c) => c.name).join(', ')}.`,
      );
    const { stored, shown } = fieldValue(list, f, def, str(value).trim());
    useStore
      .getState()
      .updateBlock(
        f.ref.loc,
        f.ref.id,
        { fields: { ...f.block.fields, [def.id]: stored } },
        f.ref.parentId,
      );
    return stored
      ? `Set ${def.name} of "${plain(f.block.text)}" to ${shown}.`
      : `Cleared ${def.name} on "${plain(f.block.text)}".`;
  },
};

export const addColumnTool: ToolSpec = {
  name: 'add_column',
  description: 'Add a new column to a board page, after the existing ones.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'The column name.' },
      board: { type: 'string', description: 'The board page. Optional when there is only one.' },
    },
    required: ['name'],
  },
  execute: ({ name, board }) => {
    const n = str(name).trim();
    if (!n) throw toolError('Give the column a name.');
    const list = pageByName(str(board), 'board');
    if ((list.columns ?? []).some((c) => c.name.toLowerCase() === n.toLowerCase()))
      throw toolError(`"${list.name}" already has a column called "${n}".`);
    useStore.getState().addColumn(list.id, n);
    return `Added column "${n}" to ${list.name}.`;
  },
};

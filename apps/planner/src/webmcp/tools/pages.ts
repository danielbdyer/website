// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useStore } from '../../store';
import type { List } from '../../types';
import { toISODate } from '../../week';
import { DAY_BY_NAME, isIsoDate } from '../days';
import { pageByName } from '../find';
import { openEntry, resolvePlace } from '../places';
import { str, toolError, type ToolSpec } from '../spec';

export const openViewTool: ToolSpec = {
  name: 'open_view',
  description:
    'Bring this week or a page (Icebox, Board, Gratitude Journal, Gantt, …) onto the screen so the user can see it.',
  inputSchema: {
    type: 'object',
    properties: {
      view: {
        type: 'string',
        description:
          '"this week", "review" (the weekly review of last week), "guide" (how this works), or a page name.',
      },
    },
    required: ['view'],
  },
  execute: ({ view }) => {
    const v = str(view).trim();
    const store = useStore.getState();
    if (!v || /^(this )?week$/i.test(v) || DAY_BY_NAME[v.toLowerCase()]) {
      store.setReviewOpen(false);
      store.setView({ name: 'week' });
      return 'Showing this week.';
    }
    if (/^(the )?(guide|help|how (this|it) works)$/i.test(v)) {
      const from = store.view.name === 'guide' ? store.view.from : store.view;
      store.setReviewOpen(false);
      store.setView({ name: 'guide', from });
      return 'Showing the guide: how this works.';
    }
    if (/^(the |weekly )?review$|^last week/i.test(v)) {
      if (store.data.archive.length === 0) throw toolError('There is no past week to review yet.');
      store.setReviewOpen(true);
      return 'Showing the weekly review of last week.';
    }
    const place = resolvePlace(v);
    if (!place.list) {
      store.setView({ name: 'week' });
      return `Showing this week (${place.label}).`;
    }
    store.setReviewOpen(false);
    store.setView({ name: 'list', listId: place.list.id });
    return `Showing ${place.list.name}.`;
  },
};

export const addJournalEntryTool: ToolSpec = {
  name: 'add_journal_entry',
  description:
    "Start a new entry in a journal page, seeded from the page's template, dated today or a given day. Use add_items with the journal's name to write into it afterwards.",
  inputSchema: {
    type: 'object',
    properties: {
      page: { type: 'string', description: 'The journal page. Optional when there is only one.' },
      date: { type: 'string', description: 'Entry date as YYYY-MM-DD. Defaults to today.' },
    },
  },
  execute: ({ page, date }) => {
    const list = pageByName(str(page), 'journal');
    const d = str(date).trim() || toISODate(new Date());
    if (!isIsoDate(d)) throw toolError('date must be written as YYYY-MM-DD.');
    if ((list.entries ?? []).some((e) => e.date === d))
      return `${list.name} already has an entry for ${d}; add_items writes into it.`;
    openEntry(list.id, d);
    return `Started the ${d} entry in ${list.name}.`;
  },
};

export const createPageTool: ToolSpec = {
  name: 'create_page',
  description:
    'Create a new page in the sidebar and show it: a doc (a simple list), a kanban board, a journal with dated entries, a Gantt timeline, or a social media page (ideas and drafts over the weeks ahead, posts tagged by platform). New pages come with starter content to edit.',
  inputSchema: {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'The page name.' },
      kind: {
        type: 'string',
        enum: ['doc', 'board', 'journal', 'gantt', 'social'],
        description: 'What kind of page. Defaults to doc.',
      },
    },
    required: ['name'],
  },
  execute: ({ name, kind }) => {
    const n = str(name).trim();
    if (!n) throw toolError('Give the page a name.');
    const k = (str(kind).trim().toLowerCase() || 'doc') as List['kind'];
    if (!['doc', 'board', 'journal', 'gantt', 'social'].includes(k as string))
      throw toolError('kind must be doc, board, journal, gantt, or social.');
    const { data } = useStore.getState();
    if (data.lists.some((l) => l.name.toLowerCase() === n.toLowerCase()))
      throw toolError(`A page called "${n}" already exists.`);
    useStore.getState().addList(n, k);
    return `Created the ${k} page "${n}" and opened it.`;
  },
};

export const deletePageTool: ToolSpec = {
  name: 'delete_page',
  description:
    'Delete a page from the sidebar for good, with everything on it. Ask the user before using this.',
  inputSchema: {
    type: 'object',
    properties: {
      page: { type: 'string', description: 'The page name, exactly.' },
    },
    required: ['page'],
  },
  annotations: { consequentialHint: true },
  execute: ({ page }) => {
    const n = str(page).trim().toLowerCase();
    const { data } = useStore.getState();
    const list = data.lists.find((l) => l.name.toLowerCase() === n);
    if (!list)
      throw toolError(
        `No page called "${String(page)}" (the name must match exactly). Pages: ${data.lists.map((l) => l.name).join(', ')}.`,
      );
    useStore.getState().deleteList(list.id);
    useStore.getState().setView({ name: 'week' });
    return `Deleted the page "${list.name}".`;
  },
};

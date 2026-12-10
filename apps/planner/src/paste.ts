// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import type { Block, BlockType } from './types'
import { normalizeUrl } from './text'

/**
 * A block read from the clipboard. A paste keeps headings, paragraphs, bullets, numbered items and
 * to-dos, nested as they were, with bold/italic/strike/underline/code/links/colour, and leaves
 * everything else (fonts, sizes, backgrounds, images, scripts) behind. It reads Google Docs, Word,
 * Notion, Apple Notes, web pages, this app's own blocks, and plain text with Markdown-ish prefixes.
 */
export interface PastedBlock {
  type: BlockType
  /** Inline HTML in the same dialect the editor stores. */
  text: string
  done?: boolean
  children?: PastedBlock[]
  /** The picture's address, for an image block. */
  src?: string
  /** The cells' HTML by row, for a table block. Every row is the same length. */
  rows?: string[][]
  header?: boolean
}

const BLOCK_TYPES: BlockType[] = ['todo', 'bullet', 'number', 'toggle', 'h1', 'h2', 'text', 'image', 'table', 'rule', 'calendar']

const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const escAttr = (s: string) => esc(s).replaceAll('"', '&quot;')

/** Elements that start a new line of their own. */
const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'center', 'dd', 'details', 'dialog', 'div', 'dl', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header',
  'hgroup', 'hr', 'img', 'li', 'main', 'nav', 'ol', 'p', 'picture', 'pre', 'section', 'summary', 'table',
  'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul',
])
const BLOCK_SELECTOR = [...BLOCK_TAGS].join(',')

/** Elements whose contents are left out of every block. */
const DROP_TAGS = new Set([
  'area', 'audio', 'base', 'button', 'canvas', 'embed', 'head', 'iframe', 'input', 'link', 'map',
  'meta', 'noscript', 'object', 'script', 'select', 'source', 'style', 'svg', 'template',
  'textarea', 'title', 'video',
])

/** A detached element holding the given HTML, to read or edit it as a tree. */
function htmlBox(html: string): HTMLDivElement {
  const box = document.createElement('div')
  box.innerHTML = html
  return box
}

/** Maps a list in order, passing a state from each step to the next. */
function mapWithState<T, S, R>(xs: readonly T[], initial: S, step: (state: S, x: T, i: number) => [S, R]): R[] {
  let state = initial
  return xs.map((x, i) => {
    const [next, result] = step(state, x, i)
    state = next
    return result
  })
}

/** Cuts a list into groups of neighbours. A new group starts wherever `together` is false for an item and the one before it. */
function groupAdjacent<T>(xs: readonly T[], together: (before: T, item: T) => boolean): T[][] {
  const starts = xs.flatMap((x, i) => (i > 0 && together(xs[i - 1], x) ? [] : [i]))
  return starts.map((start, k) => xs.slice(start, starts.at(k + 1) ?? xs.length))
}

/**
 * Blocks to place in a tree. They go under the block of the entry whose id is `parent`, or at the top
 * level when `parent` is -1. Only an entry with a single block is ever a parent.
 */
interface Entry {
  id: number
  parent: number
  blocks: PastedBlock[]
}

/** The top-level blocks of the tree the entries describe, each block's children in the order the entries came. */
function nest(entries: Entry[]): PastedBlock[] {
  const nested = entries.filter((e) => e.parent >= 0).toSorted((a, b) => a.parent - b.parent)
  const under = new Map(
    groupAdjacent(nested, (a, b) => a.parent === b.parent).map((group): [number, Entry[]] => [group[0].parent, group]),
  )
  const build = (e: Entry): PastedBlock[] => {
    const kids = under.get(e.id)
    if (!kids) return e.blocks
    return e.blocks.map((b) => ({ ...b, children: [...(b.children ?? []), ...kids.flatMap(build)] }))
  }
  return entries.filter((e) => e.parent < 0).flatMap(build)
}

/** The address of a picture the page can show (a web address or embedded data), or null. Tracking pixels and icons are skipped. */
function imageSrc(img: Element): string | null {
  const raw = img.getAttribute('src') ?? ''
  const w = Number(img.getAttribute('width') ?? 0)
  const h = Number(img.getAttribute('height') ?? 0)
  if ((w && w < 24) || (h && h < 24)) return null
  if (/^data:image\//i.test(raw)) return raw
  if (raw.startsWith('//')) return 'https:' + raw
  return /^https?:\/\//i.test(raw) ? raw : null
}

interface Fmt {
  b: boolean
  i: boolean
  s: boolean
  u: boolean
  code: boolean
  link: boolean
}

const NO_FMT: Fmt = { b: false, i: false, s: false, u: false, code: false, link: false }

const probe = () => document.createElement('span')

/**
 * A text colour worth keeping: none of the near-black or near-white defaults every app writes on
 * every span (the page's own colour serves for those), and nothing see-through.
 */
function usableColor(raw: string): string | null {
  if (!raw) return null
  const p = probe()
  p.style.color = raw
  const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(p.style.color)
  if (!m) return null
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const alpha = m[4] === undefined ? 1 : Number(m[4])
  if (alpha < 0.5) return null
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  const chroma = Math.max(r, g, b) - Math.min(r, g, b)
  if (chroma < 40 && (lum < 0.3 || lum > 0.85)) return null
  const hex = (n: number) => n.toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

const collapse = (s: string) => s.replaceAll(/[\t\n\r ]+/g, ' ').replaceAll(' ', ' ')

/** Inline HTML for a node and everything inside it, in the editor's own dialect. */
function inlineHtml(node: Node, fmt: Fmt, pre = false): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const data = (node as Text).data
    return pre ? esc(data).replaceAll('\n', '<br>') : esc(collapse(data))
  }
  if (!(node instanceof Element)) return ''
  const tag = node.tagName.toLowerCase()
  if (DROP_TAGS.has(tag) || tag === 'img') return ''
  if (tag === 'br') return '<br>'
  const styleAttr = node.getAttribute('style') ?? ''
  // Word writes its list markers in a span it asks everyone to ignore.
  if (/mso-list:\s*ignore/i.test(styleAttr)) return ''
  const style = (node as HTMLElement).style
  const weight = style.fontWeight
  const bold =
    tag === 'b' || tag === 'strong'
      ? !/^(normal|lighter|[1-5]\d\d)$/.test(weight)
      : /^(bold|bolder|[6-9]\d\d)$/.test(weight)
  const italic = tag === 'i' || tag === 'em' || /italic|oblique/.test(style.fontStyle)
  const deco = style.textDecorationLine || style.textDecoration
  const strike = tag === 's' || tag === 'strike' || tag === 'del' || deco.includes('line-through')
  const href = tag === 'a' ? normalizeUrl(node.getAttribute('href') ?? '') : null
  const inLink = fmt.link || !!href
  const underline = tag === 'u' || tag === 'ins' || (deco.includes('underline') && !inLink)
  const code =
    tag === 'code' || tag === 'kbd' || tag === 'samp' || tag === 'tt' ||
    /mono|courier|consolas|menlo|monaco/i.test(style.fontFamily)
  const color = inLink ? null : usableColor(style.color)
  const next: Fmt = {
    b: fmt.b || bold,
    i: fmt.i || italic,
    s: fmt.s || strike,
    u: fmt.u || underline,
    code: fmt.code || code,
    link: inLink,
  }
  let inner = [...node.childNodes].map((c) => inlineHtml(c, next, pre || tag === 'pre')).join('')
  if (!inner) return ''
  if (code && !fmt.code) inner = `<code>${inner}</code>`
  if (underline && !fmt.u) inner = `<u>${inner}</u>`
  if (strike && !fmt.s) inner = `<s>${inner}</s>`
  if (italic && !fmt.i) inner = `<i>${inner}</i>`
  if (bold && !fmt.b) inner = `<b>${inner}</b>`
  if (color) inner = `<span style="color:${color}">${inner}</span>`
  if (href) inner = `<a href="${escAttr(href)}">${inner}</a>`
  return inner
}

/** The text nodes and line breaks inside a node, in document order. */
const textAndBreaks = (node: Node): ChildNode[] =>
  [...node.childNodes].flatMap((child) =>
    child.nodeType === Node.TEXT_NODE || (child instanceof Element && child.tagName === 'BR') ? [child] : textAndBreaks(child),
  )

/** Removes a node, then each ancestor below the box that it leaves empty. */
function removeWithEmptyParents(box: Node, node: ChildNode): void {
  const parent = node.parentElement
  node.remove()
  if (parent && parent !== box && !parent.hasChildNodes()) removeWithEmptyParents(box, parent)
}

/** Trims whitespace and line breaks off one end of a box's contents, until text remains there or nothing does. */
function trimEdge(box: Element, last: boolean): void {
  const nodes = textAndBreaks(box)
  const node = last ? nodes.at(-1) : nodes[0]
  if (!node) return
  if (node instanceof Text) {
    const trimmed = last ? node.data.trimEnd() : node.data.trimStart()
    if (trimmed) {
      node.data = trimmed
      return
    }
  }
  removeWithEmptyParents(box, node)
  trimEdge(box, last)
}

/** Trim whitespace and stray line breaks off both ends of a run of inline HTML. */
function trimHtml(html: string): string {
  const box = htmlBox(html)
  trimEdge(box, false)
  trimEdge(box, true)
  return box.innerHTML
}

const blank = (html: string) => !(htmlBox(html).textContent ?? '').replaceAll(' ', ' ').trim()

const inlineOf = (el: Node, pre = false) =>
  trimHtml([...el.childNodes].map((c) => inlineHtml(c, NO_FMT, pre)).join(''))

const hasBlockChildren = (el: Element) => el.querySelector(BLOCK_SELECTOR) !== null

const listTypeOf = (tag: string): BlockType => (tag === 'ol' ? 'number' : 'bullet')

/**
 * An element's children in order, with each block element on its own and each run of other nodes
 * joined into one string of inline HTML.
 */
function runsAndBlocks(el: Node, isBlock: (child: Element) => boolean): (Element | string)[] {
  const pieces = [...el.childNodes].map((n) => (n instanceof Element && isBlock(n) ? n : inlineHtml(n, NO_FMT)))
  return groupAdjacent(pieces, (a, b) => typeof a === 'string' && typeof b === 'string').map((group) => {
    const [first] = group
    return first instanceof Element ? first : group.filter((p): p is string => typeof p === 'string').join('')
  })
}

/** Take a to-do marker off the front of a line: "[ ] ", "[x] ", ☐, ☑. */
function takeCheckbox(html: string): { html: string; done?: boolean } {
  const box = htmlBox(html)
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  const first = walker.nextNode() as Text | null
  if (!first) return { html }
  const m = /^\s*(?:\[( |x|X)\]|(☐)|([☑☒✓✔]))\s*/.exec(first.data)
  if (!m) return { html }
  first.data = first.data.slice(m[0].length)
  return { html: trimHtml(box.innerHTML), done: m[1] !== undefined ? m[1] !== ' ' : m[3] !== undefined }
}

/** The check state a list item's markup gives it: a checkbox of its own, or a checkbox role. */
function markupDone(li: Element): boolean | undefined {
  const box = li.querySelector('input[type="checkbox"]')
  if (box?.closest('li') === li) return box.hasAttribute('checked')
  return li.getAttribute('role') === 'checkbox' ? li.getAttribute('aria-checked') === 'true' : undefined
}

/** Part of a list item: a run of its own text, or a block inside it that may stand as its text. */
type ItemPart = { html: string } | { block: PastedBlock; canBeText: boolean }

/** The parts of one piece of a list item's contents. */
function itemParts(piece: Element | string): ItemPart[] {
  if (typeof piece === 'string') return blank(piece) ? [] : [{ html: trimHtml(piece) }]
  const tag = piece.tagName.toLowerCase()
  if (tag === 'ul' || tag === 'ol') return walkList(piece, listTypeOf(tag)).map((block) => ({ block, canBeText: false }))
  if (hasBlockChildren(piece)) return walk(piece).map((block) => ({ block, canBeText: !block.children }))
  const html = inlineOf(piece)
  return html ? [{ html }] : []
}

const partHtml = (part: ItemPart) => ('html' in part ? part.html : part.block.text)

/** One list item: its own text, a checkbox if it has one, and any list nested inside it. */
function listItem(li: Element, type: BlockType): PastedBlock {
  const parts = runsAndBlocks(li, (el) => BLOCK_TAGS.has(el.tagName.toLowerCase())).flatMap((piece) => itemParts(piece))
  // A block with no children becomes the item's text when no text comes before it; every other block becomes a child.
  const lead = parts.findIndex((p) => 'html' in p || p.canBeText)
  const isText = (p: ItemPart, i: number) => 'html' in p || i === lead
  const lines = parts.flatMap((p, i) => (isText(p, i) ? [partHtml(p)] : []))
  const children = parts.flatMap((p, i) => ('block' in p && !isText(p, i) ? [p.block] : []))
  const taken = takeCheckbox(lines.join('<br>'))
  const done = taken.done ?? markupDone(li)
  return {
    type: done === undefined ? type : 'todo',
    text: taken.html,
    ...(done === undefined ? {} : { done }),
    ...(children.length > 0 ? { children } : {}),
  }
}

/** One level of a list being read: the id of the item its items go under (-1 for the list itself), and the latest item at it. */
interface ListLevel {
  owner: number
  last?: number
}

const deepest = (levels: ListLevel[]): ListLevel => levels.at(-1) ?? { owner: -1 }

/** The levels open for an item at an `aria-level` depth: deeper levels closed, or one opened under the latest item. */
function levelsAt(levels: ListLevel[], depth: number): ListLevel[] {
  const kept = depth < levels.length - 1 ? levels.slice(0, depth + 1) : levels
  const { last } = deepest(kept)
  return depth > kept.length - 1 && last !== undefined ? [...kept, { owner: last }] : kept
}

/**
 * A list: items in order, nested lists under the item before them. Google Docs puts a nested list
 * beside its parent item rather than inside it, and labels every item with `aria-level`, so both
 * shapes are read.
 */
function walkList(list: Element, type: BlockType): PastedBlock[] {
  const entries = mapWithState<Element, ListLevel[], Entry>([...list.children], [{ owner: -1 }], (levels, child, id) => {
    const tag = child.tagName.toLowerCase()
    if (tag === 'li') {
      const level = Number.parseInt(child.getAttribute('aria-level') ?? '', 10)
      const open = Number.isNaN(level) ? levels : levelsAt(levels, Math.max(0, level - 1))
      const { owner } = deepest(open)
      return [[...open.slice(0, -1), { owner, last: id }], { id, parent: owner, blocks: [listItem(child, type)] }]
    }
    const { owner, last } = deepest(levels)
    if (tag === 'ul' || tag === 'ol') return [levels, { id, parent: last ?? owner, blocks: walkList(child, listTypeOf(tag)) }]
    return [levels, { id, parent: owner, blocks: walk(child) }]
  })
  return nest(entries)
}

/** Blocks from walking one piece of an element, with the list level when the piece is a Word list paragraph. */
interface WalkPiece {
  blocks: PastedBlock[]
  wordLevel?: number
}

/** A Word list paragraph: the marker says whether it is numbered, its style says how deep it sits. */
function wordListItem(p: Element): WalkPiece {
  const marker = p.querySelector('[style*="mso-list"]')?.textContent?.trim() ?? ''
  const numbered = /^(\d+|[a-z]|[ivx]+)[.)]/i.test(marker)
  const level = Number.parseInt(/level(\d)/.exec(p.getAttribute('style') ?? '')?.[1] ?? '1', 10)
  const taken = takeCheckbox(inlineOf(p))
  const listType: BlockType = numbered ? 'number' : 'bullet'
  const block: PastedBlock =
    taken.done === undefined ? { type: listType, text: taken.html } : { type: 'todo', text: taken.html, done: taken.done }
  return { blocks: [block], wordLevel: level }
}

const isWordListItem = (el: Element) =>
  el.tagName.toLowerCase() === 'p' && el.className.includes('MsoListParagraph') && !el.classList.contains('block-text')

/**
 * Word list paragraphs nested by level: each goes under the latest paragraph one level up, when no
 * shallower paragraph came between them. Other blocks stay where they are.
 */
function nestWordLists(pieces: WalkPiece[]): PastedBlock[] {
  const entries = mapWithState<WalkPiece, (number | undefined)[], Entry>(pieces, [], (latest, piece, id) => {
    const level = piece.wordLevel
    if (level === undefined) return [latest, { id, parent: -1, blocks: piece.blocks }]
    const parent = level > 1 ? latest[level - 2] : undefined
    const shallower = Array.from({ length: level - 1 }, (_, k) => latest[k])
    return [[...shallower, id], { id, parent: parent ?? -1, blocks: piece.blocks }]
  })
  return nest(entries)
}

/** A block copied out of this app: its kind is in the class list, its check state on the row. */
function ownBlock(textEl: Element): PastedBlock {
  const type = BLOCK_TYPES.find((t) => textEl.classList.contains(t)) ?? 'text'
  const text = inlineOf(textEl)
  const row = textEl.closest('li.block')
  if (type === 'todo') return { type, text, done: row?.classList.contains('done') ?? false }
  if (type !== 'image') return { type, text }
  const img = row?.querySelector('img')
  const src = img ? imageSrc(img) : null
  return src ? { type, text, src } : { type: 'text', text }
}

/** Rows padded with empty cells to the width of the widest. */
function padRows(rows: string[][]): string[][] {
  const width = Math.max(...rows.map((r) => r.length))
  return rows.map((r) => [...r, ...Array.from({ length: width - r.length }, () => '')])
}

/** A table block: its rows padded to the same width, the first one a header when it was made of <th>s. */
function tableBlock(table: Element): PastedBlock | null {
  const rowCells = [...table.querySelectorAll('tr')].flatMap((tr) => {
    if (tr.closest('table') !== table) return []
    const cells = [...tr.querySelectorAll('td, th')].filter((c) => c.closest('tr') === tr)
    return cells.length > 0 ? [cells] : []
  })
  if (rowCells.length === 0) return null
  const header = rowCells[0].every((c) => c.tagName === 'TH')
  const rows = padRows(rowCells.map((cells) => cells.map((c) => cellHtml(c))))
  return { type: 'table', text: '', rows, ...(header ? { header: true } : {}) }
}

/** What a cell holds, as one run of inline HTML (its paragraphs on separate lines). */
function cellHtml(cell: Element): string {
  if (!hasBlockChildren(cell)) return inlineOf(cell)
  return walk(cell).flatMap((p) => (blank(p.text) ? [] : [p.text])).join('<br>')
}

/** An image block for a picture the page can show, or nothing. */
function pictureBlocks(img: Element | null): PastedBlock[] {
  const src = img ? imageSrc(img) : null
  return src ? [{ type: 'image', text: '', src }] : []
}

/** A figure: its picture with the caption underneath, or just whatever text it held. */
function figureBlocks(figure: Element): PastedBlock[] {
  const img = figure.querySelector('img')
  const src = img ? imageSrc(img) : null
  if (!src) return walk(figure)
  const cap = figure.querySelector('figcaption')
  return [{ type: 'image', text: cap ? inlineOf(cap) : '', src }]
}

/** The block of a <pre>: its text as code. */
function preBlocks(pre: Element): PastedBlock[] {
  const html = inlineOf(pre, true)
  if (!html) return []
  return [{ type: 'text', text: html.startsWith('<code>') ? html : `<code>${html}</code>` }]
}

/** The blocks an element makes when it stands on its own line. */
function elementBlocks(el: Element): PastedBlock[] {
  const tag = el.tagName.toLowerCase()
  if (el.classList.contains('block-text')) return [ownBlock(el)]
  if (/^h[1-6]$/.test(tag)) {
    const html = inlineOf(el)
    return html ? [{ type: tag === 'h1' ? 'h1' : 'h2', text: html }] : []
  }
  if (tag === 'ul' || tag === 'ol') return walkList(el, listTypeOf(tag))
  if (tag === 'li') return [listItem(el, 'bullet')]
  if (tag === 'pre') return preBlocks(el)
  if (tag === 'table') {
    const table = tableBlock(el)
    return table ? [table] : []
  }
  if (tag === 'img') return pictureBlocks(el)
  if (tag === 'picture') return pictureBlocks(el.querySelector('img'))
  if (tag === 'figure') return figureBlocks(el)
  if (tag === 'hr') return [{ type: 'rule', text: '' }]
  // An inline wrapper around whole lines (Google Docs wraps its every copy in a <b>), or a block
  // element holding other blocks: look inside.
  if (!BLOCK_TAGS.has(tag) || hasBlockChildren(el)) return walk(el)
  const html = inlineOf(el)
  return html ? [{ type: 'text', text: html }] : []
}

/** True when an element starts a block of its own: a block element, this app's block text, or an inline element wrapped around whole lines. */
function startsBlock(el: Element): boolean {
  const tag = el.tagName.toLowerCase()
  if (DROP_TAGS.has(tag)) return false
  return el.classList.contains('block-text') || BLOCK_TAGS.has(tag) || hasBlockChildren(el)
}

/** Walk an element's children, cutting them into blocks. */
function walk(el: Node): PastedBlock[] {
  const pieces = runsAndBlocks(el, startsBlock).map((piece): WalkPiece => {
    if (typeof piece === 'string') return { blocks: blank(piece) ? [] : [{ type: 'text', text: trimHtml(piece) }] }
    return isWordListItem(piece) ? wordListItem(piece) : { blocks: elementBlocks(piece) }
  })
  return nestWordLists(pieces)
}

/** One block copied out of this app, with the blocks nested under it. */
function ownRow(li: Element): PastedBlock {
  if (li.classList.contains('type-rule')) return { type: 'rule', text: '' }
  if (li.classList.contains('type-calendar')) return { type: 'calendar', text: '' }
  const table = li.querySelector(':scope > .block-row table')
  if (table && li.classList.contains('type-table')) return tableBlock(table) ?? { type: 'text', text: '' }
  const textEl = li.querySelector(':scope > .block-row .block-text')
  const block: PastedBlock = textEl ? ownBlock(textEl) : { type: 'text', text: '' }
  const nested = li.querySelector(':scope > .nest-children > .todos, :scope > .toggle-children > .todos')
  const children = nested ? [...nested.children].flatMap((c) => (c.matches('li.block') ? [ownRow(c)] : [])) : []
  return children.length > 0 ? { ...block, children } : block
}

/** Blocks copied out of this app keep their kinds and nesting. Null when the HTML holds none. */
function ownBlocks(root: Element): PastedBlock[] | null {
  const rows = [...root.querySelectorAll('li.block')].filter((li) => !li.parentElement?.closest('li.block'))
  return rows.length > 0 ? rows.map((li) => ownRow(li)) : null
}

/** What goes inside a copied block's row: a rule, the calendar, a table, or the text after any picture. */
function rowHtml(b: Block): string {
  if (b.type === 'rule') return '<hr>'
  if (b.type === 'calendar') return '<div class="cal">Calendar</div>'
  if (b.type === 'table') {
    const cell = (c: string, r: number) => (b.header && r === 0 ? `<th>${c}</th>` : `<td>${c}</td>`)
    return `<table>${(b.rows ?? []).map((row, r) => `<tr>${row.map((c) => cell(c, r)).join('')}</tr>`).join('')}</table>`
  }
  return `${b.type === 'image' && b.src ? `<img src="${escAttr(b.src)}">` : ''}<div class="block-text ${b.type}">${b.text}</div>`
}

/** A block as an item of this app's own list markup, its children nested inside. */
function blockHtml(b: Block): string {
  const kids = b.children?.length ? `<div class="nest-children"><ul class="todos">${b.children.map(blockHtml).join('')}</ul></div>` : ''
  return `<li class="block type-${b.type}${b.done ? ' done' : ''}"><div class="block-row">${rowHtml(b)}</div>${kids}</li>`
}

/** The text of inline HTML, with its line breaks as newlines. */
const plainText = (html: string) => htmlBox(html.replaceAll(/<br\s*\/?>/gi, '\n')).textContent ?? ''

const PLAIN_PREFIX: Partial<Record<BlockType, string>> = { bullet: '- ', number: '1. ', h1: '# ', h2: '## ' }

/** A block as one line of plain text, with the Markdown-ish prefix of its kind. */
function plainLine(b: Block, pad: string): string {
  if (b.type === 'todo') return `[${b.done ? 'x' : ' '}] ${plainText(b.text)}`
  if (b.type === 'table') return (b.rows ?? []).map((row) => row.map((c) => plainText(c)).join('\t')).join('\n' + pad)
  if (b.type === 'image') return plainText(b.text) || '[image]'
  if (b.type === 'rule') return '---'
  if (b.type === 'calendar') return '[calendar]'
  return (PLAIN_PREFIX[b.type] ?? '') + plainText(b.text)
}

/** A block and its children as lines of plain text, each level indented two spaces. */
function plainLines(b: Block, depth: number): string[] {
  const pad = '  '.repeat(depth)
  return [pad + plainLine(b, pad), ...(b.children ?? []).flatMap((c) => plainLines(c, depth + 1))]
}

/**
 * Blocks as clipboard content: HTML in this app's own markup (so a paste back in keeps kinds and
 * nesting, and other apps get real lists and tables), and plain text with Markdown-ish prefixes.
 */
export function serializeBlocks(blocks: Block[]): { html: string; text: string } {
  return {
    html: `<ul class="todos">${blocks.map((b) => blockHtml(b)).join('')}</ul>`,
    text: blocks.flatMap((b) => plainLines(b, 0)).join('\n'),
  }
}

/** Blocks from the clipboard's HTML flavour. */
export function parseHtml(html: string): PastedBlock[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return ownBlocks(doc.body) ?? walk(doc.body)
}

/** Links in plain text become links. */
const linkify = (escaped: string) =>
  escaped.replaceAll(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1">$1</a>')

const MD_BLOCK = /^\s{0,3}(#{1,6}\s|[-*+]\s+\S|\d+[.)]\s+\S|[-*+]?\s*\[[ xX]\]\s|>\s?\S|```|~~~|\|.*\||(-{3,}|\*{3,}|_{3,})\s*$)/
const MD_INLINE = /\*\*[^*\n]+\*\*|(^|[^\w*])\*[^*\s][^*\n]*\*(?![\w*])|(^|[^\w])_[^_\s][^_\n]*_(?![\w])|~~[^~\n]+~~|`[^`\n]+`|!?\[[^\]\n]+\]\([^)\n]+\)/

/** True when text reads as Markdown: some structure or inline marks, not just lines of prose. */
export function looksLikeMarkdown(text: string): boolean {
  const lines = text.split(/\r?\n/)
  const structure = lines.filter((l) => MD_BLOCK.test(l)).length
  if (structure >= 2) return true
  const inline = lines.some((l) => MD_INLINE.test(l))
  return inline || (structure >= 1 && /^\s{0,3}(#{1,6}\s|```|~~~|\|)/m.test(text))
}

/** Matches the placeholder for a piece of finished HTML set aside while the marks around it are read. */
// eslint-disable-next-line no-control-regex -- the placeholder is wrapped in a control character so that no pasted text matches it
const HELD = /\u0001(\d+)\u0001/g

/**
 * Inline Markdown on already-escaped text: code spans, links and images, bold, italic, strike.
 * Code and links are set aside first so nothing inside them is read as a mark.
 */
function inlineMarkdown(escaped: string): string {
  const held = new Map<number, string>()
  const hold = (html: string) => {
    const key = held.size
    held.set(key, html)
    return `\u0001${key}\u0001`
  }
  const setAside = escaped
    // Backslash-escaped marks stand for themselves.
    .replaceAll(/\\([\\`*_{}[\]()#+\-.!~|>])/g, (_, ch: string) => hold(ch))
    .replaceAll(/`([^`\n]+)`/g, (_, code: string) => hold(`<code>${code}</code>`))
    .replaceAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, alt: string, href: string) => {
      const url = normalizeUrl(href)
      return url ? hold(`<a href="${escAttr(url)}">${alt || url}</a>`) : alt
    })
    .replaceAll(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, label: string, href: string) => {
      const url = normalizeUrl(href)
      return url ? hold(`<a href="${escAttr(url)}">${label}</a>`) : label
    })
    .replaceAll(/&lt;(https?:\/\/[^\s&]+)&gt;/g, (_, href: string) => hold(`<a href="${escAttr(href)}">${href}</a>`))
  const marked = linkify(setAside)
    .replaceAll(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, '<b><i>$1</i></b>')
    .replaceAll(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<b>$1</b>')
    .replaceAll(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?![\w])/g, '$1<b>$2</b>')
    .replaceAll(/\*(?=\S)([^*]*?\S)\*/g, '<i>$1</i>')
    .replaceAll(/(^|[^\w])_(?=\S)([^_]*?\S)_(?![\w])/g, '$1<i>$2</i>')
    .replaceAll(/~~(?=\S)([\s\S]*?\S)~~/g, '<s>$1</s>')
  return marked.replaceAll(HELD, (_, i: string) => held.get(Number(i)) ?? '')
}

const TABLE_RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/
const TABLE_ROW = /^\s*\|.*\|\s*$/

/**
 * Cells of a Markdown table row, outer pipes dropped, escaped pipes kept. The row is split on every
 * pipe and joined again where a backslash came before one, rather than split on a lookbehind: iOS
 * Safari before 16.4 can't parse that, and a syntax error anywhere in the bundle is a blank screen.
 */
const cells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .reduce<string[]>((out, piece) => {
      const before = out.at(-1)
      return before?.endsWith('\\') ? [...out.slice(0, -1), `${before}|${piece}`] : [...out, piece]
    }, [])
    .map((c) => c.trim())

/** How plain text is read: as Markdown or as plain lines, whether paragraphs wrap across lines, and how a run of text becomes inline HTML. */
interface TextReading {
  md: boolean
  wraps: boolean
  inline: (raw: string) => string
}

/** Where a line sits: inside a fenced code block, inside a table, or in ordinary text. */
type LineState = { in: 'text' } | { in: 'fence'; fence: string } | { in: 'table'; afterFirstRow: boolean }

/** What a line does. A code line, a closing fence, a table's rule line and its later rows each continue the block above them. */
type LineRole = 'blank' | 'line' | 'fence' | 'code' | 'close' | 'table' | 'rule' | 'row'

const CONTINUES = new Set<LineRole>(['code', 'close', 'rule', 'row'])

/** A line's role in ordinary text: blank, the start of a fenced code block or a table, or a line of its own. */
function textRole(raw: string, md: boolean): [LineState, LineRole] {
  const line = raw.trim()
  if (!line) return [{ in: 'text' }, 'blank']
  if (md && /^(```|~~~)/.test(line)) return [{ in: 'fence', fence: line.slice(0, 3) }, 'fence']
  if (md && TABLE_ROW.test(line)) return [{ in: 'table', afterFirstRow: true }, 'table']
  return [{ in: 'text' }, 'line']
}

/** A line's role, given where the line before it left off. */
function lineRole(state: LineState, raw: string, md: boolean): [LineState, LineRole] {
  if (state.in === 'fence') return raw.trim().startsWith(state.fence) ? [{ in: 'text' }, 'close'] : [state, 'code']
  if (state.in === 'table') {
    if (state.afterFirstRow && TABLE_RULE.test(raw) && raw.includes('-')) return [{ in: 'table', afterFirstRow: false }, 'rule']
    if (raw.includes('|') && raw.trim()) return [{ in: 'table', afterFirstRow: false }, 'row']
  }
  return textRole(raw, md)
}

interface TextLine {
  raw: string
  role: LineRole
}

/**
 * One block's lines read before nesting: a blank line, an empty fenced code block, a line of prose
 * that may join a paragraph, or a block at an indent.
 */
type TextToken =
  | { kind: 'blank' }
  | { kind: 'empty' }
  | { kind: 'prose'; body: string; indent: number }
  | { kind: 'block'; block: PastedBlock; indent: number; list: boolean }

/** A to-do, bullet, numbered item or heading read from its prefix. */
interface Prefix {
  type: BlockType
  body: string
  done?: boolean
}

const PREFIXES: { pattern: RegExp; read: (m: RegExpExecArray) => Prefix }[] = [
  { pattern: /^(?:[-*+•▪◦‣–—]\s+)?\[( |x|X)\]\s+(.*)$/, read: (m) => ({ type: 'todo', done: m[1] !== ' ', body: m[2] }) },
  { pattern: /^(?:[-*+•▪◦‣–—]\s+)?([☐☑☒✓✔])\s+(.*)$/, read: (m) => ({ type: 'todo', done: m[1] !== '☐', body: m[2] }) },
  { pattern: /^[-*+•▪◦‣]\s+(.*)$/, read: (m) => ({ type: 'bullet', body: m[1] }) },
  { pattern: /^\d+[.)]\s+(.*)$/, read: (m) => ({ type: 'number', body: m[1] }) },
  { pattern: /^#\s+(.*?)\s*#*$/, read: (m) => ({ type: 'h1', body: m[1] }) },
  { pattern: /^#{2,6}\s+(.*?)\s*#*$/, read: (m) => ({ type: 'h2', body: m[1] }) },
]

/** The first prefix a line starts with, or null. */
const readPrefix = (line: string): Prefix | null =>
  PREFIXES.reduce<Prefix | null>((found, { pattern, read }) => {
    if (found) return found
    const m = pattern.exec(line)
    return m ? read(m) : null
  }, null)

/** A Markdown image on a line of its own, or its alt text when the address can't be shown. */
function imageLine(alt: string, href: string, inline: (raw: string) => string): PastedBlock {
  const src = /^data:image\//i.test(href) ? href : normalizeUrl(href)
  if (src && /^(https?:|data:)/i.test(src)) return { type: 'image', text: inline(alt), src }
  return { type: 'text', text: inline(alt) }
}

/** The token for one line of text that is not part of a fenced code block or a table. */
function lineToken(line: string, indent: number, { md, inline }: TextReading): TextToken {
  // A line of dashes is a divider anywhere; stars and underscores only where the text reads as Markdown.
  if (/^-{3,}$/.test(line) || (md && /^(\*{3,}|_{3,})$/.test(line))) {
    return { kind: 'block', block: { type: 'rule', text: '' }, indent, list: false }
  }
  const image = md ? /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/.exec(line) : null
  if (image) return { kind: 'block', block: imageLine(image[1], image[2], inline), indent, list: false }
  const prefix = readPrefix(line)
  if (prefix) {
    const { type, body, done } = prefix
    const block: PastedBlock = { type, text: inline(body), ...(done === undefined ? {} : { done }) }
    return { kind: 'block', block, indent, list: type === 'todo' || type === 'bullet' || type === 'number' }
  }
  const quote = /^>\s?(.*)$/.exec(line)
  return { kind: 'prose', body: quote ? quote[1].replace(/^(>\s?)+/, '') : line, indent }
}

const indentOf = (raw: string) => (/^[ \t]*/.exec(raw)?.[0] ?? '').replaceAll('\t', '  ').length

/** The token for a group of lines: one line, or a whole fenced code block or table. */
function textToken(group: TextLine[], reading: TextReading): TextToken {
  const [first] = group
  const indent = indentOf(first.raw)
  if (first.role === 'blank') return { kind: 'blank' }
  if (first.role === 'fence') {
    const code = group.flatMap((l) => (l.role === 'code' ? [esc(l.raw)] : []))
    if (code.length === 0) return { kind: 'empty' }
    return { kind: 'block', block: { type: 'text', text: `<code>${code.join('<br>')}</code>` }, indent, list: false }
  }
  if (first.role === 'table') {
    const rows = padRows(group.flatMap((l) => (l.role === 'rule' ? [] : [cells(l.raw)])))
    const block: PastedBlock = { type: 'table', text: '', rows: rows.map((r) => r.map((c) => reading.inline(c))) }
    const header = group.some((l) => l.role === 'rule')
    return { kind: 'block', block: header ? { ...block, header: true } : block, indent, list: false }
  }
  return lineToken(first.raw.trim(), indent, reading)
}

/** A list item later lines can nest under, by its indent. */
interface OpenItem {
  indent: number
  id: number
}

/** Where a token goes: into the paragraph being gathered, into the tree as an entry, or nowhere. */
type Placement = { kind: 'para'; id: number; body: string } | { kind: 'entry'; entry: Entry } | { kind: 'none' }

/**
 * Places one token. A blank line closes every open list item. A block goes under the nearest open
 * item indented less than it, and a list item stays open for the lines after it. Prose outside any
 * list joins a paragraph when paragraphs wrap.
 */
function placeToken(open: OpenItem[], token: TextToken, id: number, { wraps, inline }: TextReading): [OpenItem[], Placement] {
  if (token.kind === 'blank') return [[], { kind: 'none' }]
  if (token.kind === 'empty') return [open, { kind: 'none' }]
  if (token.kind === 'prose' && wraps && open.length === 0) return [open, { kind: 'para', id, body: token.body }]
  const { block, indent, list } =
    token.kind === 'prose' ? { block: { type: 'text' as const, text: inline(token.body) }, indent: token.indent, list: false } : token
  const kept = open.filter((o) => o.indent < indent)
  const parent = kept.at(-1)?.id ?? -1
  return [list ? [...kept, { indent, id }] : kept, { kind: 'entry', entry: { id, parent, blocks: [block] } }]
}

/** The entry for a group of placements: a paragraph from wrapped lines of prose, a block, or nothing. */
function placementEntries(group: Placement[], { inline }: TextReading): Entry[] {
  const [first] = group
  if (first.kind === 'none') return []
  if (first.kind === 'entry') return [first.entry]
  const body = group.flatMap((p) => (p.kind === 'para' ? [p.body] : [])).join(' ')
  return [{ id: first.id, parent: -1, blocks: [{ type: 'text', text: inline(body) }] }]
}

/**
 * Blocks from plain text. Markdown is read in full when the text reads as Markdown (headings,
 * lists, task lists, quotes, fenced code, tables, images, links and inline marks; paragraphs
 * separated by blank lines are joined across their wrapped lines). Text that is just lines gets
 * one block per line, with the same list and heading prefixes understood and links made live.
 */
export function parseText(text: string): PastedBlock[] {
  const md = looksLikeMarkdown(text)
  const reading: TextReading = {
    md,
    wraps: md && /\n[ \t]*\n/.test(text),
    inline: (raw) => (md ? inlineMarkdown(esc(raw)) : linkify(esc(raw))),
  }
  const lines = text.replaceAll(/\r\n?/g, '\n').split('\n')
  const roles = mapWithState<string, LineState, TextLine>(lines, { in: 'text' }, (state, raw) => {
    const [next, role] = lineRole(state, raw, md)
    return [next, { raw, role }]
  })
  const tokens = groupAdjacent(roles, (_, line) => CONTINUES.has(line.role)).map((group) => textToken(group, reading))
  const placements = mapWithState<TextToken, OpenItem[], Placement>(tokens, [], (open, token, id) =>
    placeToken(open, token, id, reading),
  )
  const paragraphs = groupAdjacent(placements, (a, b) => a.kind === 'para' && b.kind === 'para')
  return nest(paragraphs.flatMap((group) => placementEntries(group, reading)))
}

/** True when HTML brought nothing the plain text lacks: lines of text, coloured at most. */
function plainish(blocks: PastedBlock[]): boolean {
  return blocks.every((b) => b.type === 'text' && !b.children && !/<(b|i|u|s|a|code)\b/i.test(b.text))
}

/**
 * A paste kept together as one block's inline HTML, line breaks and all: a post is one piece of
 * writing, not a list. Formatting (bold, links) is kept when the clipboard has it; plain text keeps
 * its own lines, blank lines included, with runs of blank lines settled to one. Null when the paste
 * holds something a single block cannot (a picture, a table, nested lines).
 */
export function asOneBlock(data: DataTransfer): string | null {
  const html = data.getData('text/html')
  const text = data.getData('text/plain')
  const tidy = (s: string) =>
    s
      .replaceAll(/(?:<br>\s*){3,}/g, '<br><br>')
      .replaceAll(/^(?:<br>)+|(?:<br>)+$/g, '')
      .trim()
  if (html) {
    const blocks = parseHtml(html)
    if (blocks.some((b) => b.type === 'image' || b.type === 'table' || b.type === 'calendar' || b.children?.length)) return null
    if (blocks.length > 0 && !plainish(blocks)) return tidy(blocks.map((b) => b.text).join('<br><br>'))
  }
  if (!text) return null
  return tidy(
    text
      .replaceAll(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => linkify(esc(line.trim())))
      .join('<br>'),
  )
}

/** Blocks from a paste: the HTML flavour when there is one worth reading, plain text otherwise. */
export function parseClipboard(data: DataTransfer): PastedBlock[] {
  const html = data.getData('text/html')
  const text = data.getData('text/plain')
  if (html) {
    const blocks = parseHtml(html)
    // A code editor copies Markdown as coloured lines of source; the text itself reads better.
    if (blocks.length > 0 && !(text && plainish(blocks) && looksLikeMarkdown(text))) return blocks
  }
  return text ? parseText(text) : []
}

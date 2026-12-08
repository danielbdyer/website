// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AppData, Block, Week } from './types'

// The planner's server, as storage.ts names it; `origin` undefined is a build with none.
const server = vi.hoisted((): { origin: string | undefined } => ({ origin: 'https://planner.example' }))
vi.mock('./storage', () => ({
  onServer: (path: string) => (server.origin === undefined ? undefined : new URL(path, server.origin).href),
}))

import { carryImages, migrateCovers, uploadCover } from './covers'

const EMBEDDED = 'data:image/png;base64,AAAA'
const HOSTED = 'https://cdn.example/cover.webp'

const week = (mon: Block[] = []): Week => ({ id: 'w', start: '2026-11-09', days: { mon, tue: [], wed: [], thu: [], fri: [], weekend: [], notes: [] } })
const doc = (over: Partial<AppData> = {}): AppData =>
  ({ week: week(), archive: [], lists: [], settings: {}, updatedAt: 1, ...over }) as AppData
const photo = (id: string, src: string): Block => ({ id, type: 'image', text: '', src })
const todo = (id: string, text: string): Block => ({ id, type: 'todo', text, done: false })

describe('carryImages', () => {
  it('brings finished pictures onto a document edited meanwhile, keeping the edits', () => {
    const before = doc({ settings: { cover: EMBEDDED } as AppData['settings'], week: week([photo('p', EMBEDDED)]) })
    const after = doc({ settings: { cover: HOSTED } as AppData['settings'], week: week([photo('p', HOSTED)]), updatedAt: 2 })
    // While the upload ran: a to-do was typed in.
    const edited = doc({ settings: { cover: EMBEDDED } as AppData['settings'], week: week([photo('p', EMBEDDED), todo('t', 'typed meanwhile')]), updatedAt: 3 })
    const out = carryImages(before, after, edited)
    expect(out.settings.cover).toBe(HOSTED)
    expect(out.week.days.mon).toEqual([photo('p', HOSTED), todo('t', 'typed meanwhile')])
    expect(out.updatedAt).toBeGreaterThan(3)
  })

  it('leaves a picture that was replaced or removed meanwhile alone', () => {
    const before = doc({ week: week([photo('p', EMBEDDED)]) })
    const after = doc({ week: week([photo('p', HOSTED)]) })
    const replaced = doc({ week: week([photo('p', 'data:image/png;base64,BBBB')]) })
    expect(carryImages(before, after, replaced)).toBe(replaced)
    const removed = doc({ week: week([]) })
    expect(carryImages(before, after, removed)).toBe(removed)
  })
})

/** An image that has always just loaded, for the preload; node has none. */
class LoadedImage extends EventTarget {
  set src(_url: string) {
    queueMicrotask(() => this.dispatchEvent(new Event('load')))
  }
}

const KEY = createHash('sha256').update(Buffer.from('AAAA', 'base64')).digest('hex')
const KEPT = `https://planner.example/images/${KEY}`

describe('uploadCover', () => {
  const put = vi.fn((_url: string, _init: RequestInit) => Promise.resolve(new Response(null, { status: 201 })))

  beforeEach(() => {
    server.origin = 'https://planner.example'
    put.mockClear()
    vi.stubGlobal('fetch', put)
    vi.stubGlobal('Image', LoadedImage)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('puts the picture under the sha-256 of its bytes, with its type, and resolves to where it is kept', async () => {
    await expect(uploadCover(EMBEDDED)).resolves.toBe(KEPT)
    expect(put).toHaveBeenCalledTimes(1)
    const [url, init] = put.mock.calls[0] ?? []
    expect(url).toBe(KEPT)
    expect(init).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'image/png' } })
    const body = init.body as Blob
    expect(body.type).toBe('image/png')
    expect([...new Uint8Array(await body.arrayBuffer())]).toEqual([0, 0, 0])
  })

  it('resolves to null without sending anything when the build has no server', async () => {
    server.origin = undefined
    await expect(uploadCover(EMBEDDED)).resolves.toBeNull()
    expect(put).not.toHaveBeenCalled()
  })

  it('throws when the server will not keep it', async () => {
    put.mockResolvedValueOnce(new Response('no', { status: 401 }))
    await expect(uploadCover(EMBEDDED)).rejects.toThrow('Cover upload failed: 401')
  })

  it('hosts every embedded cover and photo, children included, sending each picture once', async () => {
    const toggle: Block = { id: 'g', type: 'toggle', text: '', children: [photo('p', EMBEDDED)] }
    const data = doc({
      settings: { cover: EMBEDDED } as AppData['settings'],
      week: week([toggle, todo('t', 'stays')]),
      lists: [{ id: 'l', name: 'Page', items: [photo('q', HOSTED)], cover: EMBEDDED }],
    })
    const out = await migrateCovers(data)
    expect(put).toHaveBeenCalledTimes(1)
    expect(out?.settings.cover).toBe(KEPT)
    expect(out?.lists[0]?.cover).toBe(KEPT)
    expect(out?.lists[0]?.items).toEqual([photo('q', HOSTED)])
    expect(out?.week.days.mon).toEqual([{ ...toggle, children: [photo('p', KEPT)] }, todo('t', 'stays')])
    expect(out?.updatedAt).toBeGreaterThan(1)
  })

  it('leaves a document with nothing embedded, or no server to send to, alone', async () => {
    await expect(migrateCovers(doc({ week: week([photo('q', HOSTED)]) }))).resolves.toBeNull()
    server.origin = undefined
    await expect(migrateCovers(doc({ week: week([photo('p', EMBEDDED)]) }))).resolves.toBeNull()
    expect(put).not.toHaveBeenCalled()
  })
})

// Modified from badumching (Sarah Drasner, Apache-2.0); see NOTICE.
import { useEffect } from 'react'
import { useStore } from './store'
import type { Settings } from './types'
import { Sidebar } from './components/Sidebar'
import { WeekView } from './components/WeekView'
import { ListView } from './components/ListView'
import { ArchiveView } from './components/ArchiveView'
import { WeekCelebration } from './components/WeekCelebration'
import { ReviewView } from './components/ReviewView'
import { DiscussionPanel } from './components/discussion/DiscussionPanel'
import { CommandPalette } from './components/CommandPalette'
import { FormatToolbar } from './components/FormatToolbar'
import { SelectionBar } from './components/SelectionBar'
import { Marquee } from './components/Marquee'
import { WebMcpTools } from './components/WebMcpTools'
import { OutdatedNotice } from './components/OutdatedNotice'
import { Toast } from './components/Toast'
import { GuideView } from './components/GuideView'
import { Assistant } from './components/Assistant'
import { pendingReview } from './week'
import { ACCENTS, isHexColor } from './components/sidebar/accents'
import { favicon } from './app/favicon'
import { DEFAULT_LOOK } from './components/sidebar/looks'
import { watchThemeChanges } from './house'
import { useShortcuts } from './app/shortcuts'
import { useHostImages, useMeetingImport, useReviewPrompt, useRollover, useSlimImages } from './app/effects'

/** The settings worn on the page itself: accent, theme, look, meeting times, and the tab icon. */
function useAppearance(settings: Settings) {
  useEffect(() => {
    const root = document.documentElement
    // `accent` is a preset id, or a custom #rrggbb picked from the color input.
    const preset = ACCENTS.find((a) => a.id === settings.accent)
    const color = preset?.color ?? (isHexColor(settings.accent) ? settings.accent : '#5b5bd6')
    root.dataset.accent = preset ? preset.id : 'custom'
    if (preset) root.style.removeProperty('--accent')
    else root.style.setProperty('--accent', color)
    // eslint-disable-next-line unicorn/prefer-dom-node-dataset -- its fix is `delete root.dataset.theme`, and the house forbids `delete`; removing the attribute is the same change
    if (settings.theme === 'system') root.removeAttribute('data-theme')
    else root.dataset.theme = settings.theme
    root.dataset.look = settings.look ?? DEFAULT_LOOK
    root.dataset.meetingTimes = settings.hideMeetingTimes ? 'hidden' : 'shown'
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', favicon())
    // Installed as an app, the window chrome takes the page's own paper color, whichever theme is on.
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
    if (!bg) return
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', bg)
  }, [settings])
}

/** The open page, whichever kind it is. */
function Content() {
  const view = useStore((s) => s.view)
  return (
    <main className="content">
      {view.name === 'week' && <WeekView />}
      {view.name === 'list' && <ListView key={view.listId} listId={view.listId} />}
      {view.name === 'archive' && <ArchiveView key={view.weekId} weekId={view.weekId} />}
      {view.name === 'guide' && <GuideView />}
    </main>
  )
}

export default function App() {
  const assistantOpen = useStore((s) => s.assistantOpen)
  const settings = useStore((s) => s.data.settings)
  const pendingId = useStore((s) => pendingReview(s.data)?.id ?? null)

  useShortcuts()
  useRollover()
  useReviewPrompt(pendingId)
  useSlimImages()
  useHostImages()
  useMeetingImport()
  useAppearance(settings)
  // After the first appearance is set, so opening the planner never fades in: only a change does.
  useEffect(() => watchThemeChanges(), [])

  const appClass = assistantOpen ? 'app assistant-open' : 'app'
  return (
    <div className={appClass}>
      <Sidebar />
      <Content />
      <FormatToolbar />
      <SelectionBar />
      <Marquee />
      <ReviewView />
      <DiscussionPanel />
      <OutdatedNotice />
      <Toast />
      <WeekCelebration />
      <CommandPalette />
      <WebMcpTools />
      <Assistant />
    </div>
  )
}

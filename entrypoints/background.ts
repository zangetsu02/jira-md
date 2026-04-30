import { jiraToMarkdown, markdownToJira } from '@/utils/converter'
import type { Direction } from '@/utils/types'

interface MenuEntry {
  id: string
  title: string
  direction: Direction
  outputLabel: string
}

const MENU_ENTRIES: MenuEntry[] = [
  { id: 'jira-md-convert-j2m', title: 'Convert to Markdown', direction: 'j2m', outputLabel: 'Markdown' },
  { id: 'jira-md-convert-m2j', title: 'Convert to Jira', direction: 'm2j', outputLabel: 'Jira markup' },
]

const CONVERTERS: Record<Direction, (input: string) => string> = {
  j2m: jiraToMarkdown,
  m2j: markdownToJira,
}

export default defineBackground(() => {
  // The injected functions below copy the result to the clipboard *while*
  // the user gesture is still active (passing it through tabs.sendMessage
  // would lose the gesture and the clipboard write would be silently denied).
  browser.runtime.onInstalled.addListener(() => {
    browser.contextMenus.removeAll(() => {
      for (const entry of MENU_ENTRIES) {
        browser.contextMenus.create({ id: entry.id, title: entry.title, contexts: ['selection'] })
      }
    })
  })

  browser.contextMenus.onClicked.addListener(async (info, tab) => {
    const entry = MENU_ENTRIES.find(e => e.id === info.menuItemId)
    if (!entry || !tab?.id) return
    const target = buildTarget(tab.id, info.frameId)

    // info.selectionText collapses newlines into spaces (Chromium #116429).
    // Read the live selection from the page so multi-line snippets stay multi-line.
    const text = await readPageSelection(target, info.selectionText ?? '')
    if (!text) return

    const converted = CONVERTERS[entry.direction](text)
    await runInPage(target, copyAndToast, [converted, entry.outputLabel])
  })
})

interface InjectionTarget { tabId: number; frameIds?: number[] }

function buildTarget(tabId: number, frameId: number | undefined): InjectionTarget {
  return frameId !== undefined ? { tabId, frameIds: [frameId] } : { tabId }
}

async function readPageSelection(target: InjectionTarget, fallback: string): Promise<string> {
  try {
    const results = await runInPage(target, readSelection, [fallback])
    return (results?.[0]?.result as string | undefined) ?? ''
  } catch (err) {
    console.error('[jira-md] read selection failed', err)
    return ''
  }
}

async function runInPage<TArgs extends unknown[]>(
  target: InjectionTarget,
  func: (...args: TArgs) => unknown,
  args: TArgs,
) {
  try {
    return await browser.scripting.executeScript({ target, func, args })
  } catch (err) {
    console.error('[jira-md] executeScript failed', err)
    return undefined
  }
}

// ---- Functions below are serialized into the page; they must stay
// ---- self-contained (no closures over module-level state).

function readSelection(fallback: string): string {
  const active = document.activeElement
  if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
    const start = active.selectionStart ?? 0
    const end = active.selectionEnd ?? 0
    if (end > start) return active.value.slice(start, end)
  }
  const selected = window.getSelection()?.toString() ?? ''
  return selected || fallback
}

function copyAndToast(text: string, label: string) {
  const writeViaApi = async () => {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }

  const writeViaExec = () => {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;'
    document.body.appendChild(ta)
    const previous = document.activeElement as HTMLElement | null
    ta.focus()
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    previous?.focus?.()
    return ok
  }

  const showToast = (message: string) => {
    const el = document.createElement('div')
    el.textContent = message
    el.style.cssText = [
      'position:fixed',
      'bottom:16px',
      'right:16px',
      'z-index:2147483647',
      'background:rgba(23,43,77,0.95)',
      'color:#fff',
      'padding:8px 12px',
      'border-radius:6px',
      'font:12px system-ui,-apple-system,sans-serif',
      'box-shadow:0 2px 8px rgba(0,0,0,0.2)',
      'pointer-events:none',
      'transition:opacity 200ms',
    ].join(';')
    document.documentElement.appendChild(el)
    setTimeout(() => {
      el.style.opacity = '0' 
    }, 1600)
    setTimeout(() => el.remove(), 2000)
  }

  writeViaApi().then(ok => {
    const finalOk = ok || writeViaExec()
    showToast(finalOk ? `Copied as ${label}` : 'Copy failed')
  })
}

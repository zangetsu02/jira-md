import type { Direction } from './types'

const DIRECTION_KEY = 'jira-md:direction'

export async function loadStoredDirection(): Promise<Direction | null> {
  try {
    const stored = await browser.storage.local.get(DIRECTION_KEY)
    const value = stored[DIRECTION_KEY]
    return value === 'j2m' || value === 'm2j' ? value : null
  } catch {
    return null
  }
}

export async function saveDirection(direction: Direction): Promise<void> {
  try {
    await browser.storage.local.set({ [DIRECTION_KEY]: direction })
  } catch {
    // Storage may be unavailable in some contexts; ignore.
  }
}

/**
 * Closed cards the helper dismissed, kept in sessionStorage so a page reload does not bring them back. Only incident
 * ids are stored (no name, place or health data); the list is short and goes with the browser tab.
 */

import type { DismissedStore } from '../watchStore'

export const DISMISSED_KEY = 'insidesync-safety-dismissed-closed'
/** Far more than can close within the backend's 30-minute window. */
const MAX_IDS = 100

export const sessionDismissedStore: DismissedStore = {
  load() {
    try {
      const raw: unknown = JSON.parse(sessionStorage.getItem(DISMISSED_KEY) ?? '[]')
      return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
    } catch {
      // Blocked storage or a damaged value: start with nothing dismissed (a closed card may show again; nothing is lost).
      return []
    }
  },
  save(ids) {
    try {
      sessionStorage.setItem(DISMISSED_KEY, JSON.stringify(ids.slice(-MAX_IDS)))
    } catch {
      // Blocked or full storage: the card stays hidden until a reload only (the in-memory list still has it).
      return
    }
  },
}

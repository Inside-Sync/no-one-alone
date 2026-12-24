import { useState } from 'react'

export const HOSPITAL_SCREENS = ['cases', 'map'] as const
/** The two screens of the hospital view: its cases, and the map of connected accounts. */
export type HospitalScreen = (typeof HOSPITAL_SCREENS)[number]

const SCREEN_PARAM = 'screen'

const screenFromUrl = (): HospitalScreen =>
  (new URLSearchParams(window.location.search).get(SCREEN_PARAM) === 'map' ? 'map' : 'cases')

/** The screen, kept in the URL (`?view=hospital&screen=map`) so a wall display can open the map directly. */
export function useHospitalScreen(): [HospitalScreen, (screen: HospitalScreen) => void] {
  const [screen, setScreen] = useState(screenFromUrl)
  const select = (next: HospitalScreen) => {
    const { pathname, search, hash } = window.location
    const params = new URLSearchParams(search)
    if (next === 'map') params.set(SCREEN_PARAM, next)
    else params.delete(SCREEN_PARAM)
    const query = params.toString()
    window.history.replaceState(window.history.state, '', `${pathname}${query ? `?${query}` : ''}${hash}`)
    setScreen(next)
  }
  return [screen, select]
}

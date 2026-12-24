'use client'

import { useEffect, useState } from 'react'
import { Scene } from '@/components/shell/Scene'
import { Avatar } from '@/components/ui/Avatar'
import { Icon } from '@/components/ui/Icon'
import { SafetyPage } from './SafetyPage'
import { SAFETY_LANG, VI } from './text'

/** The site's light/dark choice (state/AppState), shared so the page opens in the same theme. */
const THEME_KEY = 'noa-theme'

function savedDark(): boolean {
  try {
    return localStorage.getItem(THEME_KEY) === 'dark'
  } catch {
    return false // Storage is blocked: the light theme.
  }
}

/** The dark theme on `<body>`, as the demo does it; the choice is kept for the next visit. */
function useDarkTheme(): [boolean, () => void] {
  const [dark, setDark] = useState(savedDark)
  useEffect(() => {
    document.body.classList.toggle('night', dark)
    return () => document.body.classList.remove('night')
  }, [dark])
  const toggle = () => {
    const next = !dark
    setDark(next)
    try {
      localStorage.setItem(THEME_KEY, next ? 'dark' : 'light')
    } catch {
      // Storage is blocked: the choice lasts until the page closes.
    }
  }
  return [dark, toggle]
}

/** The browser tab title, the document language and the backdrop of this page, put back when it closes. */
function useDocument() {
  useEffect(() => {
    const html = document.documentElement
    const before = { title: document.title, lang: html.lang, dir: html.dir }
    document.title = VI.shell.title
    html.lang = SAFETY_LANG
    html.dir = 'ltr'
    document.body.dataset.view = 'individual'
    return () => {
      document.title = before.title
      html.lang = before.lang
      html.dir = before.dir
    }
  }, [])
}

/**
 * The Safety calls page on its own at `/safety-call`: a header and the page, outside the demo's shell. No demo tabs,
 * chat, pop-ups or state is loaded here, and nothing in the demo links here.
 */
export function SafetyApp() {
  const [dark, toggleDark] = useDarkTheme()
  useDocument()
  const { shell } = VI
  const themeLabel = dark ? shell.themeLight : shell.themeDark
  return (
    <>
      <Scene />
      <div className="wrap" lang={SAFETY_LANG} dir="ltr">
        <header className="glass ctx">
          <Avatar aria-hidden="true" style={{ '--c': shell.color, width: 46, height: 46, fontSize: 15 } as React.CSSProperties}>{shell.initials}</Avatar>
          <div>
            <span className="vbanner">{shell.banner}</span>
            <h1>{shell.title}</h1>
            <div className="sub">{shell.sub}</div>
          </div>
          <span className="sp"></span>
          <div className="facts">
            {shell.facts.map(([label, value], i) => (
              <span className="fact" key={label}>{i === 0 && <i></i>}{label} <b>{value}</b></span>
            ))}
          </div>
          <button type="button" className="rb" aria-label={themeLabel} title={themeLabel} onClick={toggleDark}>
            <span className="ic"><Icon name={dark ? 'sun' : 'moon'} /></span>
          </button>
        </header>
        <SafetyPage />
      </div>
    </>
  )
}

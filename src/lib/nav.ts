import { useEffect, useState } from 'react'

export type Route =
  | { name: 'list'; tab: 'today' | 'projects' | 'sent' }
  | { name: 'new' }
  | { name: 'edit'; id: string }
  | { name: 'detail'; id: string }
  | { name: 'review'; start?: string }
  | { name: 'tilt'; id: string }

export function parse(hash: string): Route {
  const [, a, b] = hash.replace(/^#/, '').split('/')
  switch (a) {
    case 'new': return { name: 'new' }
    case 'edit': return { name: 'edit', id: b }
    case 'p': return { name: 'detail', id: b }
    case 'review': return { name: 'review', start: b }
    case 'tilt': return { name: 'tilt', id: b }
    case 'projects': return { name: 'list', tab: 'projects' }
    case 'sent': return { name: 'list', tab: 'sent' }
    default: return { name: 'list', tab: 'today' }
  }
}

export function go(path: string, replace = false) {
  const h = '#/' + path
  if (replace) history.replaceState(null, '', h)
  else history.pushState(null, '', h)
  window.dispatchEvent(new HashChangeEvent('hashchange'))
}
export function back(fallback = '') {
  if (history.length > 1) {
    const before = location.hash
    history.back()
    setTimeout(() => { if (location.hash === before) go(fallback, true) }, 250)
  } else go(fallback, true)
}

export function useRoute() {
  const [r, setR] = useState(() => parse(location.hash))
  useEffect(() => {
    const f = () => setR(parse(location.hash))
    window.addEventListener('hashchange', f)
    window.addEventListener('popstate', f)
    return () => {
      window.removeEventListener('hashchange', f)
      window.removeEventListener('popstate', f)
    }
  }, [])
  return r
}

/** a photo picked from the bottom nav, handed to the editor */
export const pendingPhoto: { file: Blob | null } = { file: null }

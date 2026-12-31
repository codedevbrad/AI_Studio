import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Router, createPath, parsePath, type Navigator, type To } from 'react-router'
import { useLibrary } from '@/features/projects/store'
import { confirmLeave } from './drafts'
import { move, start, visit } from './history'

const Availability = createContext({ back: false, forward: false })
export const useAvailability = () => useContext(Availability)
const href = (to: To) => typeof to === 'string' ? to : createPath(to)

// Keep a single cursor for links, redirects and keyboard travel. Only the
// renderer sees these paths, never Electron's trusted document URL.
export function SessionRouter({ children }: { children: ReactNode }) {
  const game = useLibrary(s => s.activeId)
  const projects = useLibrary(s => s.projects)
  const [scope, setScope] = useState(game)
  const [trail, setTrail] = useState(() => start({ url: '/' }))

  const currentUrl = trail.current.url
  const navigator = useMemo<Navigator>(() => {
    function route(to: To, state: unknown, replace: boolean) {
      let url = href(to)
      const active = useLibrary.getState().activeId
      if (url === '/studio' && active) url = '/projects/' + encodeURIComponent(active) + '/studio'
      if (url.endsWith('/game-build?tab=overview') || url.endsWith('/game-files?tab=explorer')) {
        url = url.slice(0, url.indexOf('?'))
      }
      if (url !== currentUrl && !confirmLeave()) return
      setTrail(previous => visit(previous, { url, state }, replace))
    }
    return {
      createHref: href,
      push: (to, state) => route(to, state, false),
      replace: (to, state) => route(to, state, true),
      go: delta => {
        if (confirmLeave()) setTrail(previous => move(previous, delta))
      },
    }
  }, [currentUrl])

  const registered = useMemo(() => new Set(projects.map(p => encodeURIComponent(p.id))), [projects])
  function available(url: string) {
    if (!url.startsWith('/projects/')) return true
    const id = parsePath(url).pathname?.split('/')[2]
    return !id || id === 'new' || registered.has(id)
  }
  const back = trail.past.length > 0
  const forward = trail.future.length > 0
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!event.altKey || event.ctrlKey || event.shiftKey || event.metaKey ||
          event.defaultPrevented || document.querySelector('dialog[open], [aria-modal="true"]')) return
      if ((event.key === 'ArrowLeft' && back) || (event.key === 'ArrowRight' && forward)) {
        event.preventDefault()
        navigator.go(event.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [navigator, back, forward])

  if (scope !== game) {
    setScope(game)
    setTrail(start(trail.current))
  } else if (trail.past.some(v => !available(v.url)) || trail.future.some(v => !available(v.url))) {
    setTrail({
      ...trail,
      past: trail.past.filter(v => available(v.url)),
      future: trail.future.filter(v => available(v.url)),
    })
  }
  return (
    <Availability.Provider value={{ back, forward }}>
      <Router navigator={navigator} location={{ ...parsePath(currentUrl), state: trail.current.state }}>
        {children}
      </Router>
    </Availability.Provider>
  )
}

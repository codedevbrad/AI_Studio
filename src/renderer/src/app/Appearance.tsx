import { useEffect, useLayoutEffect, useState } from 'react'
import { Check, CircleCheck, LayoutGrid, Palette, Pipette, Plus, RotateCcw, X } from 'lucide-react'
import { Popover } from 'radix-ui'
import { Link, useLocation } from 'react-router'
import { create } from 'zustand'
import { defaultTheme, themeBases, type Theme } from '../../../shared/integration'
import { Button } from '@/components/ui/button'
import { routes } from './routes'
import { accents, contrast, themeColours } from './theme'
import { usePreferences } from './preferences'
import './appearance.css'

// Preview is intentionally outside the persisted preferences. Other settings
// (including panel resize events) can be saved while a preview is active.
const usePreview = create<{ draft: Theme | null }>(() => ({ draft: null }))
const preview = (draft: Theme | null) => usePreview.setState({ draft })

export function ThemeSync() {
  const base = usePreferences(p => p.base)
  const accent = usePreferences(p => p.accent)
  const draft = usePreview(s => s.draft)
  useLayoutEffect(() => {
    const root = document.documentElement
    const theme = draft ?? { base, accent }
    root.dataset.base = theme.base
    root.dataset.accent = theme.accent
    for (const [key, value] of Object.entries(themeColours(theme))) {
      root.style.setProperty('--' + key, value)
    }
  }, [base, accent, draft])
  return null
}

function Sample({ base, accent, small }: Theme & { small: boolean }) {
  const { frame, background, card, primary } = themeColours({ base, accent })
  if (small) return <i style={{ background: frame }} />
  return (
    <svg className="theme-sample" viewBox="0 0 160 88" aria-hidden="true">
      <rect width="160" height="88" rx="9" fill={frame} />
      <rect x="31" y="19" width="124" height="64" rx="6" fill={background} />
      <rect x="36" y="24" width="77" height="54" rx="4" fill={card} />
      <rect x="117" y="24" width="33" height="54" rx="4" fill={card} />
      <path fill="#fff" opacity=".24" d="M42 69l24-29 13 16 9-10 19 23Z" />
      <circle fill="#fff" opacity=".42" cx="91" cy="37" r="5" />
      <path d="M9 9h13 M37 9h15 M9 27h13 M123 31h17" stroke={primary} strokeLinecap="round" strokeWidth="5" />
      <path d="M64 9h18 M94 9h18 M9 39h13 M9 51h13 M123 42h21 M123 53h15 M123 64h18"
        stroke="#fff" opacity=".34" strokeLinecap="round" strokeWidth="4" />
    </svg>
  )
}

export function Appearance({ close }: { close?: () => void }) {
  const small = !!close
  const { base, accent, persistence, update } = usePreferences()
  const draft = usePreview(s => s.draft)
  const theme = draft ?? { base, accent }
  const selected = Object.entries(accents).find(([, hex]) => hex === theme.accent)?.[0]
  const disabled = persistence === 'loading'
  useLayoutEffect(() => () => preview(null), [])
  useEffect(() => {
    if (!draft || small) return
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) preview(null)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [draft, small])

  function apply() {
    update({ base: theme.base, accent: theme.accent })
    preview(null)
    close?.()
  }

  return (
    <section className="appearance" data-quick={small} aria-label="Theme controls">
      <div className="appearance-row">
        {small ? <><h2>Quick theme</h2><button aria-label="Close theme preview" onClick={close}><X size={18} /></button></> :
          <><div><h1>Appearance</h1><p>Choose a look for every project on this device.</p></div>
            <Button size="sm" variant="outline" disabled={disabled} onClick={() => preview(defaultTheme)}>
              <RotateCcw /> Restore defaults
            </Button></>}
      </div>
      <fieldset disabled={disabled} aria-label="Base theme">
        <h2>{small ? 'Base' : 'Base theme'}</h2>
        <div className="theme-bases">
          {themeBases.map(base => (
            <label key={base}>
              <input type="radio" name="base" aria-label={base} value={base} checked={base === theme.base}
                onChange={() => preview({ ...theme, base })} />
              <Sample base={base} accent={theme.accent} small={small} />
              {base}
              {base === theme.base && <Check className="theme-check" size={18} aria-hidden="true" />}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={disabled} aria-label="Accent colour">
        <div className="appearance-row">
          <h2>{small ? 'Accent' : 'Accent colour'}</h2>
          {small ? <span>{selected ?? theme.accent}</span> :
            <label className="custom-accent">
              <Pipette size={16} /> Custom colour
              <input type="color" aria-label="Custom colour" value={theme.accent}
                onChange={e => preview({ ...theme, accent: e.target.value })} />
              {!selected && <span>{theme.accent}</span>}
            </label>}
        </div>
        <div className="theme-swatches">
          {Object.entries(accents).map(([name, hex]) => (
            <label key={name} title={name}>
              <input type="radio" aria-label={name} name="accent" value={hex} checked={theme.accent === hex}
                onChange={() => preview({ ...theme, accent: hex })} />
              <i style={{ background: hex, color: contrast(hex, '#000000') >= 4.5 ? '#081115' : '#fff' }}>
                {theme.accent === hex && <Check aria-hidden="true" size={18} strokeWidth={3} />}
              </i>
              {!small && name}
            </label>
          ))}
        </div>
        {!selected && themeColours(theme).primary !== theme.accent &&
          <p>Controls use a lighter tint for readability.</p>}
      </fieldset>
      {!small && <div className="theme-examples" aria-hidden="true">
        <h2>Preview</h2>
        <span><LayoutGrid /> Studio</span>
        <span className="text-primary">Projects</span>
        <span className="text-success"><CircleCheck /> Connected</span>
        <span><Plus /> New task</span>
      </div>}
      <div className="appearance-row actions">
        {!small && <span className="mr-auto text-muted-foreground" role="status">
          {draft ? 'Previewing changes' : persistence === 'saving' ? 'Saving…' :
            persistence === 'saved' ? theme.base + ' · ' + (selected ?? theme.accent) : ''}
        </span>}
        {small && <Link to={routes.settings} onClick={close}>All appearance settings →</Link>}
        {!small && <Button variant="outline" onClick={() => preview(null)} disabled={!draft}>Cancel</Button>}
        <Button data-theme-apply onClick={apply} disabled={disabled || (!draft && persistence !== 'error')}>
          {small ? 'Apply' : 'Apply theme'}
        </Button>
      </div>
    </section>
  )
}

export function ThemeSwitcher() {
  const [open, setOpen] = useState(false)
  const settings = useLocation().pathname === routes.settings
  const failed = usePreferences(s => s.persistence === 'error')
  return (
    <div className="theme-switcher">
      {failed && <span role="alert" className="text-destructive">Preferences unavailable</span>}
      {settings ?
        <button title="Appearance" aria-label="Appearance"
          onClick={() => document.getElementById('appearance')?.scrollIntoView()}>
          <Palette />
        </button> :
        <Popover.Root open={open} onOpenChange={setOpen}>
          <Popover.Trigger title="Quick theme" aria-label="Quick theme"><Palette /></Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="quick-theme" align="end" sideOffset={10} collisionPadding={12} aria-label="Quick theme">
              <Appearance close={() => setOpen(false)} />
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>}
    </div>
  )
}

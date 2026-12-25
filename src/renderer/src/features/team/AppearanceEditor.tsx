import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Glasses,
  Headphones,
  Pause,
  Pipette,
  Play,
} from 'lucide-react'
import { usePreferences } from '@/app/preferences'
import type { Appearance } from '../../../../shared/appearance'
import type { Profile } from '../../../../shared/team'
import { brush, type Context } from '../studio/loft/pixels'
import { worker } from '../studio/loft/worker'
import { Portrait } from './Portrait'
import './appearance.css'

type Draft = Profile & { appearance: Appearance }
type Pose = 'idle' | 'work' | 'rest'

const palettes = {
  skin: {
    Ivory: '#ffcdab',
    Peach: '#fac399',
    Sand: '#f1ad79',
    Amber: '#df9165',
    Bronze: '#ad6845',
    Umber: '#81462e',
    Chestnut: '#683b33',
    Ebony: '#482931',
  },
  'hair-colour': {
    Onyx: '#302335',
    Indigo: '#363955',
    Espresso: '#4b2937',
    Walnut: '#624341',
    Auburn: '#82402d',
    Copper: '#c57339',
    Honey: '#edbf66',
    Berry: '#ad5265',
  },
  colour: {
    Lime: '#bafa34',
    Citrus: '#ffc146',
    Tangerine: '#ff8c66',
    Rose: '#ff89ab',
    Lavender: '#bd98ff',
    Sky: '#79b5ff',
    Teal: '#66dedc',
    Mint: '#81e4a7',
  },
}

function Palette({
  field,
  label,
  value,
  select,
}: {
  field: keyof typeof palettes
  label: string
  value: string
  select: (hex: string) => void
}) {
  const options = Object.entries(palettes[field])
  const custom = !options.some(([, hex]) => hex === value.toLowerCase())
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="look-swatches">
        {options.map(([name, hex]) => (
          <label title={name} key={name}>
            <input
              {...{ ['data-' + field]: name }}
              className="sr-only"
              type="radio"
              aria-label={name}
              name={field}
              checked={value.toLowerCase() === hex}
              onChange={() => select(hex)}
            />
            <span style={{ backgroundColor: hex }}>
              <Check aria-hidden="true" />
            </span>
          </label>
        ))}
        <label title={'Custom ' + label.toLowerCase() + ' · ' + value}>
          <input
            className="sr-only"
            type="color"
            value={value}
            aria-label={'Custom ' + label.toLowerCase()}
            onChange={(event) => select(event.currentTarget.value)}
          />
          <span data-custom={custom} style={{ backgroundColor: custom ? value : undefined }}>
            <Pipette aria-hidden="true" />
          </span>
        </label>
      </div>
    </fieldset>
  )
}

function Choices<T extends string>({
  field,
  label,
  value,
  options,
  select,
}: {
  field: string
  label: string
  value: T
  options: readonly T[]
  select: (value: T) => void
}) {
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="look-strip">
        {options.map((option) => (
          <label key={option}>
            <input
              {...{ ['data-' + field]: option }}
              className="sr-only"
              type="radio"
              name={field}
              checked={value === option}
              onChange={() => select(option)}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

// Local coordinates match the worker canvas. Mirror the desk independently of the seated sprite.
function workstation(c: Context, left: boolean) {
  const { box, tile } = brush(c)
  c.save()
  if (left) c.scale(-1, 1)
  box('#332333', -200, 301, 400, 60)
  for (let y = 303; y <= 360; y += 18) {
    box('#483041', -200, y, 400, 1)
    box('#251d2e', -200, y + 15, 400, 2)
  }
  box('#231a2c', 101, 255, 15, 65)
  box('#724336', 104, 259, 5, 58)
  box('#201526', 14, 249, 153, 14)
  box('#a55a3a', 15, 250, 152, 8)
  box('#e6a15d', 15, 250, 152, 2)
  box('#432834', 15, 257, 152, 2)
  tile('#191529', 32, 246, 36, 5)
  box('#86798f', 34, 246, 32, 2)
  box('#211b2d', 101, 227, 6, 20)
  box('#1d172c', 90, 246, 27, 4)
  tile('#20192f', 70, 189, 70, 48, 4)
  tile('#31385e', 73, 192, 64, 41)
  box('#6a7ba5', 74, 193, 61, 3)
  for (let i = 0; i < 6; i++) {
    const x = 80 + (i % 3) * 4
    box(['#eab48d', '#abcfb3', '#cba3e9'][i % 3]!, x, 201 + i * 5, 10 + ((i * 7) % 20), 2)
    box('#8e99c9', x + 12 + ((i * 7) % 20), 201 + i * 5, 7, 2)
  }
  c.restore()
}

function Preview({ profile }: { profile: Draft }) {
  const { appearance, colour } = profile
  const canvas = useRef<HTMLCanvasElement>(null)
  const tick = useRef(0)
  const [pose, setPose] = useState<Pose>('work')
  const [left, setLeft] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [paused, setPaused] = useState(false)
  const [motionQuery] = useState(() => matchMedia('(prefers-reduced-motion: reduce)'))
  const [systemReduced, setSystemReduced] = useState(motionQuery.matches)
  const reduced = usePreferences((s) => s.motion) || systemReduced
  const stopped = paused || reduced
  useEffect(() => {
    const sync = () => setSystemReduced(motionQuery.matches)
    motionQuery.addEventListener('change', sync)
    return () => motionQuery.removeEventListener('change', sync)
  }, [motionQuery])
  useEffect(() => {
    const surface = canvas.current!
    const c = surface.getContext('2d')
    if (!c) return
    const draw = () => {
      c.clearRect(0, 0, surface.width, surface.height)
      c.save()
      c.translate(left ? 156 : 124, zoom === 1 ? -157 : -320)
      c.scale(zoom, zoom)
      workstation(c, left)
      worker(c, left ? 2 : 0, tick.current / 10, pose, { ...appearance, colour })
      c.restore()
    }
    draw()
    if (stopped) return
    const timer = window.setInterval(() => {
      if (document.hidden) return
      tick.current++
      draw()
    }, 100)
    return () => window.clearInterval(timer)
  }, [appearance, colour, pose, zoom, left, stopped])

  return (
    <div className="look-preview">
      <div className="emp-intro">
        <Portrait name={profile.name} colour={colour} appearance={appearance} />
        <div>
          <h3 title={profile.name}>{profile.name || 'Employee'}</h3>
          <p title={profile.role}>{profile.role}</p>
        </div>
      </div>
      <div className="look-scene">
        <canvas
          ref={canvas}
          width={280}
          height={204}
          role="img"
          aria-label={
            profile.name + ' at a desk, facing ' + (left ? 'left' : 'right') + ', ' + pose + ' pose'
          }
          data-worker-preview
          data-paused={stopped}
          data-reduced={reduced}
          data-facing-direction={left ? 'left' : 'right'}
          data-preview-zoom={zoom}
          data-activity={pose}
        />
      </div>
      <div className="look-tools">
        <div className="look-strip" role="group" aria-label="Preview pose">
          {(['idle', 'work', 'rest'] as const).map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={pose === choice}
              data-pose={choice}
              onClick={() => setPose(choice)}
            >
              {choice}
            </button>
          ))}
        </div>
        <div className="look-controls">
          <div className="look-strip" role="group" aria-label="Facing direction">
            <button
              type="button"
              aria-label="Face left"
              data-facing="left"
              aria-pressed={left}
              onClick={() => setLeft(true)}
            >
              <ArrowLeft />
            </button>
            <button
              type="button"
              aria-label="Face right"
              data-facing="right"
              aria-pressed={!left}
              onClick={() => setLeft(false)}
            >
              <ArrowRight />
            </button>
          </div>
          <div className="look-strip" role="group" aria-label="Preview zoom">
            {[1, 2].map((value) => (
              <button
                type="button"
                key={value}
                data-zoom={value}
                aria-pressed={zoom === value}
                onClick={() => setZoom(value)}
              >
                {value}×
              </button>
            ))}
          </div>
          <button
            type="button"
            data-preview-pause
            disabled={reduced}
            aria-label={stopped ? 'Play preview' : 'Pause preview'}
            onClick={() => setPaused(!paused)}
          >
            {stopped ? <Play /> : <Pause />}
          </button>
        </div>
        <p>
          {reduced ? 'Reduced motion · Static preview' : 'Pose preview only · No activity recorded'}
        </p>
      </div>
    </div>
  )
}

export function AppearanceEditor({
  profile,
  onChange,
}: {
  profile: Draft
  onChange: (next: Draft) => void
}) {
  const a = profile.appearance
  const update = (changes: Partial<Appearance>) =>
    onChange({ ...profile, appearance: { ...a, ...changes } })
  return (
    <section className="look-editor" aria-label="Appearance">
      <Preview profile={profile} />
      <div className="look-options">
        <Palette
          field="skin"
          label="Skin tone"
          value={a.skin}
          select={(skin) => update({ skin })}
        />
        <Choices
          field="hair"
          label="Hairstyle"
          value={a.hair}
          options={['crop', 'waves', 'bun', 'long']}
          select={(hair) => update({ hair })}
        />
        <Palette
          field="hair-colour"
          label="Hair colour"
          value={a.hairColour}
          select={(hairColour) => update({ hairColour })}
        />
        <Choices
          field="clothing"
          label="Clothing"
          value={a.clothing}
          options={['hoodie', 'sweater', 'jacket']}
          select={(clothing) => update({ clothing })}
        />
        <Palette
          field="colour"
          label="Clothing colour"
          value={profile.colour}
          select={(colour) => onChange({ ...profile, colour })}
        />
        <Choices
          field="headwear"
          label="Headwear"
          value={a.headwear}
          options={['none', 'beanie', 'cap']}
          select={(headwear) => update({ headwear })}
        />
        <fieldset>
          <legend>Accessories</legend>
          <div className="look-accessories">
            <label>
              <input
                type="checkbox"
                data-glasses
                checked={a.glasses}
                onChange={(event) => update({ glasses: event.target.checked })}
              />
              <Glasses /> Glasses
            </label>
            <label>
              <input
                type="checkbox"
                data-headphones
                checked={a.headphones}
                onChange={(event) => update({ headphones: event.target.checked })}
              />
              <Headphones /> Headphones
            </label>
          </div>
        </fieldset>
      </div>
    </section>
  )
}

import { ArrowLeft, ArrowRight, ChevronRight, Ellipsis } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

type Crumb = { label: string; to?: string }
type NavigationProps = {
  crumbs: Crumb[]
  back: (() => void) | undefined
  forward: (() => void) | undefined
}

type Parent = Required<Crumb>

function ParentLink({ label, to }: Parent) {
  return (
    <div className="parent-location">
      <Link to={to} title={label}>
        {label}
      </Link>
      <ChevronRight aria-hidden="true" />
    </div>
  )
}

function ParentMenu({ links }: { links: Parent[] }) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="size-7 p-0"
          aria-label="Show parent locations"
          title="Show parent locations"
        >
          <Ellipsis aria-hidden="true" />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={8}
          collisionPadding={8}
          className="bg-card z-50 max-w-[min(90vw,24rem)] min-w-40 rounded-lg border p-1 shadow-xl"
        >
          {links.map(({ to, label }) => (
            <DropdownMenu.Item key={to} asChild>
              <Link
                to={to}
                className="data-highlighted:bg-muted data-highlighted:text-primary block rounded px-3 py-2 text-sm wrap-anywhere outline-none"
              >
                {label}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

export function Navigation({ crumbs, back, forward }: NavigationProps) {
  const [first, ...middle] = crumbs.slice(0, -1).filter((crumb): crumb is Parent => !!crumb.to)
  const current = crumbs.at(-1)
  return (
    <header className="app-navigation flex min-w-0 items-center gap-1">
      <Button
        variant="outline"
        size="sm"
        className="w-8 p-0"
        aria-label="Back"
        title="Back (Alt+Left)"
        aria-keyshortcuts="Alt+ArrowLeft"
        disabled={!back}
        onClick={back}
      >
        <ArrowLeft aria-hidden="true" />
      </Button>
      <Button
        variant="outline"
        size="sm"
        className="w-8 p-0"
        aria-label="Forward"
        title="Forward (Alt+Right)"
        aria-keyshortcuts="Alt+ArrowRight"
        disabled={!forward}
        onClick={forward}
      >
        <ArrowRight aria-hidden="true" />
      </Button>
      <span aria-hidden="true" className="history-divider" />
      <nav aria-label="Breadcrumb" className="breadcrumbs">
        {first && <ParentLink {...first} />}
        {middle.length > 0 && (
          <div className="collapsed-parents">
            <ParentMenu links={middle} />
            <ChevronRight aria-hidden="true" />
          </div>
        )}
        {middle.map((parent) => (
          <ParentLink key={parent.to} {...parent} />
        ))}
        {current && (
          <strong aria-current="page" className="overflow-hidden text-ellipsis" title={current.label}>
            {current.label}
          </strong>
        )}
      </nav>
    </header>
  )
}

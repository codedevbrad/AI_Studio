import { createContext, useContext, useLayoutEffect } from 'react'

// Pages already own the validated data. Publish a display label only while mounted.
export const Selection = createContext<(name: string) => void>(() => {})
export function useSelection(name?: string) {
  const publish = useContext(Selection)
  useLayoutEffect(() => {
    if (!name) return
    publish(name)
    return () => publish('')
  }, [name, publish])
}

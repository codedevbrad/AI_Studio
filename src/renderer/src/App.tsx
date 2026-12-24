import { MemoryRouter, Navigate, Route, Routes } from 'react-router'
import { Shell } from '@/app/Shell'
import { routes } from '@/app/routes'
import { Studio } from '@/features/studio/Studio'
import { Settings } from '@/features/settings/Settings'

export function App() {
  return (
    <MemoryRouter initialEntries={[routes.studio]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path={routes.studio} element={<Studio />} />
          <Route path={routes.settings} element={<Settings />} />
          <Route path="*" element={<Navigate to={routes.studio} replace />} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

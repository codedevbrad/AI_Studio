import { Projects,NewProject,ProjectDetails } from '@/features/projects/Projects'
import { MemoryRouter, Navigate, Route, Routes } from 'react-router'
import { Shell } from '@/app/Shell'
import { routes } from '@/app/routes'
import { Studio } from '@/features/studio/Studio'
import { Roadmap } from '@/features/roadmap/Roadmap'
import { Settings } from '@/features/settings/Settings'

export function App() {
  return (
    <MemoryRouter initialEntries={[routes.studio]}>
      <Routes>
        <Route element={<Shell />}>
          <Route path={routes.studio} element={<Studio />} />
          <Route path={routes.projects} element={<Projects />} />
          <Route path={routes.newProject} element={<NewProject />} />
          <Route path={routes.project} element={<ProjectDetails />} />
          <Route path={routes.roadmap} element={<Roadmap />} />
          <Route path={routes.settings} element={<Settings />} />
          <Route path="*" element={<Navigate to={routes.studio} replace />} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

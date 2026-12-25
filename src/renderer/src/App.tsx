import { Projects, NewProject, ProjectDetails } from '@/features/projects/Projects'
import { MemoryRouter, Navigate, Route, Routes } from 'react-router'
import { Shell } from '@/app/Shell'
import { routes } from '@/app/routes'
import { ProjectShell, StudioEntry } from '@/app/ProjectShell'
import { Roadmap } from '@/features/roadmap/Roadmap'
import { Settings } from '@/features/settings/Settings'

export function App() {
  return (
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<StudioEntry resume />} />
          <Route path={routes.studio} element={<StudioEntry />} />
          <Route path={routes.projectStudio} element={<ProjectShell page="studio" />} />
          <Route path={routes.team} element={<ProjectShell page="team" />} />
          <Route path={routes.inspiration} element={<ProjectShell page="inspiration" />} />
          <Route
            path={routes.projectRoadmap + '/:phaseId?'}
            element={<ProjectShell page="roadmap" />}
          />
          <Route path={routes.sourceControl} element={<ProjectShell page="source-control" />} />
          <Route path={routes.projectSettings} element={<ProjectShell page="settings" />} />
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

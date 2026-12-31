import { Inspiration } from './features/inspiration/Inspiration'
import { Projects, NewProject, ProjectDetails } from '@/features/projects/Projects'
import { SessionRouter } from '@/app/SessionRouter'
import { Navigate, Route, Routes } from 'react-router'
import { Shell } from '@/app/Shell'
import { routes } from '@/app/routes'
import { ProjectShell, StudioEntry } from '@/app/ProjectShell'
import { Ideas } from '@/features/ideas/Ideas'
import { DevLayout } from '@/features/DevHeader'
import { Roadmap } from '@/features/roadmap/Roadmap'
import { Settings } from '@/features/settings/Settings'

export function App() {
  return (
    <SessionRouter>
      <Routes>
        <Route element={<Shell />}>
          <Route index element={<StudioEntry resume />} />
          <Route path={routes.studio} element={<StudioEntry />} />
          <Route path={routes.projectStudio} element={<ProjectShell page="studio" />} />
          <Route path={routes.team} element={<ProjectShell page="team" />} />
          <Route path={routes.gameFiles} element={<ProjectShell page="game-files" />} />
          <Route path={routes.operations} element={<ProjectShell page="operations" />} />
          <Route path={routes.activity} element={<ProjectShell page="activity" />} />
          <Route path={routes.tasks} element={<ProjectShell page="tasks" />} />
          <Route path={routes.gameBuild} element={<ProjectShell page="game-build" />} />
          <Route path={routes.sourceControl} element={<ProjectShell page="source-control" />} />
          <Route path={routes.projectSettings} element={<ProjectShell page="settings" />} />
          <Route path={routes.projects} element={<Projects />} />
          <Route path={routes.newProject} element={<NewProject />} />
          <Route path={routes.project} element={<ProjectDetails />} />
          <Route element={<DevLayout />}>
            <Route path={routes.ideas} element={<Ideas />} />
            <Route path={routes.roadmap} element={<Roadmap />} />
          </Route>
          <Route path={routes.inspiration} element={<Inspiration />} />
          <Route path={routes.settings} element={<Settings />} />
          <Route path="*" element={<Navigate to={routes.studio} replace />} />
        </Route>
      </Routes>
    </SessionRouter>
  )
}

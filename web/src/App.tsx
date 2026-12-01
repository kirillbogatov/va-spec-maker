import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { DependenciesPage } from '@/pages/dependencies/DependenciesPage';
import { KeywordsPage } from '@/pages/keywords/KeywordsPage';
import { EntitiesPage } from '@/pages/entities/EntitiesPage';
import { IntentsPage } from '@/pages/intents/IntentsPage';
import { PromptsPage } from '@/pages/prompts/PromptsPage';
import { ProjectLayout } from '@/pages/projects/ProjectLayout';
import { ProjectsPage } from '@/pages/projects/ProjectsPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';
import { UserSettingsPage } from '@/pages/settings/UserSettingsPage';

// Сценарии тянут редактор схемы (React Flow, ELK) — это основная часть бандла; грузим её по требованию.
const ScenariosPage = lazy(() => import('@/pages/scenarios/ScenariosPage').then((m) => ({ default: m.ScenariosPage })));

const lazyPage = (page: ReactNode) => (
  <Suspense fallback={<p role="status" className="p-6 text-sm text-muted-foreground">Загрузка…</p>}>{page}</Suspense>
);

export default function App() {
  return (
    <Routes>
      <Route index element={<ProjectsPage />} />
      <Route path="p/:projectId" element={<ProjectLayout />}>
        <Route index element={<Navigate to="scenarios" replace />} />
        <Route path="lists/intents/:itemId?" element={<IntentsPage />} />
        <Route path="lists/prompts/:itemId?" element={<PromptsPage />} />
        <Route path="templates/responses/:itemId?" element={<PromptsPage key="response-templates" templates />} />
        <Route path="templates/scenarios/:id?/:tab?" element={lazyPage(<ScenariosPage key="scenario-templates" templates />)} />
        <Route path="entities/:itemId?" element={<EntitiesPage />} />
        <Route path="dependencies/:itemId?" element={<DependenciesPage />} />
        <Route path="lists/keywords/:itemId?" element={<KeywordsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="user-settings" element={<UserSettingsPage />} />
        <Route path="scenarios/:id?/:tab?" element={lazyPage(<ScenariosPage />)} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

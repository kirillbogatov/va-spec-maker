import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { backupProject } from '@/lib/backup';
import { projectsNeedingBackup, readBackupAt, readReminderState, snoozeBackupReminder } from '@/lib/backupReminder';
import { DEMO } from '@/lib/demoMode';
import { SERVER } from '@/lib/storageMode';
import type { ProjectListItem } from '@/lib/types';

const parseCreated = (s: string) => new Date(s.replace(' ', 'T') + 'Z').getTime() || 0;

/** Напоминание на странице проектов: данные хранятся только в браузере, JSON-копия — единственная страховка. */
export function BackupReminder({ projects }: { projects: ProjectListItem[] }) {
  const [, rerender] = useState(0);
  // На сервере проекты не пропадут вместе с браузером: напоминание не нужно.
  if (DEMO || SERVER || projects.length === 0) return null;
  const due = projectsNeedingBackup({
    now: Date.now(),
    ...readReminderState(),
    projects: projects.map((p) => ({ id: p.id, name: p.name, createdAt: parseCreated(p.created_at), backupAt: readBackupAt(p.id) })),
  });
  if (due.length === 0) return null;
  const refresh = () => rerender((n) => n + 1);
  return (
    <section role="status" aria-label="Резервная копия" className="mb-6 space-y-3 rounded-xl border border-warning/40 bg-warning-bg px-4 py-3 text-sm">
      <p className="font-medium text-foreground">
        Проекты хранятся только в этом браузере. Сделайте JSON-копию: после правок её не было больше недели.
      </p>
      <ul className="flex flex-wrap gap-2">
        {due.map((p) => (
          <li key={p.id}>
            <Button variant="outline" size="sm" onClick={() => void backupProject(p).then(refresh)}>
              <Download className="size-3.5" /> {p.name}.json
            </Button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" size="sm" onClick={() => { snoozeBackupReminder(); refresh(); }}>Напомнить через 3 дня</Button>
    </section>
  );
}

import { useEffect, useState } from 'react';
import { language, t } from './language';
import type { Task } from './TaskEditor';

type Props = {
  tasks: Task[];
  saving: boolean;
  onEdit: (task: Task) => void;
  onToggle: (task: Task) => void;
};

export default function MyDay({ tasks, saving, onEdit, onToggle }: Props) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const today = new Date(now).setHours(0, 0, 0, 0);
  const tomorrow = new Date(today).setHours(24);
  const entries = tasks.filter(task => Date.parse(task.start) < tomorrow && Date.parse(task.end) > today)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const done = entries.filter(task => task.completed).length;
  const time = new Intl.DateTimeFormat(language, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

  return (
    <div className="my-day">
      <h2>{now.toLocaleDateString(language, { weekday: 'long', month: 'long', day: 'numeric' })}</h2>
      {entries.length === 0 ? <p>{t("No tasks today. Add one to get started.")}</p> : (
        <>
          <div role="status">{t("Completed")} {done} {t("of")} {entries.length}</div>
          <progress aria-label={t("Completed")} value={done} max={entries.length} />
          {entries.map(task => (
            <div className="agenda-row" key={task.id} style={{ borderLeftColor: task.color }}>
              <input type="checkbox" checked={task.completed} disabled={saving}
                aria-label={t("Done") + ' · ' + task.title} onChange={() => onToggle(task)} />
              <button type="button" disabled={saving} onClick={() => onEdit(task)}>
                <time>{Date.parse(task.start) < today ? '00:00' : time.format(new Date(task.start))}
                  {' – '}{Date.parse(task.end) >= tomorrow ? '24:00' : time.format(new Date(task.end))}</time>
                {task.completed ? <s>{task.title}</s> : <strong>{task.title}</strong>}
                {task.description && <small>{task.description}</small>}
              </button>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

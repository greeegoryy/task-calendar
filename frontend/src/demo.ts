import { t } from './language';
import type { Task, TaskInput } from './TaskEditor';

export function sampleTasks() {
  const sample = (title: string, hour: number, minute: number, color: string, completed = false) => {
    const start = new Date();
    start.setHours(hour, minute, 0, 0);
    return {
      id: title, title, description: '', color, completed, start: start.toISOString(),
      end: new Date(start.getTime() + 1800000).toISOString()
    };
  };
  return [
    sample(t("Morning walk"), 8, 30, '#19825c', true),
    sample(t("Team meeting"), 10, 0, '#6354ce'),
    sample(t("Swim practice"), 17, 30, '#bf681a')
  ];
}

let nextId = 0;
// Demo data stays in memory and never reaches the account API.
export function demoSeries(input: TaskInput): Task[] {
  const { repeat, occurrences = 1, time_zone, ...fields } = input;
  const duration = Date.parse(input.end) - Date.parse(input.start);
  const series_id = repeat ? String(++nextId) : null;
  return Array.from({ length: occurrences }, (_, index) => {
    const start = new Date(input.start);
    if (repeat === 'monthly') {
      const day = start.getDate();
      start.setMonth(start.getMonth() + index + 1, 0);
      start.setDate(Math.min(day, start.getDate()));
    } else {
      start.setDate(start.getDate() + index * (repeat === 'weekly' ? 7 : 1));
    }
    return {
      ...fields, series_id, id: String(++nextId), start: start.toISOString(),
      end: new Date(start.getTime() + duration).toISOString()
    };
  });
}

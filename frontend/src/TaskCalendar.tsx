import { language, t } from './language';
import { useCallback, useEffect, useState } from 'react';

import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import plLocale from '@fullcalendar/core/locales/pl';

import type {
  DateSelectArg,
  EventClickArg,
  EventDropArg
} from '@fullcalendar/core';

import type { DateClickArg, EventResizeDoneArg } from '@fullcalendar/interaction';

import { apiRequest, ApiError, isIOS } from './api';
import { toLocal } from './dates';
import { sampleTasks, demoSeries } from './demo';
import MyDay from './MyDay';
import TaskEditor, { type Task, type TaskInput } from './TaskEditor';

type Draft = TaskInput & { id?: string };

type TaskCalendarProps = {
  demo?: boolean;
  onSessionExpired: () => void;
};

const compactViewport = '(max-width: 760px), (pointer: coarse) and (max-width: 1000px) and (max-height: 500px)';
const slotMinutes = 30;

function blank(
  start = new Date(),
  end = new Date(start.getTime() + 3600000)
): Draft {
  return {
    title: '',
    description: '',
    start: start.toISOString(),
    end: end.toISOString(),
    color: '#6366f1',
    completed: false
  };
}

export default function TaskCalendar({
  onSessionExpired, demo = false
}: TaskCalendarProps) {
  const [compact, setCompact] = useState(
    () => isIOS || window.matchMedia(compactViewport).matches
  );
  const [monthView, setMonthView] = useState(true);
  const [agenda, setAgenda] = useState(false);
  const fitMonth = compact && monthView && !agenda;

  useEffect(() => {
    if (isIOS) return;
    const viewport = window.matchMedia(compactViewport);
    const update = () => setCompact(viewport.matches);
    update();
    viewport.addEventListener('change', update);
    return () => viewport.removeEventListener('change', update);
  }, []);

  const [tasks, setTasks] = useState<Task[]>(() => demo ? sampleTasks() : []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleError = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }

      setError(err instanceof ApiError && err.status === 422
        ? t("Check the task title and dates.")
        : t("Could not reach the calendar. Please try again."));
    },
    [onSessionExpired]
  );

  const refresh = useCallback(async () => {
    try {
      const result = await apiRequest<Task[]>('/tasks');
      setTasks(result);
      setError('');
    } catch (err) {
      handleError(err);
    }
  }, [handleError]);

  useEffect(() => {
    if (!demo) void refresh();
  }, [demo, refresh]);

  const createOnCalendar = (start: Date, end: Date) => {
    setError('');
    setPickedDay(toLocal(start).slice(0, 10));
    setDraft(blank(start, end));
  };

  const clickDate = ({ date, allDay }: DateClickArg) => {
    const end = new Date(date);
    if (allDay) {
      end.setDate(end.getDate() + 1);
    } else {
      end.setMinutes(end.getMinutes() + slotMinutes);
    }

    createOnCalendar(date, end);
  };

  const select = (info: DateSelectArg) => {
    createOnCalendar(info.start, info.end);
    info.view.calendar.unselect();
  };

  const edit = (info: EventClickArg) => {
    const task = tasks.find(
      item => item.id === info.event.id
    );

    if (!task) {
      return;
    }

    setError('');
    setDraft(task);
  };

  const persist = async (input: TaskInput, id?: string) => {
    if (demo) {
      if (id) setTasks(items => items.map(item => item.id === id ? { ...item, ...input } : item));
      else {
        const series = demoSeries(input);
        setTasks(items => [...items, ...series]);
      }
      return;
    }
    await apiRequest<Task>(id ? '/tasks/' + id : '/tasks', {
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify(input)
    });
    await refresh();
  };

  const save = async (input: TaskInput, id = draft?.id) => {
    if (saving) return;
    setError('');
    setSaving(true);
    try {
      await persist(input, id);
      setDraft(null);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const toggleDone = async (task: Task) => {
    if (saving) return;
    const updated = { ...task, completed: !task.completed };
    setError('');
    setTasks(items => items.map(item => item.id === task.id ? updated : item));
    if (demo) return;
    setSaving(true);
    try {
      await persist(updated, task.id);
    } catch (err) {
      setTasks(items => items.map(item => item.id === task.id ? task : item));
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (following = false) => {
    if (!draft?.id || saving) return;
    if (!window.confirm(following ? t("Delete this and all later tasks in this series?") : t("Delete this task?"))) return;
    setSaving(true);
    try {
      if (demo) {
        setTasks(items => items.filter(item => item.id !== draft.id &&
          !(following && item.series_id === draft.series_id && Date.parse(item.start) >= Date.parse(draft.start))));
      } else {
        await apiRequest<void>('/tasks/' + draft.id + (following ? '?following=true' : ''), { method: 'DELETE' });
        await refresh();
      }
      setDraft(null);
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const move = async (info: EventDropArg | EventResizeDoneArg) => {
    const task = tasks.find(item => item.id === info.event.id);
    const start = info.event.start;
    if (!task || !start) return;
    try {
      await persist({
        ...task, start: start.toISOString(),
        end: (info.event.end ?? new Date(start.getTime() + 3600000)).toISOString()
      }, task.id);
    } catch (err) {
      info.revert();
      handleError(err);
    }
  };

  return (
    <div className={`shell task-calendar${compact ? ' task-calendar--compact' : ''}${fitMonth ? ' task-calendar--fit-month' : ''}`}>
      <header>
        <div>
          <span className="eyebrow">
            {t("YOUR CALENDAR")}
          </span>

          <h1>Planoriva</h1>

          <p>
            {t("Plan your day. Focus on what matters.")}
          </p>
        </div>

        <div className="calendar-actions">
          <button type="button" onClick={() => setAgenda(value => !value)}>
            {agenda ? t("Calendar") : t("My day")}
          </button>
          <button className="primary" disabled={saving} onClick={() => {
            setError('');
            setDraft(blank());
          }}>
            {t("+ New task")}
          </button>
        </div>
      </header>

      {error && !draft && (
        <div className="error" role="alert">
          {error}

          <button
            type="button"
            aria-label={t("Close")}
            onClick={() => setError('')}
          >
            ×
          </button>
        </div>
      )}

      <main>
        {agenda ? (
          <MyDay tasks={tasks} saving={saving} onEdit={setDraft}
            onToggle={toggleDone} />
        ) : (
          <FullCalendar
            plugins={[
              dayGridPlugin,
              timeGridPlugin,
              interactionPlugin
            ]}
            initialView="dayGridMonth"
            datesSet={({ view }) => setMonthView(view.type === 'dayGridMonth')}
            locale={language === 'pl' ? plLocale : 'en'}
            firstDay={1}
            height={fitMonth ? '100%' : 'auto'}
            views={compact ? {
              dayGridMonth: {
                fixedWeekCount: false,
                showNonCurrentDates: false,
                dayMaxEventRows: true,
                displayEventTime: false,
                moreLinkText: count => `+${count}`
              }
            } : undefined}
            nowIndicator
            selectable
            selectMinDistance={4}
            editable
            selectMirror
            allDaySlot={false}
            slotMinTime="06:00:00"
            slotMaxTime="23:00:00"
            slotDuration={{ minutes: slotMinutes }}
            headerToolbar={compact
              ? { start: 'title', center: '', end: 'prev,next today' }
              : { start: 'prev,next today', center: 'title', end: 'dayGridMonth,timeGridWeek,timeGridDay' }}
            footerToolbar={compact
              ? { start: '', center: isIOS ? 'dayGridMonth,timeGridDay' : 'dayGridMonth,timeGridWeek,timeGridDay', end: '' }
              : false}
            buttonText={{
              today: t("Today"),
              month: t("Month"),
              week: t("Week"),
              day: t("Day")
            }}
            events={tasks.map(task => ({
              id: task.id,
              title: (
                task.completed ? '✓ ' : ''
              ) + task.title,
              start: task.start,
              end: task.end,
              backgroundColor: task.color,
              borderColor: task.color,
              classNames: task.completed ? ['done'] : []
            }))}
            dayCellClassNames={({ date }) =>
              pickedDay === toLocal(date).slice(0, 10) ? ['calendar-picked-day'] : []
            }
            dateClick={clickDate}
            select={select}
            eventClick={edit}
            eventDrop={move}
            eventResize={move}
          />
        )}
      </main>

      {draft && (
        <TaskEditor
          task={draft}
          saving={saving}
          error={error}
          onSave={save}
          mode={demo ? 'demo' : 'personal'}
          onDelete={draft.id ? () => remove() : undefined}
          onDeleteFollowing={draft.series_id ? () => remove(true) : undefined}
          onClose={() => {
            setDraft(null);
            setError('');
          }}
        />
      )}
    </div>
  );
}

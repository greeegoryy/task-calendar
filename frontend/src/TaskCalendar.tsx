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
import TaskEditor, { type Task, type TaskInput } from './TaskEditor';

type Draft = TaskInput & { id?: string };

type TaskCalendarProps = {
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
  onSessionExpired
}: TaskCalendarProps) {
  const [compact, setCompact] = useState(
    () => isIOS || window.matchMedia(compactViewport).matches
  );
  const [monthView, setMonthView] = useState(true);
  const fitMonth = compact && monthView;

  useEffect(() => {
    if (isIOS) return;
    const viewport = window.matchMedia(compactViewport);
    const update = () => setCompact(viewport.matches);
    update();
    viewport.addEventListener('change', update);
    return () => viewport.removeEventListener('change', update);
  }, []);

  const [tasks, setTasks] = useState<Task[]>([]);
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
    void refresh();
  }, [refresh]);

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

  const save = async (input: TaskInput) => {
    if (!draft || saving) return;
    setError('');
    setSaving(true);

    try {
      await apiRequest<Task>(
        '/tasks' + (draft.id ? '/' + draft.id : ''),
        {
          method: draft.id ? 'PUT' : 'POST',
          body: JSON.stringify(input)
        }
      );

      setDraft(null);
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!draft?.id) {
      return;
    }

    if (!window.confirm(t("Delete this task?"))) {
      return;
    }

    setSaving(true);

    try {
      await apiRequest<void>('/tasks/' + draft.id, {
        method: 'DELETE'
      });

      setDraft(null);
      await refresh();
    } catch (err) {
      handleError(err);
    } finally {
      setSaving(false);
    }
  };

  const move = async (
    info: EventDropArg | EventResizeDoneArg
  ) => {
    const task = tasks.find(
      item => item.id === info.event.id
    );

    if (!task) {
      return;
    }

    try {
      await apiRequest<Task>('/tasks/' + task.id, {
        method: 'PUT',
        body: JSON.stringify({
          title: task.title,
          description: task.description,
          color: task.color,
          completed: task.completed,
          start: info.event.start?.toISOString(),
          end: (
            info.event.end ??
            new Date(
              (info.event.start?.getTime() ?? 0) + 3600000
            )
          ).toISOString()
        })
      });

      await refresh();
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

        <button
          className="primary"
          onClick={() => {
            setError('');
            setDraft(blank());
          }}
        >
          {t("+ New task")}
        </button>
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
      </main>

      {draft && (
        <TaskEditor
          task={draft}
          saving={saving}
          error={error}
          onSave={save}
          onDelete={draft.id ? remove : undefined}
          onClose={() => {
            setDraft(null);
            setError('');
          }}
        />
      )}
    </div>
  );
}

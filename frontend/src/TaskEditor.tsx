import { t } from './language';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { localValue } from './dates';

export type TaskInput = {
  title: string;
  description: string;
  start: string;
  end: string;
  color: string;
  completed: boolean;
  reminder_minutes?: number | null;
  repeat?: 'daily' | 'weekly' | 'monthly';
  occurrences?: number;
  time_zone?: string;
  series_id?: string | null;
};

export type Task = TaskInput & { id: string };

type Props = {
  task: TaskInput & { id?: string };
  saving: boolean;
  error: string;
  onSave: (input: TaskInput) => void;
  onClose: () => void;
  onDelete?: () => void;
  mode?: 'personal' | 'demo';
  onDeleteFollowing?: () => void;
  children?: ReactNode;
};

// Editing another field must preserve seconds and the original UTC offset at a DST change.
function timestamp(local: string, original: string) {
  return local === localValue(original) ? original : new Date(local).toISOString();
}

export default function TaskEditor({ task, saving, error, onSave, onClose, onDelete, mode, onDeleteFollowing, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [start, setStart] = useState(() => localValue(task.start));
  const [end, setEnd] = useState(() => localValue(task.end));
  const [color, setColor] = useState(task.color);
  const [completed, setCompleted] = useState(task.completed);
  const [minutes, setMinutes] = useState(task.reminder_minutes ?? 0);
  const [repeat, setRepeat] = useState<TaskInput['repeat']>();
  const [count, setCount] = useState('4');
  const [validation, setValidation] = useState('');

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    element.querySelector('input')?.focus();
    return () => element.close();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      setValidation(t("Enter a task title."));
      return;
    }
    if (!Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end))) {
      setValidation(t("Enter valid dates."));
      return;
    }

    const from = task.id ? timestamp(start, task.start) : new Date(start).toISOString();
    const to = task.id ? timestamp(end, task.end) : new Date(end).toISOString();
    const unchanged = task.id && from === task.start && to === task.end;
    if (!unchanged && Date.parse(to) <= Date.parse(from)) {
      setValidation(t("The task must end after it starts."));
      return;
    }
    setValidation('');
    const input: TaskInput = { title: title.trim(), description, start: from, end: to, color, completed };
    if (mode === 'personal') input.reminder_minutes = minutes || null;
    if (repeat && !task.id) {
      input.repeat = repeat;
      input.occurrences = Number(count);
      input.time_zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    onSave(input);
  }

  return (
    <dialog
      ref={dialog}
      className="modal task-editor"
      aria-labelledby="editor-heading"
      onCancel={event => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      onMouseDown={event => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <form onSubmit={submit}>
        <div className="modalhead">
          <h2 id="editor-heading">{task.id ? t("Edit task") : t("New task")}</h2>
          <button type="button" className="close" aria-label={t("Close")} disabled={saving} onClick={onClose}>×</button>
        </div>
        {children}
        <label>
          {t("Title")}
          <input required maxLength={200} disabled={saving} value={title}
            onChange={event => setTitle(event.target.value)} placeholder={t("E.g. Workout")} />
        </label>
        <label>
          {t("Description")}
          <textarea rows={3} disabled={saving} value={description}
            onChange={event => setDescription(event.target.value)} placeholder={t("Optional details")} />
        </label>
        <div className="fields">
          <label>
            {t("From")}
            <input type="datetime-local" required disabled={saving} value={start}
              onChange={event => setStart(event.target.value)} />
          </label>
          <label>
            {t("To")}
            <input type="datetime-local" required disabled={saving} value={end}
              onChange={event => setEnd(event.target.value)} />
          </label>
        </div>
        {mode && (
          <div className="fields">
            {!task.id && (
              <label>
                {t("Repeat")}
                <select disabled={saving} value={repeat ?? ''}
                  onChange={event => setRepeat((event.target.value || undefined) as TaskInput['repeat'])}>
                  <option value="">{t("None")}</option>
                  <option value="daily">{t("Daily")}</option>
                  <option value="weekly">{t("Weekly")}</option>
                  <option value="monthly">{t("Monthly")}</option>
                </select>
              </label>
            )}
            {repeat && (
              <label>
                {t("Total occurrences")}
                <input type="number" disabled={saving} min="2" max="52" required value={count}
                  onChange={event => setCount(event.target.value)} />
              </label>
            )}
            {mode === 'personal' && (
              <label>
                {t("Email reminder")}
                <select disabled={saving} value={minutes} onChange={event => setMinutes(Number(event.target.value))}>
                  <option value="0">{t("None")}</option>
                  {[5, 15, 30, 60].map(value =>
                    <option key={value} value={value}>{t("{value} min before", String(value))}</option>)}
                  <option value="1440">{t("1 day before")}</option>
                </select>
              </label>
            )}
          </div>
        )}
        {minutes > 0 && !completed && Date.parse(start) <= Date.now() && (
          <p>{t("Reminders are sent only for upcoming tasks.")}</p>
        )}
        {task.series_id && <p>{t("Changes apply only to this occurrence.")}</p>}
        <div className="fields">
          <label>
            {t("Color")}
            <input type="color" disabled={saving} value={color}
              onChange={event => setColor(event.target.value)} />
          </label>
          <label className="check">
            <input type="checkbox" disabled={saving} checked={completed}
              onChange={event => setCompleted(event.target.checked)} />
            {t("Done")}
          </label>
        </div>
        {(validation || error) && <div className="error" role="alert">{validation || error}</div>}
        <div className="actions">
          {onDelete && <button type="button" className="danger" disabled={saving} onClick={onDelete}>{t("Delete")}</button>}
          {onDeleteFollowing && <button type="button" className="danger" disabled={saving}
            onClick={onDeleteFollowing}>{t("Delete this and following")}</button>}
          <span />
          <button type="button" disabled={saving} onClick={onClose}>{t("Cancel")}</button>
          <button type="submit" className="primary" disabled={saving}>
            {saving ? t("Saving…") : t("Save")}
          </button>
        </div>
      </form>
    </dialog>
  );
}

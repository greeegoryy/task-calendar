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
};

export type Task = TaskInput & { id: string };

type Props = {
  task: TaskInput & { id?: string };
  saving: boolean;
  error: string;
  onSave: (input: TaskInput) => void;
  onClose: () => void;
  onDelete?: () => void;
  children?: ReactNode;
};

// Editing another field must preserve seconds and the original UTC offset at a DST change.
function timestamp(local: string, original: string) {
  return local === localValue(original) ? original : new Date(local).toISOString();
}

export default function TaskEditor({ task, saving, error, onSave, onClose, onDelete, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [start, setStart] = useState(() => localValue(task.start));
  const [end, setEnd] = useState(() => localValue(task.end));
  const [color, setColor] = useState(task.color);
  const [completed, setCompleted] = useState(task.completed);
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
    onSave({ title: title.trim(), description, start: from, end: to, color, completed });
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

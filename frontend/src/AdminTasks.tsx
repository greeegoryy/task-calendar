import { language, t } from './language';
import { useCallback, useEffect, useState } from 'react';

import { apiRequest, ApiError } from './api';
import Pagination, { PAGE_SIZE } from './Pagination';
import TaskEditor, { type Task, type TaskInput } from './TaskEditor';

type AdminTask = Task & {
  user_id: string | null;
  user_email: string | null;
  user_first_name: string | null;
};

type AdminUser = {
  id: string;
  first_name: string;
  email: string;
};

type AdminTasksPage = {
  total: number;
  limit: number;
  offset: number;
  items: AdminTask[];
};

type AdminTaskStats = {
  total: number;
  completed: number;
  pending: number;
};

type AdminTasksProps = {
  users: AdminUser[];
  usersLoading: boolean;
  usersError: string;
  loadUsers: () => Promise<void>;
  onSessionExpired: () => void;
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString(language === 'pl' ? 'pl-PL' : 'en-GB', {
    dateStyle: 'short',
    timeStyle: 'short'
  });
}

export default function AdminTasks({
  users,
  usersLoading,
  usersError,
  loadUsers,
  onSessionExpired
}: AdminTasksProps) {

  const [tasks, setTasks] = useState<AdminTask[]>([]);

  const [stats, setStats] = useState<AdminTaskStats>({
    total: 0,
    completed: 0,
    pending: 0
  });

  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);

  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [userFilter, setUserFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [draft, setDraft] = useState<AdminTask | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onSessionExpired();
          return;
        }

        if (err.status === 403) {
          setError(
            t("You don't have administrator access.")
          );
          return;
        }

        if (err.status === 404) {
          setError(
            t("This task no longer exists.")
          );
          return;
        }

        if (err.status === 422) {
          setError(
            t("Check the form fields and dates.")
          );
          return;
        }
      }

      setError(fallback);
    },
    [onSessionExpired]
  );

  const loadStats = useCallback(async () => {
    try {
      const data = await apiRequest<AdminTaskStats>(
        '/admin/tasks/stats'
      );

      setStats(data);
    } catch (err) {
      handleError(
        err,
        t("Could not load statistics.")
      );
    }
  }, [handleError]);

  const loadTasks = useCallback(async (
    signal?: AbortSignal
  ) => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset)
      });

      if (search.trim()) {
        params.set('search', search.trim());
      }

      if (statusFilter === 'completed') {
        params.set('completed', 'true');
      }

      if (statusFilter === 'pending') {
        params.set('completed', 'false');
      }

      if (userFilter) {
        params.set('user_id', userFilter);
      }

      if (dateFrom && dateTo && dateFrom > dateTo) {
        setError(
          t("The end date cannot be before the start date.")
        );
        setTasks([]);
        setTotal(0);
        return;
      }

      if (dateFrom) {
        params.set(
          'date_from',
          new Date(
            `${dateFrom}T00:00:00`
          ).toISOString()
        );
      }

      if (dateTo) {
        const nextDay = new Date(
          `${dateTo}T00:00:00`
        );

        nextDay.setDate(nextDay.getDate() + 1);

        params.set(
          'date_to',
          nextDay.toISOString()
        );
      }

      const data = await apiRequest<AdminTasksPage>(
        `/admin/tasks?${params.toString()}`,
        { signal }
      );

      if (signal?.aborted) {
        return;
      }

      if (offset > 0 && offset >= data.total) {
        setOffset(
          Math.max(
            0,
            Math.floor(
              (data.total - 1) / PAGE_SIZE
            ) * PAGE_SIZE
          )
        );

        return;
      }

      setTasks(data.items);
      setTotal(data.total);
    } catch (err) {
      if (signal?.aborted) {
        return;
      }

      setTasks([]);
      setTotal(0);

      handleError(
        err,
        t("Could not load tasks.")
      );
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, [
    offset,
    search,
    statusFilter,
    userFilter,
    dateFrom,
    dateTo,
    handleError
  ]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    const controller = new AbortController();

    void loadTasks(controller.signal);

    return () => controller.abort();
  }, [loadTasks]);

  const refresh = async () => {
    setSuccess('');

    await Promise.all([loadTasks(), loadStats(), loadUsers()]);
  };

  const applySearch = () => {
    setOffset(0);
    setSearch(searchInput);
  };

  const clearFilters = () => {
    setSearch('');
    setSearchInput('');
    setStatusFilter('all');
    setUserFilter('');
    setDateFrom('');
    setDateTo('');
    setOffset(0);
  };

  const editTask = (task: AdminTask) => {
    setError('');
    setSuccess('');

    setDraft(task);
  };

  const saveTask = async (input: TaskInput) => {
    if (!draft || saving) return;

    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await apiRequest<AdminTask>(`/admin/tasks/${draft.id}`, {
        method: 'PUT',
        body: JSON.stringify(input)
      });

      setDraft(null);

      await loadTasks();
      await loadStats();

      setSuccess(
        t("Task updated.")
      );
    } catch (err) {
      handleError(
        err,
        t("Could not save the task.")
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteTask = async (task: AdminTask) => {
    if (saving) {
      return;
    }

    const confirmed = window.confirm(
      t("Delete the task \"{value}\"?", task.title) + "\n" +
      t("Owner:") + " " + (task.user_email ?? t("None")) + "\n\n" +
      t("This cannot be undone.")
    );

    if (!confirmed) {
      return;
    }

    setSaving(true);
    setError('');
    setSuccess('');

    try {
      await apiRequest<void>(
        `/admin/tasks/${task.id}`,
        {
          method: 'DELETE'
        }
      );

      if (draft?.id === task.id) {
        setDraft(null);
      }

      await loadTasks();
      await loadStats();

      setSuccess(
        t("Task deleted.")
      );
    } catch (err) {
      handleError(
        err,
        t("Could not delete the task.")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-tasks">
      <div className="admin-section-header">
        <div>
          <h2>{t("Manage tasks")}</h2>
          <p>
            {t("View and manage tasks for all Planoriva users.")}
          </p>
        </div>
        <button
          type="button"
          disabled={loading || usersLoading || saving || draft !== null}
          onClick={() => void refresh()}
        >
          {t("Refresh")}
        </button>
      </div>

      {/* STATISTICS */}

      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <span>{t("All tasks")}</span>
          <strong>{stats.total}</strong>
        </div>
        <div className="admin-stat-card pending">
          <span>{t("Pending")}</span>
          <strong>{stats.pending}</strong>
        </div>
        <div className="admin-stat-card completed">
          <span>{t("Completed")}</span>
          <strong>{stats.completed}</strong>
        </div>
      </div>

      {/* MESSAGES */}

      {usersError && (
        <div className="error" role="alert">{usersError}</div>
      )}

      {error && !draft && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="admin-success" role="status">
          {success}
        </div>
      )}

      {/* FILTERS */}

      <fieldset
        className="admin-filters"
        disabled={saving || draft !== null}
        style={{ border: 0, padding: 0, margin: '20px 0' }}
      >
        <div className="admin-search">
          <input
            type="search"
            maxLength={200}
            aria-label={t("Search tasks")}
            placeholder={t("Search tasks or users…")}
            value={searchInput}
            onChange={event =>
              setSearchInput(event.target.value)
            }
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault();
                applySearch();
              }
            }}
          />
          <button
            type="button"
            onClick={applySearch}
          >
            {t("Search")}
          </button>
        </div>
        <select
          aria-label={t("Task status")}
          value={statusFilter}
          onChange={event => {
            setStatusFilter(event.target.value);
            setOffset(0);
          }}
        >
          <option value="all">
            {t("All statuses")}
          </option>
          <option value="pending">
            {t("Pending")}
          </option>
          <option value="completed">
            {t("Completed")}
          </option>
        </select>
        <select
          aria-label={t("Task owner")}
          value={userFilter}
          onChange={event => {
            setUserFilter(event.target.value);
            setOffset(0);
          }}
        >
          <option value="">
            {t("All users")}
          </option>

          {users.map(user => (
            <option
              key={user.id}
              value={user.id}
            >
              {user.first_name} ({user.email})
            </option>
          ))}
        </select>
        <label>
          {t("From date")}

          <input
            type="date"
            value={dateFrom}
            onChange={event => {
              setDateFrom(event.target.value);
              setOffset(0);
            }}
          />
        </label>
        <label>
          {t("To date")}

          <input
            type="date"
            value={dateTo}
            onChange={event => {
              setDateTo(event.target.value);
              setOffset(0);
            }}
          />
        </label>
        <button
          type="button"
          onClick={clearFilters}
        >
          {t("Clear filters")}
        </button>
      </fieldset>

      {/* TASK TABLE */}

      {loading ? (
        <p>{t("Loading tasks…")}</p>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t("Task")}</th>
                <th>{t("Owner")}</th>
                <th>{t("Start")}</th>
                <th>{t("End")}</th>
                <th>Status</th>
                <th>{t("Actions")}</th>
              </tr>
            </thead>
            <tbody>

              {tasks.map(task => (
                <tr key={task.id}>
                  <td>
                    <div className="admin-task-title">
                      <span
                        className="admin-task-color"
                        style={{
                          backgroundColor: task.color
                        }}
                      />
                      <div>
                        <div className="admin-user-name">
                          {task.title}
                        </div>
                        <div className="admin-task-description">
                          {task.description || t("No description")}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="admin-user-name">
                      {task.user_first_name || t("No owner")}
                    </div>
                    <div className="admin-user-email">
                      {task.user_email || '—'}
                    </div>
                  </td>
                  <td>
                    {formatDate(task.start)}
                  </td>
                  <td>
                    {formatDate(task.end)}
                  </td>
                  <td>
                    <span
                      className={
                        task.completed
                          ? 'admin-status active'
                          : 'admin-status inactive'
                      }
                    >
                      {task.completed
                        ? t("Completed")
                        : t("Pending")}
                    </span>
                  </td>
                  <td>
                    <div className="admin-table-actions">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => editTask(task)}
                      >
                        {t("Edit")}
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={saving}
                        onClick={() => void deleteTask(task)}
                      >
                        {t("Delete")}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {tasks.length === 0 && (
                <tr>
                  <td colSpan={6}>
                    {t("No tasks match the selected filters.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Pagination offset={offset} total={total} count={tasks.length}
        disabled={loading || saving} onChange={setOffset} />

      {draft && (
        <TaskEditor
          task={draft}
          saving={saving}
          error={error}
          onSave={saveTask}
          onDelete={() => void deleteTask(draft)}
          onClose={() => {
            setDraft(null);
            setError('');
          }}
        >
          <div className="admin-edit-owner">
            {t("Owner:")} <strong>{draft.user_first_name || t("None")}</strong>
            <div className="admin-user-email">{draft.user_email || '—'}</div>
          </div>
        </TaskEditor>
      )}
    </div>
  );
}

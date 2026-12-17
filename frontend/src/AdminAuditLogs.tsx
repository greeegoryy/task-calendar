import { language, t } from './language';
import { useCallback, useEffect, useState } from 'react';

import { apiRequest, ApiError } from './api';
import Pagination, { PAGE_SIZE } from './Pagination';

type AuditLog = {
  id: string;
  user_id: string | null;
  user_email: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
};

type AuditLogsPage = {
  total: number;
  limit: number;
  offset: number;
  items: AuditLog[];
};

type AdminAuditLogsProps = {
  onSessionExpired: () => void;
};

function formatDate(value: string): string {
  return new Date(value).toLocaleString(language === 'pl' ? 'pl-PL' : 'en-GB', {
    dateStyle: 'short',
    timeStyle: 'medium'
  });
}

const ACTION_LABELS: Record<string, string> = {
  USER_REGISTERED: t("User registration"),
  USER_ACTIVATED: t("Account activation"),
  LOGIN_SUCCESS: t("Successful sign-in"),
  LOGIN_FAILED: t("Failed sign-in"),
  LOGOUT: t("Sign-out"),
  PASSWORD_RESET_REQUESTED: t("Password reset requested"),
  PASSWORD_RESET: t("Password reset"),
  TASK_CREATED: t("Task created"),
  TASK_UPDATED: t("Task edited"),
  TASK_DELETED: t("Task deleted"),
  ADMIN_TASK_UPDATED: t("Task edited by administrator"),
  ADMIN_TASK_DELETED: t("Task deleted by administrator"),
  ADMIN_USER_DELETED: t("Account deleted by administrator"),
  ADMIN_ROLE_GRANTED: t("Administrator access granted"),
  ADMIN_ROLE_REVOKED: t("Administrator access revoked")
};

function actionClass(action: string): string {
  if (
    action.includes('DELETED') ||
    action.includes('FAILED') ||
    action.includes('REVOKED')
  ) {
    return 'admin-audit-action danger';
  }

  if (
    action.includes('CREATED') ||
    action.includes('SUCCESS') ||
    action.includes('GRANTED') ||
    action.includes('ACTIVATED')
  ) {
    return 'admin-audit-action success';
  }

  if (action.includes('UPDATED')) {
    return 'admin-audit-action updated';
  }

  return 'admin-audit-action';
}

export default function AdminAuditLogs({
  onSessionExpired
}: AdminAuditLogsProps) {

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedLog, setSelectedLog] =
    useState<AuditLog | null>(null);

  const [refreshKey, setRefreshKey] = useState(0);

  const loadLogs = useCallback(async (
    signal: AbortSignal
  ) => {

    setLoading(true);
    setError('');

    try {

      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset)
      });

      const data = await apiRequest<AuditLogsPage>(
        `/admin/audit-logs?${params.toString()}`,
        { signal }
      );

      if (signal.aborted) {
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

      setLogs(data.items);
      setTotal(data.total);
    } catch (err) {

      if (signal.aborted) {
        return;
      }

      setLogs([]);
      setTotal(0);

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
      }

      setError(
        t("Could not load the activity log.")
      );
    } finally {

      if (!signal.aborted) {
        setLoading(false);
      }
    }
  }, [offset, onSessionExpired]);

  useEffect(() => {

    const controller = new AbortController();

    void loadLogs(controller.signal);

    return () => controller.abort();
  }, [loadLogs, refreshKey]);

  return (
    <div className="admin-audit-logs">
      <div className="admin-section-header">
        <div>
          <h2>{t("Activity log")}</h2>
          <p>
            {t("Review events and actions by Planoriva users.")}
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() =>
            setRefreshKey(previous => previous + 1)
          }
        >
          {t("Refresh")}
        </button>
      </div>

      {/* STATISTICS */}

      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <span>{t("Recorded events")}</span>
          <strong>{total}</strong>
        </div>
      </div>

      {/* ERROR MESSAGE */}

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      {/* AUDIT LOG TABLE */}

      {loading ? (
        <p>{t("Loading activity log…")}</p>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>{t("Date and time")}</th>
                <th>{t("User")}</th>
                <th>{t("Action")}</th>
                <th>{t("Resource")}</th>
                <th>{t("Details")}</th>
              </tr>
            </thead>
            <tbody>

              {logs.map(log => (
                <tr key={log.id}>
                  <td>
                    {formatDate(log.created_at)}
                  </td>
                  <td>
                    <div className="admin-user-name">
                      {
                        log.user_email ??
                        t("Unknown user")
                      }
                    </div>
                  </td>
                  <td>
                    <span
                      className={actionClass(log.action)}
                    >
                      {
                        ACTION_LABELS[log.action] ??
                        log.action
                      }
                    </span>
                    <div className="admin-audit-code">
                      {log.action}
                    </div>
                  </td>
                  <td>
                    {log.resource_type ?? '—'}
                  </td>
                  <td>
                    <button
                      type="button"
                      onClick={() => setSelectedLog(log)}
                    >
                      {t("Details")}
                    </button>
                  </td>
                </tr>
              ))}

              {logs.length === 0 && (
                <tr>
                  <td colSpan={5}>
                    {t("No events to display.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Pagination offset={offset} total={total} count={logs.length}
        disabled={loading} onChange={setOffset} />

      {selectedLog && (
        <div
          className="overlay"
          onMouseDown={event => {

            if (event.target === event.currentTarget) {
              setSelectedLog(null);
            }
          }}
        >
          <section
            className="modal admin-audit-modal"
            role="dialog"
            aria-modal="true"
            aria-label={t("Event details")}
          >
            <div className="modalhead">
              <h2>{t("Event details")}</h2>
              <button
                type="button"
                className="close"
                aria-label={t("Close")}
                onClick={() => setSelectedLog(null)}
              >
                ×
              </button>
            </div>
            <div className="admin-audit-details">
              <div>
                <strong>{t("Event ID")}</strong>
                <span>
                  {selectedLog.id}
                </span>
              </div>
              <div>
                <strong>{t("Date and time")}</strong>
                <span>
                  {formatDate(selectedLog.created_at)}
                </span>
              </div>
              <div>
                <strong>{t("User")}</strong>
                <span>
                  {selectedLog.user_email ?? '—'}
                </span>
              </div>
              <div>
                <strong>{t("User ID")}</strong>
                <span>
                  {selectedLog.user_id ?? '—'}
                </span>
              </div>
              <div>
                <strong>{t("Action")}</strong>
                <span>
                  {selectedLog.action}
                </span>
              </div>
              <div>
                <strong>{t("Resource type")}</strong>
                <span>
                  {selectedLog.resource_type ?? '—'}
                </span>
              </div>
              <div>
                <strong>{t("Resource ID")}</strong>
                <span>
                  {selectedLog.resource_id ?? '—'}
                </span>
              </div>
            </div>
            <h3>{t("Additional information")}</h3>
            <pre className="admin-audit-json">

              {selectedLog.details
                ? JSON.stringify(
                    selectedLog.details,
                    null,
                    2
                  )
                : t("No additional information.")}
            </pre>
            <div className="actions">
              <span />
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
              >
                {t("Close")}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );

}

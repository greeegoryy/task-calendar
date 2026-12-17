import { language, t } from './language';
import { useCallback, useEffect, useRef, useState } from 'react';

import { apiRequest, ApiError } from './api';

import AdminTasks from './AdminTasks';
import AdminAuditLogs from './AdminAuditLogs';

import './admin.css';

type AdminUser = {
  id: string;
  first_name: string;
  email: string;
  is_active: boolean;
  is_admin: boolean;
  created_at: string;
};

type AdminPanelProps = {
  currentUserId: string;
  onSessionExpired: () => void;
};

type AdminTab = 'users' | 'tasks' | 'audit';

const TABS: {
  id: AdminTab;
  label: string;
}[] = [
  {
    id: 'users',
    label: t("Users")
  },
  {
    id: 'tasks',
    label: t("Tasks")
  },
  {
    id: 'audit',
    label: t("Activity log")
  }
];

export default function AdminPanel({
  currentUserId,
  onSessionExpired
}: AdminPanelProps) {

  const [activeTab, setActiveTab] =
    useState<AdminTab>('users');

  const [users, setUsers] =
    useState<AdminUser[]>([]);

  const [loading, setLoading] =
    useState(false);

  const [usersLoaded, setUsersLoaded] = useState(false);
  const [usersError, setUsersError] = useState('');
  const usersRequestInFlight = useRef(false);

  const [savingId, setSavingId] =
    useState<string | null>(null);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [accessRevoked, setAccessRevoked] =
    useState(false);

  const loadUsers = useCallback(async () => {

    if (usersRequestInFlight.current) return;

    usersRequestInFlight.current = true;
    setLoading(true);
    setUsersError('');

    try {
      setUsers(await apiRequest<AdminUser[]>('/admin/users'));
      setUsersLoaded(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
      } else if (err instanceof ApiError && err.status === 403) {
        setError(t("You don't have administrator access."));
        setAccessRevoked(true);
      } else {
        setUsersError(t("Could not load users."));
      }
    } finally {
      usersRequestInFlight.current = false;
      setLoading(false);
    }
  }, [onSessionExpired]);

  useEffect(() => {
    if (activeTab !== 'audit' && !usersLoaded && !accessRevoked) {
      void loadUsers();
    }
  }, [activeTab, usersLoaded, accessRevoked, loadUsers]);

  const changeRole = async (target: AdminUser) => {

    if (savingId !== null || accessRevoked) {
      return;
    }

    const newRole = !target.is_admin;

    const confirmed = window.confirm(
      newRole
        ? t("Grant administrator access to {value}?", target.email)
        : t("Revoke administrator access for {value}?", target.email)
    );

    if (!confirmed) {
      return;
    }

    setSavingId(target.id);
    setError('');
    setSuccess('');

    try {

      const updatedUser = await apiRequest<AdminUser>(
        `/admin/users/${target.id}/role`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            is_admin: newRole
          })
        }
      );

      setUsers(previous =>
        previous.map(user =>
          user.id === updatedUser.id
            ? updatedUser
            : user
        )
      );

      if (
        updatedUser.id === currentUserId &&
        !updatedUser.is_admin
      ) {

        setAccessRevoked(true);

        setError(
          t("Your administrator access has been revoked. Return to the calendar.")
        );

        return;
      }

      setSuccess(
        newRole
          ? t("Granted administrator access to {value}", target.email)
          : t("Revoked administrator access for {value}", target.email)
      );
    } catch (err) {

      if (err instanceof ApiError) {

        if (err.status === 401) {
          onSessionExpired();
          return;
        }

        if (err.status === 403) {

          setAccessRevoked(true);

          setError(
            t("You don't have administrator access.")
          );

          return;
        }

        if (err.status === 409) {

          setError(
            t("You cannot revoke the last active administrator's access.")
          );

          return;
        }

        if (err.status === 400) {

          setError(
            t("You cannot grant administrator access to an inactive user.")
          );

          return;
        }

        if (err.status === 404) {

          setError(
            t("This user no longer exists.")
          );

          return;
        }
      }

      setError(
        t("Could not change user permissions.")
      );
    } finally {

      setSavingId(null);
    }
  };

  const removeUser = async (target: AdminUser) => {
    if (savingId !== null || accessRevoked || target.is_admin) {
      return;
    }

    if (!window.confirm(t("Permanently delete the account for {value} and all its tasks?", target.email))) {
      return;
    }

    setSavingId(target.id);
    setError('');
    setSuccess('');

    try {
      await apiRequest<void>(`/admin/users/${target.id}`, { method: 'DELETE' });
      setUsers(previous => previous.filter(user => user.id !== target.id));
      setSuccess(t("Deleted the account for {value}.", target.email));
    } catch (err) {
      const status = err instanceof ApiError ? err.status : undefined;
      if (status === 401) {
        onSessionExpired();
      } else if (status === 403) {
        setAccessRevoked(true);
        setError(t("You don't have administrator access."));
      } else if (status === 409) {
        setError(t("Revoke administrator access before deleting this account."));
        await loadUsers();
      } else if (status === 404) {
        setUsers(previous => previous.filter(user => user.id !== target.id));
        setError(t("This account no longer exists."));
      } else {
        setError(t("Could not delete the account."));
      }
    } finally {
      setSavingId(null);
    }
  };

  const changeTab = (tab: AdminTab) => {

    setError('');
    setSuccess('');
    setActiveTab(tab);
  };

  const activeUsers = users.filter(
    user => user.is_active
  ).length;

  const administrators = users.filter(
    user => user.is_active && user.is_admin
  ).length;

  return (
    <div className="shell admin-panel">
      <header>
        <div>
          <div className="eyebrow">
            PLANORIVA
          </div>
          <h1>{t("Admin panel")}</h1>
          <p>
            {t("Manage users, tasks and activity logs.")}
          </p>
        </div>
      </header>

      {accessRevoked ? (
        <main className="admin-content">
          <div className="error" role="alert">

            {error || t("You don't have administrator access.")}
          </div>
        </main>
      ) : (
        <>

          {/* ADMIN NAVIGATION */}

          <nav
            className="admin-tabs"
            aria-label={t("Admin panel")}
          >

            {TABS.map(tab => (
              <button
                key={tab.id}
                type="button"
                aria-pressed={activeTab === tab.id}
                disabled={savingId !== null}
                className={
                  activeTab === tab.id
                    ? 'admin-tab selected'
                    : 'admin-tab'
                }
                onClick={() => changeTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </nav>
          <main className="admin-content">

            {/* USERS TAB */}

            {activeTab === 'users' && (
              <div className="admin-users">
                <div className="admin-section-header">
                  <div>
                    <h2>{t("Manage users")}</h2>
                    <p>
                      {t("Manage Planoriva accounts and permissions.")}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={loading || savingId !== null}
                    onClick={() => {
                      setSuccess('');
                      setError('');
                      void loadUsers();
                    }}
                  >
                    {t("Refresh")}
                  </button>
                </div>

                {/* USER STATISTICS */}

                <div className="admin-stats-grid">
                  <div className="admin-stat-card">
                    <span>
                      {t("All users")}
                    </span>
                    <strong>
                      {users.length}
                    </strong>
                  </div>
                  <div className="admin-stat-card completed">
                    <span>
                      {t("Active accounts")}
                    </span>
                    <strong>
                      {activeUsers}
                    </strong>
                  </div>
                  <div className="admin-stat-card">
                    <span>
                      {t("Administrators")}
                    </span>
                    <strong>
                      {administrators}
                    </strong>
                  </div>
                </div>

                {(error || usersError) && (
                  <div className="error" role="alert">
                    {error || usersError}
                  </div>
                )}

                {success && (
                  <div
                    className="admin-success"
                    role="status"
                  >
                    {success}
                  </div>
                )}

                {/* USERS TABLE */}

                {loading ? (
                  <p>{t("Loading users…")}</p>
                ) : (
                  <div className="admin-table-wrapper">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>{t("User")}</th>
                          <th>Status</th>
                          <th>{t("Role")}</th>
                          <th>{t("Registered on")}</th>
                          <th>{t("Actions")}</th>
                        </tr>
                      </thead>
                      <tbody>

                        {users.map(user => (
                          <tr key={user.id}>
                            <td>
                              <div className="admin-user-name">

                                {user.first_name}

                                {user.id === currentUserId && (
                                  <span className="admin-self">
                                    {t("You")}
                                  </span>
                                )}
                              </div>
                              <div className="admin-user-email">
                                {user.email}
                              </div>
                            </td>
                            <td>
                              <span
                                className={
                                  user.is_active
                                    ? 'admin-status active'
                                    : 'admin-status inactive'
                                }
                              >
                                {
                                  user.is_active
                                    ? t("Active")
                                    : t("Inactive")
                                }
                              </span>
                            </td>
                            <td>
                              <span
                                className={
                                  user.is_admin
                                    ? 'admin-role administrator'
                                    : 'admin-role'
                                }
                              >
                                {
                                  user.is_admin
                                    ? 'Administrator'
                                    : t("User")
                                }
                              </span>
                            </td>
                            <td>

                              {new Date(
                                user.created_at
                              ).toLocaleString(language === 'pl' ? 'pl-PL' : 'en-GB', {
                                dateStyle: 'short',
                                timeStyle: 'short'
                              })}
                            </td>
                            <td>
                              <div className="admin-table-actions" aria-busy={savingId === user.id}>
                                <button
                                  type="button"
                                  className={user.is_admin ? 'danger' : 'primary'}
                                  disabled={savingId !== null || (!user.is_active && !user.is_admin)}
                                  onClick={() => void changeRole(user)}
                                >
                                  {user.is_admin ? t("Revoke admin") : t("Grant admin")}
                                </button>

                                {!user.is_admin && (
                                  <button
                                    type="button"
                                    className="danger"
                                    disabled={savingId !== null}
                                    onClick={() => void removeUser(user)}
                                  >
                                    {t("Delete account")}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}

                        {users.length === 0 && (
                          <tr>
                            <td colSpan={5}>
                              {t("No users.")}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TASKS TAB */}

            {activeTab === 'tasks' && (
              <AdminTasks
                users={users}
                usersLoading={loading || savingId !== null}
                usersError={usersError}
                loadUsers={loadUsers}
                onSessionExpired={onSessionExpired}
              />
            )}

            {/* AUDIT LOGS TAB */}

            {activeTab === 'audit' && (
              <AdminAuditLogs
                onSessionExpired={onSessionExpired}
              />
            )}
          </main>
        </>
      )}
    </div>
  );

}

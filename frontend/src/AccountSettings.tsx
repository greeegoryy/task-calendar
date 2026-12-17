import { t } from './language';
import { useState, type FormEvent } from 'react';

import { apiRequest, ApiError } from './api';

type AccountSettingsProps = {
  email: string;
  isAdmin: boolean;
  onAccountDeleted: () => void;
  onSessionExpired: () => void;
};

export default function AccountSettings({
  email,
  isAdmin,
  onAccountDeleted,
  onSessionExpired
}: AccountSettingsProps) {
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');

    try {
      await apiRequest<void>('/auth/me', {
        method: 'DELETE',
        body: JSON.stringify({ password })
      });
      onAccountDeleted();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
      } else if (err instanceof ApiError && err.status === 409) {
        setError(t("Give another active user administrator access before deleting your account."));
      } else {
        setError(err instanceof ApiError && err.status === 403
          ? t("We couldn't verify your password. Check it and try again.")
          : t("We couldn't delete your account. Please try again."));
      }
    } finally {
      setPassword('');
      setSaving(false);
    }
  }

  return (
    <div className="shell">
      <main>
        <h1>{t("Account settings")}</h1>
        <p>{email}</p>
        <p>{t("Deleting your account permanently removes your tasks and signs you out on all devices.")}</p>
        {isAdmin && (
          <p>{t("If you are the only active administrator, grant another user administrator access first.")}</p>
        )}
        {confirming ? (
          <form onSubmit={deleteAccount} className="account-delete-form">
            <label>
              {t("Enter your current password to confirm deletion")}
              <input
                type="password"
                autoComplete="current-password"
                maxLength={128}
                value={password}
                onChange={event => setPassword(event.target.value)}
                required
                disabled={saving}
              />
            </label>
            {error && <div className="error" role="alert">{error}</div>}
            <div className="actions">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setConfirming(false);
                  setPassword('');
                  setError('');
                }}
              >
                {t("Cancel")}
              </button>
              <button className="danger" type="submit" disabled={saving}>
                {saving ? t("Deleting…") : t("Permanently delete account")}
              </button>
            </div>
          </form>
        ) : (
          <button className="danger" type="button" onClick={() => setConfirming(true)}>
            {t("Delete account")}
          </button>
        )}
      </main>
    </div>
  );
}

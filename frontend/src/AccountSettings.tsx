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
        setError('Przed usunięciem konta nadaj uprawnienia administratora innemu aktywnemu użytkownikowi.');
      } else {
        setError(err instanceof ApiError && err.status === 403
          ? 'Nie udało się potwierdzić hasła. Sprawdź hasło i spróbuj ponownie.'
          : 'Nie udało się usunąć konta. Spróbuj ponownie.');
      }
    } finally {
      setPassword('');
      setSaving(false);
    }
  }

  return (
    <div className="shell">
      <main>
        <h1>Ustawienia konta</h1>
        <p>{email}</p>
        <p>Usunięcie konta trwale usuwa Twoje zadania i kończy wszystkie sesje.</p>
        {isAdmin && (
          <p>Jeśli jesteś jedynym aktywnym administratorem, przed usunięciem konta przekaż uprawnienia innemu użytkownikowi.</p>
        )}
        {confirming ? (
          <form onSubmit={deleteAccount} className="account-delete-form">
            <label>
              Potwierdź usunięcie aktualnym hasłem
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
                Anuluj
              </button>
              <button className="danger" type="submit" disabled={saving}>
                {saving ? 'Usuwanie…' : 'Trwale usuń konto'}
              </button>
            </div>
          </form>
        ) : (
          <button className="danger" type="button" onClick={() => setConfirming(true)}>
            Usuń konto
          </button>
        )}
      </main>
    </div>
  );
}

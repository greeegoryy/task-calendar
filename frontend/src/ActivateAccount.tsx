
import { useState } from 'react';

import { apiRequest, ApiError, iosActivationToken } from './api';

type ActivateAccountProps = {
  onBackToLogin?: () => void;
};

export default function ActivateAccount({ onBackToLogin }: ActivateAccountProps) {
  const [activationLink, setActivationLink] = useState('');
  const token = onBackToLogin
    ? iosActivationToken(activationLink)
    : new URLSearchParams(window.location.search).get('token');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function activate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!token) {
      setError('Wklej prawidłowy link aktywacyjny z wiadomości DailyFlow.');
      return;
    }

    if (password.length < 12 || password.length > 128) {
      setError('Hasło musi mieć od 12 do 128 znaków.');
      return;
    }

    if (password !== confirmPassword) {
      setError('Hasła nie są identyczne.');
      return;
    }

    setLoading(true);

    try {
      await apiRequest('/auth/activate', {
        method: 'POST',
        body: JSON.stringify({ token, password })
      });

      setActivationLink('');
      setSuccess(true);
      setPassword('');
      setConfirmPassword('');

      if (!onBackToLogin) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 400
          ? 'Link aktywacyjny jest nieprawidłowy lub wygasł.'
          : 'Nie udało się aktywować konta. Spróbuj ponownie.'
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="shell">
      <header>
        <div>
          <span className="eyebrow">DAILYFLOW</span>
          <h1>Aktywacja konta</h1>
          <p>Ustaw hasło, aby aktywować swoje konto.</p>
        </div>
      </header>

      <main>
        {success ? (
          <section>
            <h2>Konto zostało aktywowane!</h2>
            <p>Możesz teraz przejść do DailyFlow.</p>
            {onBackToLogin ? (
              <button type="button" onClick={onBackToLogin}>Wróć do logowania</button>
            ) : (
              <a href="/">Przejdź do kalendarza</a>
            )}
          </section>
        ) : (
          <form onSubmit={activate}>
            {onBackToLogin && (
              <label>
                Link aktywacyjny z wiadomości e-mail
                <input
                  type="url"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  value={activationLink}
                  onChange={event => setActivationLink(event.target.value)}
                />
              </label>
            )}

            {!onBackToLogin && !token && (
              <div className="error" role="alert">
                Brakuje tokenu aktywacyjnego.
              </div>
            )}

            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}

            <label>
              Hasło
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={password}
                onChange={(event) =>
                  setPassword(event.target.value)
                }
              />
            </label>

            <label>
              Potwierdź hasło
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={confirmPassword}
                onChange={(event) =>
                  setConfirmPassword(event.target.value)
                }
              />
            </label>

            <button
              className="primary"
              type="submit"
              disabled={loading || (!onBackToLogin && !token)}
            >
              {loading
                ? 'Aktywowanie...'
                : 'Aktywuj konto'}
            </button>
            {onBackToLogin && (
              <button type="button" onClick={onBackToLogin}>Wróć do logowania</button>
            )}
          </form>
        )}
      </main>
    </div>
  );
}

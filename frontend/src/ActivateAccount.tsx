import ThemeButton from './ThemeButton';
import { t } from './language';

import { useState } from 'react';

import { apiRequest, ApiError, iosActivationToken } from './api';

type ActivateAccountProps = {
  reset?: boolean;
  onBackToLogin?: () => void;
};

export default function ActivateAccount({ onBackToLogin, reset = false }: ActivateAccountProps) {
  const [activationLink, setActivationLink] = useState('');
  const token = onBackToLogin
    ? iosActivationToken(activationLink)
    : new URLSearchParams(reset ? window.location.hash.slice(1) : window.location.search).get('token');

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function activate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');

    if (!token) {
      setError(t("Paste a valid activation link from your Planoriva email."));
      return;
    }

    if (password.length < 12 || password.length > 128) {
      setError(t("Your password must be between 12 and 128 characters."));
      return;
    }

    if (password !== confirmPassword) {
      setError(t("Passwords do not match."));
      return;
    }

    setLoading(true);

    try {
      await apiRequest(reset ? '/auth/reset' : '/auth/activate', {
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
          ? reset ? t("This reset link is invalid or has expired.") : t("This activation link is invalid or has expired.")
          : reset ? t("Could not submit the form.") : t("We couldn't activate your account. Please try again.")
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="shell">
      <header>
        <div>
          <span className="eyebrow">PLANORIVA</span>
          <h1>{reset ? t("Password reset") : t("Account activation")}</h1>
          <p>{reset ? t("Choose a new password of at least 12 characters.") : t("Set a password to activate your account.")}</p>
        </div>
        <ThemeButton />
      </header>

      <main>
        {success ? (
          <section>
            <h2>{reset ? t("Your password has been changed.") : t("Your account is active!")}</h2>
            <p>{t("You can now sign in to Planoriva.")}</p>
            {onBackToLogin ? (
              <button type="button" onClick={onBackToLogin}>{t("Back to sign in")}</button>
            ) : (
              <a href="/">{reset ? t("Back to sign in") : t("Go to calendar")}</a>
            )}
          </section>
        ) : (
          <form onSubmit={activate}>
            {onBackToLogin && (
              <label>
                {t("Activation link from your email")}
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
                {reset ? t("This reset link is invalid or has expired.") : t("The activation token is missing.")}
              </div>
            )}

            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}

            <label>
              {t("Password")}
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
              {t("Confirm password")}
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
                ? reset ? t("Saving…") : t("Activating…")
                : reset ? t("Save new password") : t("Activate account")}
            </button>
            {onBackToLogin && (
              <button type="button" onClick={onBackToLogin}>{t("Back to sign in")}</button>
            )}
          </form>
        )}
      </main>
    </div>
  );
}

import { useState, type FormEvent } from 'react';
import { apiRequest, ApiError } from './api';
import AuthLayout from './AuthLayout';
import { t } from './language';

export default function Recover({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');
    setBusy(true);
    setError('');
    try {
      await apiRequest('/auth/recover', { method: 'POST', body: JSON.stringify({ email }) });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429
        ? t("Too many attempts. Try again in 15 minutes.") : t("Could not submit the form."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="auth-card-header" role="status">
        <h2>{sent ? t("Check your inbox") : t("Recover access")}</h2>
        <p>{sent ? t("If the account exists, we’ll email you a link.")
          : t("We’ll send a password reset link or a new activation link if your account isn’t active yet.")}</p>
      </div>
      {!sent && (
        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="recover-email">{t("Email address")}</label>
          <input id="recover-email" name="email" type="email" autoComplete="email" required />
          {error && <div role="alert" className="error">{error}</div>}
          <button type="submit" className="auth-submit" disabled={busy}>
            {busy ? t("Sending…") : t("Send link")}
          </button>
        </form>
      )}
      <div className="auth-switch"><button type="button" onClick={onBack}>{t("Back to sign in")}</button></div>
    </AuthLayout>
  );
}

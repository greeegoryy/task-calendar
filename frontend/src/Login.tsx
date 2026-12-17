import { t } from './language';
import { useState, type FormEvent } from 'react';
import AuthLayout from './AuthLayout';

import { apiRequest, ApiError } from './api';

type LoginProps = {
  onLoginSuccess: () => void;
  onRegisterClick: () => void;
  onRecover: () => void;
  onActivateClick?: () => void;
};

export default function Login({
  onLoginSuccess,
  onRegisterClick,
  onRecover,
  onActivateClick
}: LoginProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });

      setPassword('');
      onLoginSuccess();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError(t("Too many attempts. Try again in 15 minutes."));
        } else if (err.status === 401) {
          setError(t("Incorrect email or password."));
        } else if (err.status === 403) {
          setError(t("The request was rejected."));
        } else {
          setError(t("Could not sign in. Please try again."));
        }
      } else {
        setError(t("Could not connect to the server."));
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card-header">
        <h2>{t("Sign in to Planoriva")}</h2>
        <p>{t("Return to your calendar.")}</p>
      </div>

      <form onSubmit={handleSubmit} className="auth-form">
        <label htmlFor="login-email">{t("Email address")}</label>
        <input
          id="login-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={event => setEmail(event.target.value)}
          placeholder="anna@example.com"
        />

        <label htmlFor="login-password">{t("Password")}</label>
        <input
          id="login-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={event => setPassword(event.target.value)}
          placeholder={t("Enter your password")}
        />

        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}

        <button
          className="auth-submit"
          type="submit"
          disabled={loading}
        >
          {loading ? t("Signing in…") : t("Sign in")}
        </button>
      </form>
      <div className="auth-switch recovery-link">
        <button type="button" onClick={onRecover}>{t("Forgot your password or need an activation link?")}</button>
      </div>
      <a className="demo-link" href="/demo">{t("Try the demo without an account")}</a>

      <div className="auth-switch">
        {t("New to Planoriva?")}
        <button type="button" onClick={onRegisterClick}>
          {t("Create account")}
        </button>
      </div>
      {onActivateClick && (
        <div className="auth-switch">
          <button type="button" onClick={onActivateClick}>{t("I have an activation link")}</button>
        </div>
      )}
    </AuthLayout>
  );
}

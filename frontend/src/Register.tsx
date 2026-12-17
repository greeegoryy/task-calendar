import { t } from './language';
import { useState, type FormEvent } from 'react';
import AuthLayout from './AuthLayout';

import { apiRequest, ApiError } from './api';

type RegisterProps = {
  onLoginClick: () => void;
  onRecover: () => void;
  onActivateClick?: () => void;
};

export default function Register({
  onLoginClick,
  onRecover,
  onActivateClick
}: RegisterProps) {
  const [firstName, setFirstName] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    setLoading(true);
    setError('');

    try {
      await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          first_name: firstName.trim(),
          email: email.trim()
        })
      });

      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 429) {
          setError(t("Too many attempts. Try again in 15 minutes."));
        } else if (err.status === 403) {
          setError(t("The request was rejected."));
        } else if (err.status === 422) {
          setError(t("Check the information you entered."));
        } else {
          setError(t("Could not submit the form."));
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
      {success ? (
        <div className="auth-success">
          <div className="auth-success-icon">✓</div>
          <h2>{t("Check your inbox")}</h2>
          <p>
            {t("If your address is eligible, you'll receive an email with an activation link.")}
          </p>
          <p>
            {onActivateClick
              ? t("Copy the link from the email and paste it into the activation form.")
              : t("Follow the link to set your password.")}
          </p>
          <button
            className="auth-submit"
            type="button"
            onClick={onActivateClick ?? onLoginClick}
          >
            {onActivateClick ? t("Open activation form") : t("Back to sign in")}
          </button>
          <div className="auth-switch">
            <button type="button" onClick={onRecover}>{t("Resend activation link")}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="auth-card-header">
            <h2>{t("Create your Planoriva account")}</h2>
            <p>{t("We'll email you a link to set your password. The link expires in 24 hours.")}</p>
          </div>

          <form
            onSubmit={handleSubmit}
            className="auth-form"
          >
            <label htmlFor="register-name">{t("First name")}</label>
            <input
              id="register-name"
              type="text"
              autoComplete="given-name"
              required
              maxLength={100}
              value={firstName}
              onChange={event =>
                setFirstName(event.target.value)
              }
              placeholder={t("Your first name")}
            />

            <label htmlFor="register-email">
              {t("Email address")}
            </label>
            <input
              id="register-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={event =>
                setEmail(event.target.value)
              }
              placeholder="anna@example.com"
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
              {loading
                ? t("Sending…")
                : t("Create account")}
            </button>
          </form>

          <div className="auth-switch">
            {t("Already have an account?")}
            <button
              type="button"
              onClick={onLoginClick}
            >
              {t("Sign in")}
            </button>
          </div>
        </>
      )}
    </AuthLayout>
  );
}

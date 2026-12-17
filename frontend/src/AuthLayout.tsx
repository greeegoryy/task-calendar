import ThemeButton from './ThemeButton';
import { t } from './language';
import type { ReactNode } from 'react';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <aside className="auth-hero">
        <div className="auth-brand">
          <img src="/planoriva-icon.png" alt="" width="46" height="46" />
          Planoriva
        </div>
        <div className="auth-hero-content">
          <h1>{t("Your day")}<br />{t("in one place.")}</h1>
          <p>{t("Add tasks to your calendar, drag them to a new time and check them off as you go.")}</p>
          <div className="auth-preview" aria-hidden="true">
            <strong>{t("Today's plan")}</strong>
            <div><time>08:30</time><s>{t("Morning walk")}</s><span>✓</span></div>
            <div><time>10:00</time>{t("Team meeting")}</div>
            <div><time>17:30</time>{t("Swim practice")}</div>
          </div>
        </div>
      </aside>
      <main className="auth-content">
        <ThemeButton />
        <div className="auth-mobile-brand">Planoriva</div>
        <section className="auth-card">{children}</section>
      </main>
    </div>
  );
}

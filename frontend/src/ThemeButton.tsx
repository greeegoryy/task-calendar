import { useState } from 'react';
import { t } from './language';

const root = document.documentElement;
const preference = window.matchMedia('(prefers-color-scheme: dark)');
let theme = preference.matches ? 'dark' : 'light';
try {
  const saved = localStorage.getItem('theme');
  if (saved === 'dark' || saved === 'light') theme = saved;
} catch { /* Storage is optional in private browsing. */ }
root.dataset.theme = theme;

export default function ThemeButton() {
  const [dark, setDark] = useState(root.dataset.theme === 'dark');
  const label = dark ? t("Light mode") : t("Dark mode");
  return (
    <button className="theme-button" type="button" aria-label={label} title={label} onClick={() => {
      const next = dark ? 'light' : 'dark';
      root.dataset.theme = next;
      setDark(!dark);
      try { localStorage.setItem('theme', next); } catch { /* Keep it for this visit. */ }
    }}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {dark ? <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" /></> :
          <path d="M20.5 14a9 9 0 0 1-10.6-11 9.2 9.2 0 1 0 10.6 11Z" />}
      </svg>
    </button>
  );
}

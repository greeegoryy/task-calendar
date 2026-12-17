import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { isIOS } from './api';
import { initLanguage } from './language';
import './style.css';

if (isIOS) {
  document.documentElement.classList.add('capacitor-ios');
  document.querySelector('meta[name="viewport"]')
    ?.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
}

// A tab opened before a rollout may still reference an old calendar or admin chunk.
window.addEventListener('vite:preloadError', event => {
  if (!navigator.onLine || isIOS) return;
  try {
    const key = 'planoriva-last-reload';
    if (Date.now() - Number(sessionStorage.getItem(key)) < 60000) return;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    return;
  }
  event.preventDefault();
  window.location.reload();
});

void initLanguage().then(() => {
  createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
});

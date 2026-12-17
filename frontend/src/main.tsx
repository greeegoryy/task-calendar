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

void initLanguage().then(() => {
  createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>);
});

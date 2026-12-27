import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { openOnChats } from './lib/router';
import './styles.css';
import './features/chat/chat.css';
import { initPwa } from './lib/pwa';
import { STORAGE_KEYS } from './lib/storageKeys'; // also migrates the old LegendLink storage keys

// Firebase is no longer initialised eagerly here: `services/adapter.ts` loads
// IBM Bob's Firebase adapter on demand when credentials are configured, so the
// app also runs (in demo mode) without a `.env.local`.

// Apply saved appearance before first paint to avoid a theme flash.
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.settings) ?? 'null') as { appearance?: { theme?: string; accent?: string; reduceMotion?: boolean; largeText?: boolean } } | null;
  const a = saved?.appearance;
  if (a) {
    const root = document.documentElement;
    if (a.theme) root.dataset.theme = a.theme;
    if (a.accent) root.dataset.accent = a.accent;
    root.dataset.motion = a.reduceMotion ? 'reduced' : 'full';
    root.dataset.text = a.largeText ? 'large' : 'standard';
  }
} catch { /* storage unavailable */ }

initPwa();
openOnChats();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
);

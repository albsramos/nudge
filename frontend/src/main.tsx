import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startReminderClock } from '@/features/notes';
import './index.css';
import { App } from './app/App';
import { watchForUpdates } from './app/watchForUpdates';

// Runs once at startup, outside React: the offline-capable service worker (with its update toast) and the
// in-app reminder clock.
watchForUpdates();
startReminderClock();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

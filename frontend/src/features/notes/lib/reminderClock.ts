// Shows due reminders while the app is open (and catches up on missed local ones when it opens), and hands
// in-app reminders to the server once push works. Started once from the app entry; push reminders are
// delivered by the server and the service worker.
import { showNotification } from '@/shared/lib/push';
import { serverBaseUrl } from '@/shared/lib/settings';
import { notesStore, updateNote } from '../api/notesStore';
import { canPush, cancel, deliver } from '../api/remindersApi';
import { dueReminders, notificationText, pendingLocalReminders } from '../domain/note';

const intervalMs = 10_000;
let lastCheck = new Date();
let isStarted = false;

export function checkReminders(now = new Date()) {
  const due = dueReminders(notesStore.get(), now, lastCheck);
  lastCheck = now;
  for (const { note, reminder, isStale } of due) {
    updateNote(note.id, (n) => ({ ...n, reminders: n.reminders.map((r) => (r.id === reminder.id ? { ...r, isDone: true } : r)) }));
    if (isStale) continue;
    const { title, body } = notificationText(note, reminder);
    // The push notification is tagged with the server id, so if both arrive the user sees one.
    void showNotification({ title, body, tag: reminder.serverId ?? reminder.id, url: `${import.meta.env.BASE_URL}?note=${note.id}` });
  }
}

/** How often to retry handing reminders over while the server is unreachable. A new server URL retries at once. */
const handOverRetryMs = 5 * 60_000;
let lastHandOver = { at: 0, server: '' };
let isHandingOver = false;

/** Moves in-app reminders still ahead to the server, so they arrive with the app closed. Quiet: retries later. */
export async function handOverReminders(now = new Date()): Promise<void> {
  if (isHandingOver || !canPush()) return;
  const server = serverBaseUrl();
  if (server === lastHandOver.server && now.getTime() - lastHandOver.at < handOverRetryMs) return;
  lastHandOver = { at: now.getTime(), server };
  isHandingOver = true;
  try {
    for (const { note, reminder } of pendingLocalReminders(notesStore.get(), now)) {
      const delivery = await deliver(note, reminder);
      if (delivery.delivery !== 'push') return; // Unreachable: the next try comes later.
      const pushed = { ...reminder, ...delivery };
      const isStillThere = notesStore.get().some((n) => n.id === note.id && n.reminders.some((r) => r.id === reminder.id && r.delivery === 'local'));
      // Removed (or the note deleted) while the server was being asked: take it back off the server.
      if (!isStillThere) await cancel(pushed);
      else updateNote(note.id, (n) => ({ ...n, reminders: n.reminders.map((r) => (r.id === reminder.id ? { ...r, ...delivery } : r)) }));
    }
  } finally {
    isHandingOver = false;
  }
}

function tick() {
  checkReminders();
  void handOverReminders();
}

export function startReminderClock() {
  if (isStarted || typeof window === 'undefined') return;
  isStarted = true;
  tick();
  window.setInterval(tick, intervalMs);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });
}

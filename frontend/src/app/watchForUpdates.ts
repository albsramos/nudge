// New versions of the app: the service worker downloads one in the background and waits. A toast offers to
// switch to it, so an update never reloads the page under your fingers (mid-recording, mid-note).
import { registerSW } from 'virtual:pwa-register';
import { toast } from '@/shared/ui/Toaster/toast';

/** An installed app can stay open for days, so it also looks for a new version on its own. */
const checkEveryMs = 30 * 60_000;

export function watchForUpdates() {
  /** Hands over to the new version, then reloads into it. */
  function refresh() {
    // A page the old version never controlled (the very first visit) already runs beside the new version,
    // which took over at once: just reload. Otherwise the plugin tells the waiting version to take over and
    // reloads when it has.
    if (navigator.serviceWorker.controller) void update();
    else window.location.reload();
  }

  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      toast('A new version of Nudge is ready', {
        id: 'app-update',
        duration: Infinity,
        action: { label: 'Refresh', onClick: refresh },
      });
    },
    onRegisteredSW(_url, registered) {
      if (!registered) return;
      const check = () => {
        if (navigator.onLine) void registered.update().catch(() => {});
      };
      setInterval(check, checkEveryMs);
      // Coming back to the app (unlocking the phone, switching back) is when a new version is most useful.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check();
      });
    },
  });
}

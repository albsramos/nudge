import { http, HttpResponse } from 'msw';
import { getGetPushPublicKeyMockHandler } from '@/shared/api/generated/push/push.msw';
import { getCreateReminderMockHandler } from '@/shared/api/generated/reminders/reminders.msw';
import { server } from '@/test/setup';
import type { Note } from '../domain/note';

const inAnHour = () => new Date(Date.now() + 60 * 60_000).toISOString();

function note(): Note {
  return {
    id: 'n1',
    text: 'water the plants at 9pm',
    title: 'Water the plants',
    body: '',
    tags: [],
    createdAt: new Date().toISOString(),
    isAiProcessed: false,
    reminders: [{ id: 'r1', at: inAnHour(), label: '', delivery: 'local', isDone: false }],
  };
}

/** A phone where push works: notifications allowed, a service worker that can subscribe. */
function stubPush() {
  vi.stubGlobal('Notification', { permission: 'granted' });
  vi.stubGlobal('PushManager', function PushManager() {});
  const subscription = {
    options: { applicationServerKey: null },
    toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }),
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe: async () => subscription } }) },
  });
}

/** Fresh modules: the clock remembers when it last tried. */
async function load(serverUrl: string) {
  vi.resetModules();
  const settings = await import('@/shared/lib/settings');
  settings.updateSettings({ serverUrl, apiKey: '' });
  const { notesStore } = await import('../api/notesStore');
  notesStore.set([note()]);
  const clock = await import('./reminderClock');
  return { notesStore, handOverReminders: clock.handOverReminders };
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

test('hands an in-app reminder to the server once push works', async () => {
  stubPush();
  let sent: { fireAt?: string; title?: string } = {};
  server.use(
    getGetPushPublicKeyMockHandler({ publicKey: 'AAAA' }),
    getCreateReminderMockHandler(async ({ request }) => {
      sent = (await request.json()) as typeof sent;
      return { id: 'srv-1', noteId: 'n1', fireAt: sent.fireAt ?? '' };
    }),
  );
  const { notesStore, handOverReminders } = await load('https://api.example');

  await handOverReminders();

  expect(notesStore.get()[0]?.reminders[0]).toMatchObject({ delivery: 'push', serverId: 'srv-1', isDone: false });
  expect(sent).toMatchObject({ fireAt: expect.any(String), title: 'Water the plants' });
});

test('keeps it in-app, quietly, while the server is down, and tries again on a new server URL', async () => {
  stubPush();
  server.use(getGetPushPublicKeyMockHandler({ publicKey: 'AAAA' }), http.post('*/api/reminders', () => HttpResponse.json({ message: 'down' }, { status: 503 })));
  const { notesStore, handOverReminders } = await load('https://api.example');

  await handOverReminders();
  expect(notesStore.get()[0]?.reminders[0]?.delivery).toBe('local');

  server.use(getCreateReminderMockHandler({ id: 'srv-2', noteId: 'n1', fireAt: inAnHour() }));
  await handOverReminders(); // too soon after the last try: nothing is sent
  expect(notesStore.get()[0]?.reminders[0]?.delivery).toBe('local');

  const { updateSettings } = await import('@/shared/lib/settings');
  updateSettings({ serverUrl: 'https://other.example' });
  await handOverReminders();
  expect(notesStore.get()[0]?.reminders[0]).toMatchObject({ delivery: 'push', serverId: 'srv-2' });
});

test('does nothing without a server', async () => {
  stubPush();
  const { notesStore, handOverReminders } = await load('');
  await handOverReminders(); // an unhandled request would fail the test
  expect(notesStore.get()[0]?.reminders[0]?.delivery).toBe('local');
});

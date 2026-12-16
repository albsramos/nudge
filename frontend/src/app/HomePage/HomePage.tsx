import { NoteComposer, NoteList } from '@/features/notes';
import { NotificationPrompt, SettingsDialog } from '@/features/settings';
import styles from './HomePage.module.css';

export function HomePage() {
  return (
    <div className={styles.root}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Nudge</h1>
          <p className={styles.sub}>Say what and when: “water the plants at 2pm”.</p>
        </div>
        <SettingsDialog />
      </header>
      <main className={styles.main}>
        <NoteComposer />
        <NotificationPrompt />
        <NoteList />
      </main>
    </div>
  );
}

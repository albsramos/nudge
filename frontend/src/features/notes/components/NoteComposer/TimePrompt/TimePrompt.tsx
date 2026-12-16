import { Button } from '@/shared/ui/Button/Button';
import { clockTime } from '../../../domain/time';
import { quickTimes, type QuickTime } from '../../../domain/when';
import styles from './TimePrompt.module.css';

type TimePromptProps = {
  now: Date;
  isPending?: boolean;
  onPick: (at: Date) => void;
  onSkip: () => void;
};

const labels: Record<QuickTime['kind'], string> = { soon: 'In 1 hour', tonight: 'Tonight', tomorrow: 'Tomorrow' };

/** One-tap answers to "when should I nudge you?", for when saying it isn't handy. */
export function TimePrompt({ now, isPending = false, onPick, onSkip }: TimePromptProps) {
  return (
    <div className={styles.root} role="group" aria-label="Quick times">
      {quickTimes(now).map((time) => (
        <Button key={time.kind} variant="secondary" size="sm" disabled={isPending} onClick={() => onPick(time.at)}>
          {labels[time.kind]} <span className={styles.clock}>{clockTime(time.at)}</span>
        </Button>
      ))}
      <Button variant="ghost" size="sm" disabled={isPending} onClick={onSkip}>
        No reminder
      </Button>
    </div>
  );
}

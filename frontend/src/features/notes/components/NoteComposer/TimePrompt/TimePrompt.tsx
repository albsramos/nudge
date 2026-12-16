import { useState } from 'react';
import { Button } from '@/shared/ui/Button/Button';
import { Input } from '@/shared/ui/Input/Input';
import { clockTime, toLocalInputValue } from '../../../domain/time';
import { quickTimes, type QuickTime } from '../../../domain/when';
import styles from './TimePrompt.module.css';

type TimePromptProps = {
  now: Date;
  isPending?: boolean;
  onPick: (at: Date) => void;
  onSkip: () => void;
};

const labels: Record<QuickTime['kind'], string> = { soon: 'In 1 hour', tonight: 'Tonight', tomorrow: 'Tomorrow' };

/** One-tap answers to "when should I nudge you?", a picker for any other time, or no reminder at all. */
export function TimePrompt({ now, isPending = false, onPick, onSkip }: TimePromptProps) {
  const times = quickTimes(now);
  // The picker's draft: local until "Set" hands it over.
  const [custom, setCustom] = useState<string>();
  const customAt = custom ? new Date(custom) : undefined;
  const isCustomValid = Boolean(customAt && customAt.getTime() > now.getTime());

  function handleSetCustom() {
    if (customAt && isCustomValid) onPick(customAt);
  }

  return (
    <div className={styles.root}>
      <div className={styles.picks} role="group" aria-label="Quick times">
        {times.map((time) => (
          <Button key={time.kind} variant="secondary" size="sm" disabled={isPending} onClick={() => onPick(time.at)}>
            {labels[time.kind]} <span className={styles.clock}>{clockTime(time.at)}</span>
          </Button>
        ))}
        <Button
          variant="secondary"
          size="sm"
          disabled={isPending}
          aria-expanded={custom !== undefined}
          onClick={() => setCustom((c) => (c === undefined ? toLocalInputValue(times[0].at) : undefined))}
        >
          Custom
        </Button>
        <Button variant="ghost" size="sm" disabled={isPending} onClick={onSkip}>
          No reminder
        </Button>
      </div>
      {custom !== undefined && (
        <div className={styles.custom}>
          <Input
            type="datetime-local"
            aria-label="Custom time"
            value={custom}
            min={toLocalInputValue(now)}
            onChange={(event) => setCustom(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              event.preventDefault();
              handleSetCustom();
            }}
            autoFocus
          />
          <Button size="sm" disabled={isPending || !isCustomValid} onClick={handleSetCustom}>
            Set
          </Button>
        </div>
      )}
    </div>
  );
}

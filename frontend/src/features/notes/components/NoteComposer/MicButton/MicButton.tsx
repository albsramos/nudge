import { Mic, Square } from 'lucide-react';
import { cn } from '@/shared/lib/cn';
import styles from './MicButton.module.css';

type MicButtonProps = {
  isOn?: boolean;
  isDisabled?: boolean;
  onClick: () => void;
  /** For placing it, e.g. inside the text box. */
  className?: string;
};

/** The mic inside the text box: the same switch as the orb, where your thumb already is. */
export function MicButton({ isOn = false, isDisabled = false, onClick, className }: MicButtonProps) {
  return (
    <button
      type="button"
      className={cn(styles.root, className)}
      onClick={onClick}
      disabled={isDisabled}
      aria-pressed={isOn}
      aria-label={isOn ? 'Stop voice input' : 'Voice input'}
    >
      {isOn ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
    </button>
  );
}

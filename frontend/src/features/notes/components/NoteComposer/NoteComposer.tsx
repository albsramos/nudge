import { useState } from 'react';
import { useNow } from '@/shared/lib/now';
import { isAiConfigured, useSettings } from '@/shared/lib/settings';
import { clearVoice, isVoiceSupported, SESSION_LIMIT_S, SILENCE_LIMIT_S, startVoice, stopVoice, useVoice, type VoiceState } from '@/shared/lib/voice';
import { Button } from '@/shared/ui/Button/Button';
import { Orb } from '@/shared/ui/Orb/Orb';
import { Textarea } from '@/shared/ui/Textarea/Textarea';
import { isAwaitingTime, type Note } from '../../domain/note';
import { useCreateNote } from '../../hooks/useCreateNote';
import { useAddReminder, useAnswerTime } from '../../hooks/useNoteActions';
import { useNotes } from '../../hooks/useNotes';
import { ListeningBar } from './ListeningBar/ListeningBar';
import { MicButton } from './MicButton/MicButton';
import styles from './NoteComposer.module.css';
import { TimePrompt } from './TimePrompt/TimePrompt';

const join = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join(' ');

type Ask = { note: Note; isMissed: boolean } | undefined;

function askText(ask: NonNullable<Ask>): string {
  if (ask.isMissed) return 'I didn’t catch a time. Try “at 5pm”, “tomorrow at 9” or “in 20 minutes”.';
  return `When should I nudge you about “${ask.note.title}”?${isVoiceSupported() ? ' Say it, or pick one.' : ''}`;
}

function statusText(voice: VoiceState, isPending: boolean, isAiOn: boolean, ask: Ask): string {
  if (isPending) return ask ? 'Setting the reminder…' : isAiOn ? 'Reading your note…' : 'Saving…';
  if (voice.status === 'starting') return 'Opening the microphone…';
  // A transcription problem shows even while listening, so silence on screen never hides a failure.
  if (voice.error) return voice.error;
  // Only something worth reading shows here: the bar at the top already says it's listening.
  if (voice.status === 'listening') return voice.canTranscribe ? '' : 'This browser can’t transcribe. Type instead.';
  if (ask) return askText(ask);
  if (voice.stoppedBecause === 'silence') return `Stopped listening: ${SILENCE_LIMIT_S} seconds of silence`;
  if (voice.stoppedBecause === 'background') return 'Stopped listening when you left the app';
  if (voice.stoppedBecause === 'limit') return `Stopped listening after ${SESSION_LIMIT_S / 60} minutes`;
  return '';
}

export function NoteComposer() {
  const { createNote, isPending: isCreating } = useCreateNote();
  const { answerTime, isPending: isAnswering } = useAnswerTime();
  const { addReminder, isPending: isAdding } = useAddReminder();
  const isPending = isCreating || isAnswering || isAdding;
  const isAiOn = isAiConfigured(useSettings());
  const voice = useVoice();
  const now = useNow();
  const [text, setText] = useState('');
  const [kick, setKick] = useState(0);
  // The note just saved without a time: the next thing said is its time. It stops asking once the note has a
  // reminder (from here or its card) or is gone, so it's derived from the store rather than kept in sync.
  const [askingId, setAskingId] = useState<string>();
  const [isMissed, setIsMissed] = useState(false);
  const askingNote = useNotes().find((n) => n.id === askingId && isAwaitingTime(n));
  const ask: Ask = askingNote && { note: askingNote, isMissed };
  const isListening = voice.status === 'listening';
  const isMicOn = isListening || voice.status === 'starting';
  // What you said is shown after what you typed, live, until you edit or save.
  const spoken = join(voice.transcript, voice.interim);
  const value = spoken ? join(text, spoken) : text;

  function handleOrb() {
    setKick((k) => k + 1);
    if (isMicOn) stopListening();
    else void startVoice();
  }

  function stopListening() {
    const heard = join(text, stopVoice());
    // Answering "when?" by voice needs no second tap: stopping is sending.
    if (ask && heard) void submit(heard);
  }

  function stopAsking() {
    setAskingId(undefined);
    setIsMissed(false);
  }

  async function submit(said: string) {
    clearVoice();
    setText('');
    if (ask) {
      const at = await answerTime({ noteId: ask.note.id, answer: said });
      setIsMissed(!at);
      if (at) stopAsking();
    } else {
      const note = await createNote(said);
      setIsMissed(false);
      setAskingId(isAwaitingTime(note) ? note.id : undefined);
    }
    setKick((k) => k + 1);
  }

  async function handlePick(at: Date) {
    if (!ask) return;
    await addReminder({ noteId: ask.note.id, at, label: '' });
    stopAsking();
    setKick((k) => k + 1);
  }

  function handleChange(next: string) {
    if (isListening) stopVoice();
    clearVoice();
    setText(next);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const said = join(text, isListening ? stopVoice() : spoken);
    if (!said || isPending) return;
    await submit(said);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit();
  }

  return (
    <form className={styles.root} onSubmit={handleSubmit} aria-busy={isPending}>
      {isMicOn && <ListeningBar isStarting={!isListening} onStop={stopListening} />}
      <button
        type="button"
        className={styles.orb}
        onClick={handleOrb}
        aria-pressed={isListening}
        aria-label={isMicOn ? 'Stop listening' : 'Talk'}
        data-state={voice.status}
        disabled={isPending || !isVoiceSupported()}
      >
        <Orb size={136} grid={40} isListening={isListening} isBusy={isPending || voice.status === 'starting'} kick={kick} isIntro />
      </button>
      <p className={styles.status} role="status" data-tone={(voice.error && !isListening) || ask?.isMissed ? 'error' : undefined}>
        {statusText(voice, isPending, isAiOn, ask)}
      </p>
      {ask && <TimePrompt now={now} isPending={isPending} onPick={(at) => void handlePick(at)} onSkip={stopAsking} />}
      <label htmlFor="new-note" className={styles.srOnly}>
        {ask ? 'When' : 'New note'}
      </label>
      <div className={styles.field}>
        <Textarea
          id="new-note"
          name="text"
          value={value}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={ask ? 'At 5pm, tomorrow at 9, in 20 minutes…' : 'Water the plants at 2pm'}
          rows={3}
          maxLength={4000}
          disabled={isPending}
          data-live={isListening && Boolean(voice.interim)}
          className={styles.input}
        />
        {isVoiceSupported() && <MicButton isOn={isMicOn} isDisabled={isPending} onClick={handleOrb} className={styles.mic} />}
      </div>
      <Button type="submit" size="lg" disabled={isPending || !value.trim()}>
        {ask ? 'Set reminder' : 'Save note'}
      </Button>
      {!isAiOn && !ask && <p className={styles.hint}>Times like “at 2pm” work without AI. Add an AI key in Settings to understand more.</p>}
    </form>
  );
}

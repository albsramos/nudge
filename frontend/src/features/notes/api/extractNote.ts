// Asks the configured model to structure a note and read when to be reminded of it.
import { z } from 'zod';
import { generateJson } from '@/shared/lib/llm';
import type { Settings } from '@/shared/lib/settings';
import { draftFromExtraction, type NoteDraft } from '../domain/note';
import { describeNow } from '../domain/time';

const extractionSchema = z.object({
  title: z.string().describe('A short title, at most 8 words, in the language of the note.'),
  body: z.string().describe('The note in the user’s own words, without the reminder instruction. Empty if the title says it all.'),
  tags: z.array(z.string()).describe('0 to 3 lowercase one-word topics.'),
  reminders: z
    .array(
      z.object({
        at: z.string().describe('When to notify: ISO 8601 with the user’s UTC offset, e.g. 2026-11-18T18:00:00+01:00.'),
        label: z
          .string()
          .describe('Empty unless the notification should say something the title doesn’t, e.g. "Leave for the dentist" on a note titled "Dentist Friday 10am".'),
      }),
    )
    .describe('One per time the user gives. Empty only when the note names no time or day at all.'),
});

const timeRules = `- Resolve relative times ("tomorrow", "in 2 hours", "next Friday", "tonight") against the current local time you are given.
- A day without a time means 09:00 that day. "Tonight" means 20:00. "Evening" means 19:00. "This afternoon" means 15:00. "Morning" means 09:00.
- A time without a day means its next occurrence: today if still ahead, else tomorrow.
- "Every day" or other repeats: add just the next occurrence.
- Never return a time in the past.`;

const system = `You turn a quick spoken note into a reminder for a reminders app. The user only uses the app to be
reminded of things, usually by voice, so every note is a reminder.

Title: the thing to do, as a short task ("Water the plants"), without the time or "remind me" / "set a reminder".

Reminders:
- Add a reminder for every time or day the note gives, whether or not the user says "remind me". "At 2pm water
  the plants" is a reminder at 14:00.
- Leave the list empty only when the note gives no time or day at all; the app will ask the user for one.
${timeRules}
- Several distinct times mean several reminders; the same time said twice is one.
- Leave a reminder's label empty when it would just repeat the title. Give it one only when the notification
  needs different words, like "Leave for the dentist" an hour before "Dentist appointment".

Keep the user's language. Never invent facts.`;

function userMessage(now: Date, text: string): string {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `Current local time: ${describeNow(now, timeZone)}\n\nNote:\n${text}`;
}

export async function extractNote(settings: Settings, text: string, now = new Date()): Promise<NoteDraft> {
  const raw = await generateJson(settings, { schema: extractionSchema, system, user: userMessage(now, text) });
  return draftFromExtraction(raw, text, now);
}

const timeSchema = z.object({
  at: z.string().describe('ISO 8601 with the user’s UTC offset, or an empty string if the answer names no time.'),
});

const timeSystem = `The user was asked "When should I remind you?" and answered with the note below. Read the time.
${timeRules}
- If the answer names no time or day, return an empty string.`;

/** Reads a time out of the user's answer to "when?". Undefined when there's none, or it's in the past. */
export async function extractTime(settings: Settings, answer: string, now = new Date()): Promise<Date | undefined> {
  const { at } = await generateJson(settings, { schema: timeSchema, system: timeSystem, user: userMessage(now, answer) });
  return draftFromExtraction({ title: '', body: '', tags: [], reminders: at ? [{ at, label: '' }] : [] }, answer, now).reminders[0]?.at;
}

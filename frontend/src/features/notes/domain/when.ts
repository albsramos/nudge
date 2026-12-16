// Reading a time out of what the user said, without AI: "at 2 p.m.", "tomorrow at 9", "in 20 minutes",
// "tonight", "friday morning", and the Portuguese "amanhã às 14h", "daqui a 20 minutos". Pure.

export type ParsedWhen = {
  at: Date;
  /** The text with the time and the "remind me" words taken out: what's left to be the title. */
  rest: string;
};

type Span = [start: number, end: number];

const numberWords: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, cinco: 5, dez: 10, quinze: 15, vinte: 20, trinta: 30,
};

const unitMs: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000 };

const weekdays: [RegExp, number][] = [
  [/^(sunday|domingo)$/, 0],
  [/^(monday|segunda(-feira)?)$/, 1],
  [/^(tuesday|terca(-feira)?)$/, 2],
  [/^(wednesday|quarta(-feira)?)$/, 3],
  [/^(thursday|quinta(-feira)?)$/, 4],
  [/^(friday|sexta(-feira)?)$/, 5],
  [/^(saturday|sabado)$/, 6],
];

/** Hours for parts of the day, matching what the AI prompt is told. */
const partHours: [RegExp, number][] = [
  [/\b(tonight|hoje a noite|esta noite|a noite)\b/, 20],
  [/\b(this )?evening\b/, 19],
  [/\bnight\b/, 20],
  [/\b(this )?afternoon\b|\ba tarde\b/, 15],
  [/\b(this )?morning\b|\bde manha\b/, 9],
  [/\b(at )?noon\b|\b(ao )?meio-dia\b/, 12],
  [/\b(at )?midnight\b|\b(a )?meia-noite\b/, 0],
];

const reminderWords =
  /\b(please )?(set|create|add|make) (me )?(a )?reminder( for me)?( to)?\b|\bremind me( to| about| of)?\b|\bdon'?t let me forget( to)?\b|\b(ping|nudge|notify) me( to| about)?\b|\b(lembra|lembre)(-me| me)?( de)?\b/g;

/** Lowercase, no accents, "p.m." as "  pm", padded with spaces so each character stays where it was. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b([ap])\.\s?m\b\.?/g, (match, letter: string) => `${letter}m`.padStart(match.length))
    .replace(/o'?clock/g, (match) => ' '.repeat(match.length));
}

function startOfDay(d: Date): Date {
  const day = new Date(d);
  day.setHours(0, 0, 0, 0);
  return day;
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

function at(day: Date, hour: number, minute: number): Date {
  const d = new Date(day);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function findRelative(s: string, now: Date, spans: Span[]): Date | undefined {
  const half = /\b(?:in half an hour|daqui a meia hora|em meia hora)\b/.exec(s);
  if (half) {
    spans.push([half.index, half.index + half[0].length]);
    return new Date(now.getTime() + 30 * 60_000);
  }
  const m = /\b(?:in|daqui a|em|dentro de)\s+(\d+|[a-z]+)\s*(min(?:ute)?s?|minutos?|h(?:ou)?rs?|hours?|horas?|days?|dias?)\b/.exec(s);
  if (!m) return undefined;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : numberWords[m[1]];
  if (!n) return undefined;
  const unit = m[2].startsWith('m') ? 'm' : m[2].startsWith('d') ? 'd' : 'h';
  spans.push([m.index, m.index + m[0].length]);
  return new Date(now.getTime() + n * unitMs[unit]);
}

type Day = { date: Date; isToday: boolean };

function findDay(s: string, now: Date, spans: Span[]): Day | undefined {
  const today = startOfDay(now);
  const tomorrow = /\b(the day after tomorrow|depois de amanha)\b|\b(tomorrow|amanha)\b/.exec(s);
  if (tomorrow) {
    spans.push([tomorrow.index, tomorrow.index + tomorrow[0].length]);
    return { date: addDays(today, tomorrow[1] ? 2 : 1), isToday: false };
  }
  const todayWord = /\b(today|hoje)\b/.exec(s);
  if (todayWord) {
    spans.push([todayWord.index, todayWord.index + todayWord[0].length]);
    return { date: today, isToday: true };
  }
  for (const m of s.matchAll(/\b(?:(?:on|next|this|na|no|nesta|neste|proxima|proximo)\s+)?([a-z-]+)\b/g)) {
    const weekday = weekdays.find(([re]) => re.test(m[1]))?.[1];
    if (weekday === undefined) continue;
    spans.push([m.index, m.index + m[0].length]);
    const ahead = (weekday - now.getDay() + 7) % 7 || 7;
    return { date: addDays(today, ahead), isToday: false };
  }
  return undefined;
}

type Clock = { hour: number; minute: number; isAmbiguous: boolean };

function findClock(s: string, spans: Span[]): Clock | undefined {
  // 2pm, 2:30 pm, at 11am
  let m = /\b(?:at|as|a)?\s*(\d{1,2})(?:[:.h](\d{2}))?\s*(am|pm)\b/.exec(s);
  if (m) {
    const hour = Number(m[1]) % 12 + (m[3] === 'pm' ? 12 : 0);
    const minute = Number(m[2] ?? 0);
    if (Number(m[1]) <= 12 && minute < 60) {
      spans.push([m.index, m.index + m[0].length]);
      return { hour, minute, isAmbiguous: false };
    }
  }
  // 14:00, 9:30, 14h, 14h30 (with or without "at"/"às")
  m = /\b(?:at|as|a)?\s*(\d{1,2})(?::(\d{2})|h(\d{2})?\b)/.exec(s);
  if (m) {
    const hour = Number(m[1]);
    const minute = Number(m[2] ?? m[3] ?? 0);
    if (hour < 24 && minute < 60) {
      spans.push([m.index, m.index + m[0].length]);
      return { hour, minute, isAmbiguous: hour >= 1 && hour <= 12 && m[0].includes(':') };
    }
  }
  // "at 2", "às 3": an hour on its own needs the word in front of it.
  m = /\b(?:at|as)\s+(\d{1,2})\b(?!\s*(?:min|hour|hora|dia|day|%))/.exec(s);
  if (m && Number(m[1]) < 24) {
    spans.push([m.index, m.index + m[0].length]);
    const hour = Number(m[1]);
    return { hour, minute: 0, isAmbiguous: hour >= 1 && hour <= 12 };
  }
  for (const [re, hour] of partHours) {
    const part = re.exec(s);
    if (part) {
      spans.push([part.index, part.index + part[0].length]);
      return { hour, minute: 0, isAmbiguous: false };
    }
  }
  return undefined;
}

/** The next time the clock shows this, from `now` on. "At 2" with no am/pm is whichever of 2:00 and 14:00 comes first. */
function nextOccurrence(clock: Clock, now: Date): Date {
  const hours = clock.isAmbiguous && clock.hour < 12 ? [clock.hour, clock.hour + 12] : [clock.hour];
  const today = startOfDay(now);
  const candidates = [today, addDays(today, 1)].flatMap((day) => hours.map((h) => at(day, h, clock.minute)));
  return candidates.filter((d) => d.getTime() > now.getTime()).sort((a, b) => a.getTime() - b.getTime())[0];
}

function resolve(s: string, now: Date, spans: Span[]): Date | undefined {
  const relative = findRelative(s, now, spans);
  if (relative) return relative;
  const day = findDay(s, now, spans);
  const clock = findClock(s, spans);
  if (!day) return clock && nextOccurrence(clock, now);
  if (!clock) return day.isToday ? undefined : at(day.date, 9, 0);
  if (day.isToday) {
    const time = nextOccurrence(clock, now);
    return startOfDay(time).getTime() === day.date.getTime() ? time : undefined;
  }
  const hour = clock.isAmbiguous && clock.hour < 7 ? clock.hour + 12 : clock.hour;
  return at(day.date, hour, clock.minute);
}

function cut(text: string, spans: Span[]): string {
  let out = text;
  for (const [start, end] of [...spans].sort((a, b) => b[0] - a[0])) out = `${out.slice(0, start)} ${out.slice(end)}`;
  return out;
}

function tidy(text: string): string {
  const cleaned = text
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/^[\s,.;:!?-]+|[\s,;:-]+$/g, '')
    .replace(/([,;])\s*[,;]+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^(and|to|e|de)\s+/i, '')
    .trim();
  // Said twice ("water the plants, set a reminder to water the plants"): keep it once.
  const parts = cleaned.split(/\s*[,;.]\s*/).filter(Boolean);
  const unique = [...new Map(parts.map((p) => [p.toLowerCase(), p])).values()];
  const once = unique.length < parts.length ? unique.join(', ') : cleaned;
  return once.charAt(0).toUpperCase() + once.slice(1);
}

/** The time a note asks for, if it names one. Times already past roll to their next occurrence. */
export function parseWhen(text: string, now: Date): ParsedWhen | undefined {
  const original = text.normalize('NFC');
  const s = normalize(original);
  // Spans index into the normalized text, which keeps the input's length; if a rare letter changed it, cut that instead.
  const isAligned = s.length === original.length;
  const spans: Span[] = [];
  const when = resolve(s, now, spans);
  if (!when || when.getTime() <= now.getTime()) return undefined;
  for (const m of s.matchAll(reminderWords)) spans.push([m.index, m.index + m[0].length]);
  return { at: when, rest: tidy(cut(isAligned ? original : s, spans)) };
}

export type QuickTime = { kind: 'soon' | 'tonight' | 'tomorrow'; at: Date };

/** One-tap answers to "when?": in an hour (on a 5-minute mark), tonight at 20:00 while it's ahead, tomorrow at 09:00. */
export function quickTimes(now: Date): QuickTime[] {
  const soon = new Date(now.getTime() + 60 * 60_000);
  soon.setMinutes(Math.ceil(soon.getMinutes() / 5) * 5, 0, 0);
  const tonight = at(startOfDay(now), 20, 0);
  const tomorrow = at(addDays(startOfDay(now), 1), 9, 0);
  const times: QuickTime[] = [{ kind: 'soon', at: soon }];
  if (tonight.getTime() - soon.getTime() >= 60 * 60_000) times.push({ kind: 'tonight', at: tonight });
  times.push({ kind: 'tomorrow', at: tomorrow });
  return times;
}

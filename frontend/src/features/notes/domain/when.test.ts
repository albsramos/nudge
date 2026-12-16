import { parseWhen } from './when';

// Tuesday 17 November 2026, 10:00 local time.
const now = new Date(2026, 10, 17, 10, 0);
const local = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute);

describe('parseWhen', () => {
  test.each([
    ['At 2 p.m. water the plants, set a reminder to water the plants', local(17, 14)],
    ['water the plants at 2pm', local(17, 14)],
    ['water the plants at 2', local(17, 14)],
    ['call the bank at 9am', local(18, 9)],
    ['call the bank at 9:30', local(17, 21, 30)],
    ['standup 14:00', local(17, 14)],
    ['tomorrow at 9 dentist', local(18, 9)],
    ['tomorrow at 2 dentist', local(18, 14)],
    ['take out the bins tonight', local(17, 20)],
    ['tomorrow morning gym', local(18, 9)],
    ['pay rent on friday', local(20, 9)],
    ['pay rent next tuesday at 6pm', local(24, 18)],
    ['remind me in 20 minutes to check the oven', local(17, 10, 20)],
    ['in an hour stretch', local(17, 11)],
    ['in half an hour stretch', local(17, 10, 30)],
    ['amanhã às 14h ligar à mãe', local(18, 14)],
    ['regar as plantas daqui a 2 horas', local(17, 12)],
  ])('%s', (text, expected) => {
    expect(parseWhen(text, now)?.at).toEqual(expected);
  });

  test('rolls a time already past today to tomorrow', () => {
    expect(parseWhen('water the plants at 8am', now)?.at).toEqual(local(18, 8));
  });

  test('finds nothing when no time is said', () => {
    expect(parseWhen('water the plants', now)).toBeUndefined();
    expect(parseWhen('buy 2 lemons', now)).toBeUndefined();
    expect(parseWhen('water the plants today', now)).toBeUndefined();
  });

  test('leaves the task as the rest', () => {
    expect(parseWhen('At 2 p.m. water the plants', now)?.rest).toBe('Water the plants');
    expect(parseWhen('remind me to call mom tomorrow at 6pm', now)?.rest).toBe('Call mom');
    expect(parseWhen('amanhã às 14h ligar à mãe', now)?.rest).toBe('Ligar à mãe');
  });
});

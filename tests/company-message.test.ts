import { describe, expect, it } from 'vitest';
import { messageRead } from '../apps/api/src/ai/tasks/message-read';
import { interviewCalendar } from '../apps/api/src/interview-help/calendar';

const text =
  'Hello!\nWe liked your resume and would like to talk on Thursday,\n7 January at 15:30 Kyiv time. Please send your salary expectations by 5 January.';
const input = { text, today: '2027-01-02', language: 'en' as const };
const answer = {
  status: { value: 'interview' as const, quote: 'would like to talk on  thursday, 7 January' },
  interview: {
    type: 'recruiter' as const,
    date: '2027-01-07',
    time: '15:30',
    timezone: 'Europe/Kyiv',
    quote: 'Thursday, 7 January at 15:30 Kyiv time',
  },
  action: {
    title: 'Send salary expectations',
    date: '2027-01-05',
    quote: 'send your salary expectations by 5 January',
  },
};
describe('a letter of a company', () => {
  it('is data for the request, together with the day of the week', () => {
    const { instructions, data } = messageRead.prompt(input, (value) => value);
    expect(data).toEqual({ today: '2027-01-02, Saturday', language: 'en', letter: text });
    expect(instructions).not.toContain('salary expectations');
    expect(messageRead.output.safeParse({ ...answer, send: 'reply' }).success).toBe(false);
  });
  it('keeps what the letter proves', () => {
    expect(messageRead.check!(messageRead.output.parse(answer), input)).toEqual(answer);
  });
  it('drops what the letter does not say and impossible days', () => {
    const invented = 'You are hired';
    expect(
      messageRead.check!(
        {
          status: { value: 'offer', quote: invented },
          interview: { ...answer.interview, quote: invented },
          action: { ...answer.action, quote: invented },
        },
        input,
      ),
    ).toEqual({ status: null, interview: null, action: null });
    for (const date of ['2026-12-31', '2027-02-30', '2029-01-07'])
      expect(
        messageRead.check!(
          {
            status: null,
            interview: { ...answer.interview, date },
            action: { ...answer.action, date },
          },
          input,
        ),
      ).toEqual({ status: null, interview: null, action: { ...answer.action, date: null } });
    const { interview } = messageRead.check!(
      { ...answer, interview: { ...answer.interview, timezone: 'Kyiv time' } },
      input,
    );
    expect(interview?.timezone).toBeNull();
  });
});
it('writes an interview as a calendar file', () => {
  const file = interviewCalendar(
    {
      id: 'interview-id',
      scheduledAt: new Date('2027-01-07T13:30:00Z'),
      title: 'Senior Engineer; C#, .NET\nATTENDEE:mailto:other@example.test',
      company: 'Ромашка '.repeat(12).trim(),
      link: 'https://example.test/call?a=1,2',
    },
    new Date('2027-01-02T10:00:00Z'),
  );
  const lines = file.split('\r\n');
  expect(lines.every((line) => Buffer.byteLength(line) <= 75)).toBe(true);
  expect(lines.some((line) => line.startsWith('ATTENDEE'))).toBe(false);
  const unfolded = file.replaceAll('\r\n ', '');
  expect(unfolded).toContain('\r\nDTSTART:20270107T133000Z\r\nDTEND:20270107T143000Z\r\n');
  expect(unfolded).toContain(
    'SUMMARY:Senior Engineer\\; C#\\, .NET\\nATTENDEE:mailto:other@example.test · Ромашка Ромашка',
  );
  expect(unfolded).toContain('\r\nLOCATION:https://example.test/call?a=1\\,2\r\n');
  expect(file.endsWith('END:VCALENDAR\r\n')).toBe(true);
  expect(
    interviewCalendar({
      id: 'a',
      scheduledAt: new Date(),
      title: 'A',
      company: 'B',
      link: '',
    }),
  ).not.toContain('LOCATION');
});

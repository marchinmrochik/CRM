const moment = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escaped = (text: string) =>
  text
    .replace(/[\\;,]/g, '\\$&')
    .replace(/\r?\n/g, '\\n')
    .replace(/\p{Cc}/gu, ' ');
/** Lines of a calendar file hold 75 bytes; the rest continues after a space. */
function fold(line: string) {
  let result = '';
  let size = 0;
  for (const letter of line) {
    const bytes = Buffer.byteLength(letter);
    if (size + bytes > 75) {
      result += '\r\n ';
      size = 1;
    }
    result += letter;
    size += bytes;
  }
  return result;
}
/** One interview as an .ics file that any calendar can open. Nothing is sent anywhere. */
export function interviewCalendar(
  interview: {
    id: string;
    scheduledAt: Date;
    title: string;
    company: string;
    /** The link of the call, or an empty text. */
    link: string;
  },
  now = new Date(),
) {
  const end = new Date(interview.scheduledAt.getTime() + 3600000);
  const summary = escaped(`${interview.title} · ${interview.company}`);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Job Search OS//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${interview.id}@jobhunt.local`,
    `DTSTAMP:${moment(now)}`,
    `DTSTART:${moment(interview.scheduledAt)}`,
    `DTEND:${moment(end)}`,
    `SUMMARY:${summary}`,
    ...(interview.link ? [`LOCATION:${escaped(interview.link)}`] : []),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'TRIGGER:-PT1H',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}

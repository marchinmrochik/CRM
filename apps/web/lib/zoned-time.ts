/** How many milliseconds the clock of a time zone is ahead of UTC at a moment. */
function offset(moment: number, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    calendar: 'gregory',
    numberingSystem: 'latn',
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(moment);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const shown = Date.UTC(
    value('year'),
    value('month') - 1,
    value('day'),
    value('hour'),
    value('minute'),
  );
  return shown - Math.floor(moment / 60000) * 60000;
}
/** The value of a date and time field that means the clock of the given time zone. */
export function fromZone(local: string, timezone: string) {
  const clock = Date.parse(`${local}Z`);
  try {
    // The second look is for a moment close to a change of the clocks.
    const near = clock - offset(clock, timezone);
    return new Date(clock - offset(near, timezone)).toISOString();
  } catch {
    throw new Error('Write a time zone such as Europe/Kyiv.');
  }
}
export const toZone = (moment: string, timezone: string) => {
  const time = Date.parse(moment);
  return new Date(time + offset(time, timezone)).toISOString().slice(0, 16);
};
export const sameClock = (moment: string, one: string, other: string) =>
  offset(Date.parse(moment), one) === offset(Date.parse(moment), other);

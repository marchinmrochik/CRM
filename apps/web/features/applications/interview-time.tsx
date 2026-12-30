'use client';
import { useLocale } from '../../components/locale';
import { sameClock, toZone } from '../../lib/zoned-time';

/** The time on the owner's clock, and also on the clock of the interview when it differs. */
export function InterviewTime({ at, timezone }: { at: string; timezone: string }) {
  const { t, date } = useLocale();
  const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <>
      <time dateTime={at}>{date(at)}</time>
      {!sameClock(at, own, timezone) && (
        <span className="muted">
          {' '}
          ({t('{time} in {timezone}', { time: toZone(at, timezone).slice(11), timezone })})
        </span>
      )}
    </>
  );
}

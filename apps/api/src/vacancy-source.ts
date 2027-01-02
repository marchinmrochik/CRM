/** Names of well-known sites. Another site is shown by its address. */
const names: [RegExp, string][] = [
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
  [/(^|\.)djinni\.co$/, 'Djinni'],
  [/(^|\.)dou\.ua$/, 'DOU'],
  [/(^|\.)work\.ua$/, 'Work.ua'],
  [/(^|\.)robota\.ua$/, 'Robota.ua'],
  [/(^|\.)indeed\.com$/, 'Indeed'],
  [/(^|\.)glassdoor\.[a-z.]+$/, 'Glassdoor'],
  [/(^|\.)justjoin\.it$/, 'Just Join IT'],
  [/(^|\.)nofluffjobs\.com$/, 'No Fluff Jobs'],
  [/(^|\.)pracuj\.pl$/, 'Pracuj.pl'],
  [/(^|\.)stepstone\.[a-z.]+$/, 'StepStone'],
  [/(^|\.)wellfound\.com$/, 'Wellfound'],
  [/(^|\.)(t\.me|telegram\.me)$/, 'Telegram'],
  [/(^|\.)greenhouse\.io$/, 'Greenhouse'],
  [/(^|\.)lever\.co$/, 'Lever'],
  [/(^|\.)ashbyhq\.com$/, 'Ashby'],
];
/** Where a vacancy was found, so that results of sites can be compared. Null without a link. */
export function sourceOfLink(link: string | null | undefined) {
  if (!link || !URL.canParse(link)) return null;
  const host = new URL(link).hostname.toLowerCase().replace(/^www\./, '');
  return names.find(([pattern]) => pattern.test(host))?.[1] ?? (host.slice(0, 100) || null);
}

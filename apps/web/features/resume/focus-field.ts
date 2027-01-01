/** Field of the draft editor by the name that checks and changes use, for example `text:fact-id`. */
export function focusResumeField(field: string) {
  const [name, factId = ''] = field.split(':');
  const target = name === 'block' ? 'text' : name;
  const input = [...document.querySelectorAll<HTMLElement>('[data-resume-field]')].find(
    (element) => element.dataset.resumeField === `fact-${target}${factId}`,
  );
  input?.scrollIntoView({ block: 'center' });
  input?.focus({ preventScroll: true });
}

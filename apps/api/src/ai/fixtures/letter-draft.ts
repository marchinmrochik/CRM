export function letterDraftFixture(data: Record<string, unknown>) {
  const evidence = (data.facts as { text: string }[])[0].text;
  const opening =
    data.language === 'ru'
      ? 'Здравствуйте! Меня заинтересовала ваша вакансия.'
      : 'Hello, I am interested in your open position.';
  return { text: opening + '\n\n' + evidence };
}

import { test, expect } from './fixtures';

test.use({
  launchOptions: {
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});
const root = '/api/v1/';
const headers = { 'X-Jobhunt-Client': 'web', Origin: 'http://127.0.0.1:43170' };

test('an answer is spoken, corrected and sent, and only this screen has the microphone', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    const voice = { voiceURI: 'v', name: 'Offline voice', lang: 'en-US', localService: true };
    const cloud = { ...voice, voiceURI: 'c', name: 'Cloud voice', localService: false };
    Object.defineProperty(window, 'speechSynthesis', {
      value: Object.assign(new EventTarget(), {
        getVoices: () => [cloud, voice],
        cancel: () => spoken.push('stop'),
        speak: ({ text }: { text: string }) => spoken.push(text),
      }),
    });
    Object.assign(window, {
      spoken,
      SpeechSynthesisUtterance: class {
        constructor(public text: string) {}
      },
    });
  });
  const spoken = () => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
  const { technologies } = await (await page.request.get(root + 'preparation/catalog')).json();
  const { id: technologyId } = technologies.find((item: { key: string }) => item.key === 'aws');
  for (const text of ['Spoken question one?', 'Spoken question two?'])
    expect(
      (
        await page.request.post(root + 'preparation/questions', {
          headers,
          data: {
            technologyId,
            level: 'junior',
            language: 'en',
            state: 'approved',
            wordings: [text],
            keyPoints: ['A point'],
          },
        })
      ).ok(),
    ).toBe(true);
  const started = await page.request.post(root + 'preparation/mock', {
    headers,
    data: {
      mode: 'bank',
      technologyIds: [technologyId],
      level: 'junior',
      language: 'en',
      questions: 3,
      minutes: 15,
    },
  });
  expect(started.ok(), await started.text()).toBe(true);
  const { id } = await started.json();

  await test.step('the model is downloaded only by a click', async () => {
    await page.goto(`/preparation/interview/${id}/voice`);
    await page.getByRole('link', { name: 'Download it in Settings' }).click();
    await expect(page.getByRole('heading', { name: 'Speak your answers' })).toBeVisible();
    await page.getByText('Source and checksums').click();
    await expect(page.locator('.checksums code')).toHaveText(/^[0-9a-f]{64}$/);
    await expect(page.getByLabel('Voice: English').getByRole('option')).toHaveText([
      'Offline voice',
    ]);
    await page.getByLabel('Speed').selectOption('0.85');
    await page.getByRole('button', { name: 'Download 1 MB' }).click();
    await expect(page.getByRole('button', { name: 'Delete the files' })).toBeVisible();
    await page.screenshot({ path: 'test-results/screens/voice-settings.png', fullPage: true });
  });
  await test.step('headers of other screens stay strict', async () => {
    const policy = async (path: string) => {
      const found = (await page.request.get(path)).headers();
      return [found['permissions-policy'], found['content-security-policy']].join(' ');
    };
    for (const path of ['/today', `/preparation/interview/${id}`, '/settings/voice']) {
      expect(await policy(path)).toContain('microphone=()');
      expect(await policy(path)).not.toContain('wasm');
    }
    expect(await policy(`/preparation/interview/${id}/voice`)).toContain('microphone=(self)');
  });
  await page.goto(`/preparation/interview/${id}`);
  await page.getByRole('link', { name: 'Answer by voice' }).click();
  await expect(page).toHaveURL(/\/voice$/);
  const question = page.locator('.study-question h2');
  await expect(question).toHaveText(/Spoken question/);
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
  // The prepared recognition does not use the worker, so its file is checked on its own.
  const reply = await page.evaluate(
    () =>
      new Promise((done) => {
        const worker = new Worker('/build/speech/worker.js', { type: 'module' });
        worker.onmessage = ({ data }) => done(data);
        worker.onerror = () => done('The worker did not start.');
        worker.postMessage({ id: 1, model: 'missing', language: 'en' });
      }),
  );
  expect(reply).toEqual({ id: 1, error: 'model' });
  await page.getByRole('button', { name: 'Read questions aloud' }).click();
  await expect.poll(async () => (await spoken()).at(-1)).toMatch(/Spoken question/);
  await page.getByRole('button', { name: 'Record the answer' }).click();
  await expect(page.getByText('The microphone is on')).toBeVisible();
  expect((await spoken()).at(-1)).toBe('stop');
  await expect(page.getByRole('button', { name: 'Send answer' })).toBeDisabled();
  await page.waitForTimeout(1500);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'test-results/screens/voice-phone.png' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('button', { name: 'Stop and write down' }).click();
  const answer = page.getByLabel('Your answer');
  await expect(answer).toHaveValue('Prepared text of the spoken answer.');
  await answer.fill('Prepared text, corrected by hand.');
  await page.getByRole('button', { name: 'Send answer' }).click();
  await expect(page.getByText('Question 2 of')).toBeVisible();
  await expect.poll(async () => (await spoken()).at(-1)).toMatch(/Spoken question/);
  await page.getByRole('button', { name: 'Turn sound off' }).click();
  expect((await spoken()).at(-1)).toBe('stop');

  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('button', { name: 'Finish interview' }).click();
  await expect(page).toHaveURL(new RegExp(`/interview/${id}$`));
  await expect(page.getByText('Prepared text, corrected by hand.')).toBeVisible();
});

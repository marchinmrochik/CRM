'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Pause, Play, SkipForward } from 'lucide-react';
import { api } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { ErrorNotice } from '../../components/ui';
import { demoSteps, type DemoVacancy, type Scene } from './script';
import { createStage, Stopped, surface } from './stage';
import { readShow, saveShow, useDemoExit, type Show } from './show';
import './demo.css';

const paces = [
  { value: 1.6, label: 'Slowly' },
  { value: 1, label: 'Normal speed' },
  { value: 0.35, label: 'Fast' },
];
/** Time to read a caption without a hurry. */
const readingTime = (text: string) => 2500 + text.length * 55;

export function DemoPlayer() {
  const [show, setShow] = useState<Show | null>(null);
  useEffect(() => {
    const read = () => setShow(readShow());
    read();
    addEventListener('jobhunt:demo', read);
    return () => removeEventListener('jobhunt:demo', read);
  }, []);
  const script = useQuery({
    queryKey: ['demo-script'],
    queryFn: () => api<DemoVacancy[]>('demo/script'),
    enabled: !!show,
    staleTime: Infinity,
  });
  if (!show || !script.data) return <ErrorNotice error={script.error} />;
  return <Player key={show.started} show={show} vacancies={script.data} />;
}
function Player({ show, vacancies }: { show: Show; vacancies: DemoVacancy[] }) {
  const { t, locale } = useLocale();
  const router = useRouter();
  const exit = useDemoExit();
  const [index, setIndex] = useState(show.step);
  // After a reload the viewer decides when to go on.
  const [paused, setPaused] = useState(show.step > 0);
  const [pace, setPace] = useState(1);
  const [problem, setProblem] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const [mark, setMark] = useState<{ target: HTMLElement; press: boolean } | null>(null);
  const [box, setBox] = useState<DOMRect | null>(null);
  const gate = useRef<{ paused: boolean; pace: number; go: () => void }>({
    paused,
    pace,
    go: () => {},
  });
  const skip = useRef(() => {});
  const step = demoSteps[index];
  const last = index === demoSteps.length - 1;
  const scene = useRef<Scene>({ vacancies, places: show.places, t, locale });
  useEffect(() => {
    scene.current = { ...scene.current, t, locale };
  }, [t, locale]);
  useEffect(() => {
    gate.current.paused = paused;
    gate.current.pace = pace;
    if (!paused) gate.current.go();
  }, [paused, pace]);
  // An open dialog covers the page, so the panel moves into it.
  useEffect(() => {
    const timer = setInterval(() => setPlace(surface()), 200);
    return () => clearInterval(timer);
  }, []);
  // The page scrolls and grows while the ring is shown.
  useEffect(() => {
    const follow = () =>
      setBox(mark?.target.isConnected ? mark.target.getBoundingClientRect() : null);
    follow();
    const timer = setInterval(follow, 100);
    return () => clearInterval(timer);
  }, [mark]);
  const playing = useCallback(async () => {
    while (gate.current.paused)
      await new Promise<void>((resolve) => {
        gate.current.go = resolve;
      });
  }, []);
  useEffect(() => {
    const control = new AbortController();
    const ring = (target: HTMLElement | null, press = false) =>
      setMark(target && { target, press });
    const stage = createStage({
      signal: control.signal,
      playing,
      pace: () => gate.current.pace,
      open: (path) => router.push(path),
      ring,
    });
    const play = async () => {
      await stage.rest(100);
      await playing();
      // The viewer reads the first words before something moves.
      await stage.rest(1800);
      const started = Date.now();
      await step.play?.(stage, scene.current);
      const next = index + 1;
      if (next === demoSteps.length) return;
      const left = readingTime(t(step.text)) - 1800 - (Date.now() - started);
      await Promise.race([
        stage.rest(Math.max(2500, left)),
        new Promise<void>((resolve) => {
          skip.current = resolve;
        }),
      ]);
      ring(null);
      saveShow({ ...show, step: next, places: scene.current.places });
      setIndex(next);
    };
    play().catch((error: unknown) => {
      if (error instanceof Stopped || control.signal.aborted) return;
      setProblem(true);
      setPaused(true);
    });
    return () => control.abort();
    // A step plays once. Its texts are read when it starts.
  }, [index, attempt]);
  if (!place) return null;
  const close = () => saveShow(null);
  return createPortal(
    <div data-demo>
      {mark && box && (
        <div
          className={mark.press ? 'demo-ring demo-ring-press' : 'demo-ring'}
          style={{
            left: box.left - 6,
            top: box.top - 6,
            width: box.width + 12,
            height: box.height + 12,
          }}
        />
      )}
      <section className="demo-panel" aria-label={t('Demo')}>
        <div className="demo-progress" aria-hidden="true">
          <span style={{ width: `${((index + 1) / demoSteps.length) * 100}%` }} />
        </div>
        <p className="eyebrow">
          {t(step.chapter)} ·{' '}
          {t('Step {number} of {total}', { number: index + 1, total: demoSteps.length })}
        </p>
        <p className="demo-text" aria-live="polite">
          {t(step.text)}
        </p>
        {problem && (
          <p role="alert">{t('This step did not work. Repeat it or go to the next one.')}</p>
        )}
        <div className="button-row">
          {problem ? (
            <button
              className="button primary"
              onClick={() => {
                setProblem(false);
                setPaused(false);
                setAttempt((value) => value + 1);
              }}
            >
              {t('Repeat step')}
            </button>
          ) : (
            !last && (
              <button className="button primary" onClick={() => setPaused(!paused)}>
                {paused ? <Play size={16} aria-hidden /> : <Pause size={16} aria-hidden />}
                {paused ? t('Continue') : t('Pause')}
              </button>
            )
          )}
          {!last && (
            <button
              className="button"
              onClick={() => {
                setPaused(false);
                if (!problem) return skip.current();
                setProblem(false);
                setIndex(index + 1);
              }}
            >
              <SkipForward size={16} aria-hidden />
              {t('Next step')}
            </button>
          )}
          {last && (
            <button className="button primary" onClick={close}>
              {t('Look around')}
            </button>
          )}
          <button className="button" onClick={() => void exit()}>
            {t('Leave the demo')}
          </button>
          <select
            aria-label={t('Speed')}
            value={pace}
            onChange={(event) => setPace(Number(event.target.value))}
          >
            {paces.map(({ value, label }) => (
              <option key={value} value={value}>
                {t(label)}
              </option>
            ))}
          </select>
        </div>
      </section>
    </div>,
    place,
  );
}

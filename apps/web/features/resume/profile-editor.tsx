'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { emptyProfile, type Profile, type ProfileContent } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { Field, Form } from '../../components/ui';
import { useUnsavedChanges } from '../../components/unsaved-changes';
import { ProfileImport } from './profile-import';
import { ProfileFacts } from './profile-facts';

export function ProfileEditor({ profile }: { profile: Profile | null }) {
  const { t } = useLocale();
  const client = useQueryClient();
  const [content, setContent] = useState<ProfileContent>(profile?.content ?? emptyProfile);
  const dirty = JSON.stringify(content) !== JSON.stringify(profile?.content ?? emptyProfile);
  useUnsavedChanges(dirty);
  function set<K extends keyof ProfileContent>(key: K, value: ProfileContent[K]) {
    setContent((old) => ({ ...old, [key]: value }));
  }
  return (
    <>
      {' '}
      <ProfileImport profile={content} change={setContent} />
      <Form
        submit={t('Save profile')}
        onSubmit={() => api('profile', { revision: profile?.revision ?? 0, content }, 'PUT')}
        onDone={() => void client.invalidateQueries({ queryKey: ['profile'] })}
      >
        <section className="panel">
          <div className="section-title">
            <h2>{t('Candidate profile')}</h2>
            <span className="muted">
              {t('Revision {number}', { number: profile?.revision ?? 0 })}
            </span>
          </div>
          <p className="muted">
            {t('Only facts you approve can enter a resume. Editing a fact clears its approval.')}
          </p>
          <div className="form-row">
            <Field label={t('Full name')}>
              <input
                required
                maxLength={160}
                value={content.name}
                onChange={(e) => set('name', e.target.value)}
              />
            </Field>
            <Field label={t('Professional headline')}>
              <input
                maxLength={160}
                value={content.headline}
                onChange={(e) => set('headline', e.target.value)}
              />
            </Field>
          </div>
          <div className="form-row">
            <Field label={t('Email')}>
              <input
                type="email"
                value={content.email}
                onChange={(e) => set('email', e.target.value)}
              />
            </Field>
            <Field label={t('Phone')}>
              <input
                maxLength={80}
                value={content.phone}
                onChange={(e) => set('phone', e.target.value)}
              />
            </Field>
          </div>
          <div className="form-row">
            <Field label={t('Location / region')}>
              <input
                maxLength={200}
                value={content.location}
                onChange={(e) => set('location', e.target.value)}
              />
            </Field>
            <Field label={t('Website (optional, HTTPS)')}>
              <input
                type="url"
                value={content.website}
                onChange={(e) => set('website', e.target.value)}
              />
            </Field>
          </div>
        </section>
        <ProfileFacts facts={content.facts} onChange={(facts) => set('facts', facts)} />
        <p className="muted">
          {t('Profile changes affect new drafts only. Published versions stay unchanged.')}
        </p>
      </Form>
    </>
  );
}

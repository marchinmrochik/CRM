'use client';
import { useState } from 'react';
import { api, type Application } from '../../lib/api';
import { useLocale } from '../../components/locale';
import { Dialog, Field, Form } from '../../components/ui';
import { ChannelSelect, channelTitle } from './channel';
import { CurrencyOptions } from './currency-options';
import { useRefresh } from '../../components/actions';
import { useConfirmLeave, useUnsavedChanges } from '../../components/unsaved-changes';

export function ApplicationDetails({ application: a }: { application: Application }) {
  const { t, label, known } = useLocale();
  const [editing, setEditing] = useState<Application | null>(null);
  const place = [
    a.location !== 'Unknown' && a.location,
    a.workMode && a.workMode !== 'unknown' && label(a.workMode),
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <section className="panel">
      <h2>{t('Application details')}</h2>
      <p>
        {t('Source')}: {known(a.vacancySnapshot.source ?? 'Manual')}
      </p>
      <p>
        {t('How you reached them')}: {t(channelTitle(a.channel))}
      </p>
      {a.level && (
        <p>
          {t('Job level')}: {a.level}
        </p>
      )}
      {a.stack && (
        <p>
          {t('Technology stack')}: {a.stack}
        </p>
      )}
      {a.stopConditions && (
        <p>
          {t('Mandatory conditions')}: {a.stopConditions}
        </p>
      )}
      {!!place && <p>{place}</p>}
      {a.url && /^https?:\/\//i.test(a.url) && (
        <p>
          <a href={a.url} target="_blank" rel="noreferrer">
            {t('Vacancy link')}
          </a>
        </p>
      )}
      {a.salaryAmount && (
        <p>
          {a.salaryAmount} {a.salaryCurrency} · {label(a.salaryPeriod ?? '')}
        </p>
      )}
      {a.contacts?.map((c) => (
        <p key={c.id}>
          <strong>{c.name}</strong> ·{' '}
          {c.link ? (
            <a href={c.link} target="_blank" rel="noreferrer">
              {c.channel}
            </a>
          ) : (
            c.channel
          )}
        </p>
      ))}
      <button className="button" onClick={() => setEditing(a)}>
        {t('Edit details')}
      </button>
      {editing && <Editor initial={editing} close={() => setEditing(null)} />}
    </section>
  );
}
function Editor({ initial: a, close }: { initial: Application; close: () => void }) {
  const { t, label } = useLocale();
  const refresh = useRefresh();
  const confirmLeave = useConfirmLeave();
  const [contacts, setContacts] = useState(() =>
    (a.contacts ?? []).map((c) => ({ ...c, key: c.id! })),
  );
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);
  return (
    <Dialog
      title={t('Application details')}
      onClose={async () => {
        if (await confirmLeave()) close();
      }}
    >
      <Form
        protectEdits
        submit={t('Save details')}
        onSubmit={(data) =>
          api(
            'applications/' + a.id + '/details',
            {
              revision: a.revision,
              ...(!a.submittedAt && {
                vacancy: {
                  title: data.get('title'),
                  company: data.get('company'),
                  description: data.get('description'),
                  eligibility: data.get('eligibility'),
                },
              }),
              level: data.get('level'),
              stack: data.get('stack'),
              stopConditions: data.get('stopConditions'),
              location: data.get('location') || 'Unknown',
              workMode: data.get('workMode'),
              url: data.get('url') || null,
              source: data.get('source') || undefined,
              channel: data.get('channel') || null,
              salary: data.get('amount')
                ? {
                    amount: data.get('amount'),
                    currency: data.get('currency'),
                    period: data.get('period'),
                  }
                : null,
              contacts: contacts.map((c) => ({
                id: c.id,
                name: data.get('name-' + c.key),
                channel: data.get('channel-' + c.key),
                link: data.get('link-' + c.key) || null,
              })),
            },
            'PATCH',
          )
        }
        onDone={() => {
          close();
          void refresh();
        }}
      >
        {!a.submittedAt && (
          <>
            <div className="form-row">
              <Field label={t('Role title')}>
                <input
                  name="title"
                  required
                  maxLength={200}
                  defaultValue={a.vacancySnapshot.title}
                />
              </Field>
              <Field label={t('Company name')}>
                <input
                  name="company"
                  required
                  maxLength={200}
                  defaultValue={a.vacancySnapshot.company}
                />
              </Field>
            </div>
            <Field label={t('Full job description')}>
              <textarea
                name="description"
                required
                rows={6}
                maxLength={60000}
                defaultValue={a.vacancySnapshot.description}
              />
            </Field>
            <Field label={t('Can you work there?')}>
              <select name="eligibility" defaultValue={a.vacancy.eligibility}>
                <option value="unknown">{t('Not checked')}</option>
                <option value="eligible">{t('Yes, I can')}</option>
                <option value="ineligible">{t('No, it does not accept me')}</option>
              </select>
            </Field>
          </>
        )}
        <Field label={t('Location / region')}>
          <input
            name="location"
            maxLength={5000}
            defaultValue={a.location === 'Unknown' ? '' : a.location}
            placeholder={t('City, country or region')}
          />
        </Field>
        <Field label={t('Work mode')}>
          <select name="workMode" defaultValue={a.workMode ?? 'remote'}>
            {['unknown', 'remote', 'office', 'hybrid'].map((mode) => (
              <option value={mode} key={mode}>
                {label(mode)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Vacancy link')}>
          <input type="url" name="url" maxLength={2048} defaultValue={a.url ?? ''} />
        </Field>
        <div className="form-row">
          <Field label={t('Source')}>
            <input
              name="source"
              maxLength={100}
              defaultValue={a.vacancySnapshot.source === 'Manual' ? '' : a.vacancySnapshot.source}
              placeholder={t('For example, LinkedIn')}
            />
          </Field>
          <Field label={t('How you reached them')}>
            <ChannelSelect name="channel" defaultValue={a.channel ?? ''} />
          </Field>
        </div>
        <div className="form-row">
          <Field label={t('Job level')}>
            <input name="level" maxLength={200} defaultValue={a.level ?? ''} />
          </Field>
          <Field label={t('Technology stack')}>
            <input name="stack" maxLength={10000} defaultValue={a.stack ?? ''} />
          </Field>
        </div>
        <Field label={t('Mandatory conditions')}>
          <textarea name="stopConditions" maxLength={10000} defaultValue={a.stopConditions ?? ''} />
        </Field>
        <div className="form-row salary">
          <Field label={t('Salary amount')}>
            <input
              type="number"
              name="amount"
              step="0.01"
              min="0.01"
              max="999999999999.99"
              defaultValue={a.salaryAmount ?? ''}
            />
          </Field>
          <Field label={t('Currency code')}>
            <select name="currency" defaultValue={a.salaryCurrency ?? 'USD'}>
              <CurrencyOptions current={a.salaryCurrency} />
            </select>
          </Field>
          <Field label={t('Pay period')}>
            <select name="period" defaultValue={a.salaryPeriod ?? 'month'}>
              {['hour', 'day', 'week', 'month', 'year'].map((key) => (
                <option value={key} key={key}>
                  {label(key)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {contacts.map((c) => (
          <div key={c.key} className="editor-block contact">
            <Field label={t('Contact name')}>
              <input required name={'name-' + c.key} defaultValue={c.name} maxLength={200} />
            </Field>
            <Field label={t('Contact method')}>
              <input required name={'channel-' + c.key} defaultValue={c.channel} maxLength={500} />
            </Field>
            <Field label={t('Contact link')}>
              <input
                type="url"
                name={'link-' + c.key}
                defaultValue={c.link ?? ''}
                maxLength={2048}
              />
            </Field>
            <button
              type="button"
              className="button"
              onClick={() => {
                setDirty(true);
                setContacts(contacts.filter((x) => x.key !== c.key));
              }}
            >
              {t('Remove contact')}
            </button>
          </div>
        ))}
        <div className="button-row">
          <button
            type="button"
            className="button"
            disabled={contacts.length >= 30}
            onClick={() => {
              setDirty(true);
              setContacts([
                ...contacts,
                { id: undefined, key: crypto.randomUUID(), name: '', channel: '', link: null },
              ]);
            }}
          >
            {t('Add contact')}
          </button>
        </div>
      </Form>
    </Dialog>
  );
}

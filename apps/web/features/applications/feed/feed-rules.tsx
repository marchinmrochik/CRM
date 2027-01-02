'use client';
import { api } from '../../../lib/api';
import { useRefresh } from '../../../components/actions';
import { useLocale } from '../../../components/locale';
import { Field, Form } from '../../../components/ui';
import { categories, feedLevels, type FeedRules } from './feed';

/** What the feed brings. The rules work on this computer and without AI. */
export function FeedRulesForm({ rules }: { rules: FeedRules }) {
  const { t } = useLocale();
  const refresh = useRefresh();
  const { value } = rules;
  return (
    <Form
      key={rules.version}
      protectEdits
      submit={t('Save the rules')}
      onSubmit={async (data) => {
        const text = (name: string) => String(data.get(name)).trim();
        const enabled = data.has('enabled');
        const chosen = data.getAll('category').map(String).filter(Boolean);
        await api(
          'settings/application.feed',
          {
            version: rules.version,
            value: {
              enabled,
              categories: [...new Set(chosen)],
              remoteOnly: data.has('remoteOnly'),
              levels: data.getAll('level').map(String),
              words: text('words'),
              stopTitle: text('stopTitle'),
              stopText: text('stopText'),
            },
          },
          'PUT',
        );
        if (enabled) await api('feed/check', {});
      }}
      onDone={() => void refresh()}
    >
      <label className="check">
        <input name="enabled" type="checkbox" defaultChecked={value.enabled} />
        {t('Look for new vacancies on DOU every six hours')}
      </label>
      <p className="hint">
        {t(
          'The app reads the public feed of jobs.dou.ua while it runs. Nothing about you is sent there.',
        )}
      </p>
      <div className="form-row feed-categories">
        {[0, 1, 2].map((index) => (
          <Field key={index} label={index ? t('One more category') : t('Category on DOU')}>
            <select name="category" required={!index} defaultValue={value.categories[index] ?? ''}>
              {!!index && <option value="">{t('Not needed')}</option>}
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </Field>
        ))}
      </div>
      <fieldset>
        <legend>{t('Level in the title')}</legend>
        <div className="choice-chips">
          {Object.entries(feedLevels).map(([level, name]) => (
            <label key={level}>
              <input
                name="level"
                type="checkbox"
                value={level}
                defaultChecked={value.levels.includes(level)}
              />
              {name}
            </label>
          ))}
        </div>
        <p className="hint">
          {t('Nothing chosen means any level. A title without a level is always shown.')}
        </p>
      </fieldset>
      <label className="check">
        <input name="remoteOnly" type="checkbox" defaultChecked={value.remoteOnly} />
        {t('Only with remote work')}
      </label>
      <Field label={t('The title has one of these words (optional)')}>
        <input
          name="words"
          maxLength={500}
          defaultValue={value.words}
          placeholder="full stack, react, node*"
        />
      </Field>
      <Field label={t('Never with these words in the title or company')}>
        <input
          name="stopTitle"
          maxLength={500}
          defaultValue={value.stopTitle}
          placeholder="wordpress, shopify"
        />
      </Field>
      <Field label={t('Never with these words in the text')}>
        <input
          name="stopText"
          maxLength={500}
          defaultValue={value.stopText}
          placeholder="casino, gambling, гемблінг*"
        />
      </Field>
      <p className="hint">
        {t('Separate words with commas. An asterisk at the end means any ending.')}
      </p>
    </Form>
  );
}

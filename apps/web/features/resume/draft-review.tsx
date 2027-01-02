'use client';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Run } from '../../lib/operations';
import type { Draft } from '../../lib/resume';
import { useLocale } from '../../components/locale';
import { Dialog, Form } from '../../components/ui';
import { ChangeList } from './change-list';
import { focusResumeField } from './focus-field';
import { useSourceApplication } from './links';
import { ResumePreview } from './resume-preview';

export function DraftReview({
  draft,
  onClose,
  onPublish,
}: {
  draft: Draft;
  onClose: () => void;
  onPublish: (operationId: string) => void;
}) {
  const { t, label } = useLocale();
  const client = useQueryClient();
  const application = useSourceApplication();
  const edit = (field: string) => {
    onClose();
    // The field cannot take the focus while the window covers it.
    requestAnimationFrame(() => focusResumeField(field));
  };
  return (
    <Dialog wide title={t('Review before publication')} onClose={onClose}>
      <Form
        submit={t('Publish version and PDF')}
        cancel={t('Back to editing')}
        onSubmit={async (data) => {
          if (data.get('approved') !== 'on')
            throw new Error(t('Confirm the accuracy of the resume before publishing.'));
          const operation = await api<Run>(`resume-drafts/${draft.id}/publish`, {
            revision: draft.revision,
            approved: true,
            ...(application && { applicationId: application }),
          });
          onClose();
          onPublish(operation.id);
          await client.invalidateQueries({ queryKey: ['operations'] });
        }}
      >
        <div className="review-summary">
          <p className="info-banner">
            {t(
              'Every text can still be changed: press Edit next to it. A published version stays as it is, but you can change the draft and publish a new one.',
            )}
          </p>
          <h3>{t('What has changed')}</h3>
          <p className="muted">
            {t('Changes are compared with the base draft or the last published version.')}
          </p>
          <ChangeList changes={draft.diff} onEdit={edit} />
          <h3>{t('Requirement coverage')}</h3>
          {draft.requirements.length ? (
            draft.requirements.map((r) => (
              <div className="requirement-review" key={r.id}>
                <p>{r.quote}</p>
                <span className={`evidence-status evidence-${r.state}`}>{label(r.state)}</span>
                <small>
                  {r.factIds
                    .map((id) => draft.profileSnapshot.facts.find((f) => f.id === id)?.title)
                    .join(' · ') || t('No supporting evidence')}
                </small>
              </div>
            ))
          ) : (
            <p className="muted">
              {t(
                'No requirements mapped yet. You can publish a general resume or add requirements for this vacancy.',
              )}
            </p>
          )}
          <h3>{t('Document preview')}</h3>
          <p className="muted">
            {t('Preview shows content; download the PDF to check exact pagination.')}
          </p>
          <ResumePreview profile={draft.profileSnapshot} content={draft.content} onEdit={edit} />
        </div>
        <label className="check">
          <input required type="checkbox" name="approved" />
          {t('I reviewed every change and confirm the resume accurately reflects my experience.')}
        </label>
        <p className="muted">
          {t(
            application
              ? 'The PDF gets its own number, never changes and is attached to the application.'
              : 'This creates an immutable version and PDF. Existing applications are not changed.',
          )}
        </p>
      </Form>
    </Dialog>
  );
}

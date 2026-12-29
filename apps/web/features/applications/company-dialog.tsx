'use client';
import { api, type Company } from '../../lib/api';
import { useRefresh } from '../../components/actions';
import { useLocale } from '../../components/locale';
import { Dialog, Field, Form } from '../../components/ui';

export function CompanyDialog({ company, onClose }: { company?: Company; onClose: () => void }) {
  const { t } = useLocale();
  const refresh = useRefresh();
  return (
    <Dialog title={company ? t('Edit company') : t('Add company')} onClose={onClose}>
      <Form
        onSubmit={(data) =>
          api(
            company ? `companies/${company.id}` : 'companies',
            { name: data.get('name'), website: data.get('website') },
            company ? 'PATCH' : 'POST',
          )
        }
        onDone={() => {
          onClose();
          void refresh();
        }}
      >
        <Field label={t('Company name')}>
          <input name="name" required defaultValue={company?.name} maxLength={200} />
        </Field>
        <Field label={t('Website (optional, HTTPS)')}>
          <input
            name="website"
            type="url"
            placeholder="https://example.com"
            defaultValue={company?.website}
          />
        </Field>
      </Form>
    </Dialog>
  );
}

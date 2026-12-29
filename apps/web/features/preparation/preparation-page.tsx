'use client';
import { useLocale } from '../../components/locale';
import { PageHeader } from '../../components/page-header';
import { Empty } from '../../components/ui';

export function PreparationPage() {
  const { t } = useLocale();
  return (
    <>
      <PageHeader
        title={t('Preparation')}
        subtitle={t('Get ready for interviews at your own pace.')}
      />
      <section className="panel">
        <Empty title={t('Nothing to prepare yet')}>
          {t(
            'This is where you will choose what to study, repeat questions by plan, practise mock interviews and train your English.',
          )}
        </Empty>
      </section>
    </>
  );
}

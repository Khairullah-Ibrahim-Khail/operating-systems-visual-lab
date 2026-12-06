import { useI18n } from '@/i18n/I18nProvider';

export function LoadingBlock() {
  const { t } = useI18n();
  return (
    <div role="status" className="flex min-h-[40vh] items-center justify-center text-sm text-muted">
      {t('common.loading')}
    </div>
  );
}

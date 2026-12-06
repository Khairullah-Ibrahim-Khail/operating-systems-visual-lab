import { Link } from 'react-router-dom';
import { useI18n } from '@/i18n/I18nProvider';

export function NotFoundPage({ message }: { message?: string }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="font-mono text-5xl font-bold text-muted">404</p>
      <p className="mt-4 text-muted">{message ?? t('topic.notFound')}</p>
      <Link to="/" className="mt-6 inline-block text-accent underline">
        {t('nav.home')}
      </Link>
    </div>
  );
}

import { useTranslation } from '../../lib/i18n/i18n';

interface PaginationProps {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}

/** Simple prev/next + page indicator pagination. */
export function Pagination({ page, pageCount, onPageChange }: PaginationProps) {
  const { t } = useTranslation();
  if (pageCount <= 1) return null;

  return (
    <nav className="pagination" aria-label={t('ui.pagination')}>
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        {t('ui.pagination.prev')}
      </button>
      <span className="pagination__status">
        {t('ui.pagination.page', { page, total: pageCount })}
      </span>
      <button
        type="button"
        className="btn btn--secondary btn--sm"
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
      >
        {t('ui.pagination.next')}
      </button>
    </nav>
  );
}

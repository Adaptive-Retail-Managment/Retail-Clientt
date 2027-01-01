import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { Alert, Button, Dialog, EmptyState, Spinner } from '../../../components/ui';
import { Pagination } from '../../../components/ui/Pagination';
import type { Paged } from '../api/platform-admin.service';
import '../platform-admin.css';

export type StatusTone = 'success' | 'warning' | 'danger' | 'neutral' | 'info';

/** Shared status → badge tone mapping for platform entities. */
export function statusTone(status: string): StatusTone {
  switch (status) {
    case 'ACTIVE':
    case 'PAID':
    case 'SUCCESS':
    case 'UP':
    case 'OK':
      return 'success';
    case 'TRIALING':
    case 'PENDING':
    case 'INVITED':
      return 'info';
    case 'SUSPENDED':
    case 'PAST_DUE':
    case 'FAILED':
      return 'warning';
    case 'CANCELLED':
    case 'EXPIRED':
    case 'ARCHIVED':
    case 'DEACTIVATED':
      return 'danger';
    default:
      return 'neutral';
  }
}

/**
 * Shared building blocks for the Platform Owner dashboard.
 *
 * Every module page renders a grid of wide horizontal cards
 * (`PlatformCardGrid`). Each card opens exactly one surface:
 *  - an Action Viewer  → `ViewerDialog` (search / filter / inspect / act)
 *  - an Action Form    → `FormDialog` (create / update / configure / confirm)
 *
 * Viewers and forms are full workspace dialogs (~96vw / 1600px / 94dvh via
 * `Dialog size="workspace"`) with a sticky footer and internal scrolling.
 */

export interface PlatformCardItem {
  id: string;
  icon: LucideIcon;
  title: string;
  desc: string;
}

export function PlatformCardGrid({
  cards,
  onOpen,
}: {
  cards: PlatformCardItem[];
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="pa-cards" aria-label={t('platform.cards.label')}>
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <button
            key={card.id}
            type="button"
            className="pa-card"
            onClick={() => onOpen(card.id)}
          >
            <span className="pa-card__icon" aria-hidden="true">
              <Icon size={24} strokeWidth={1.8} />
            </span>
            <span className="pa-card__body">
              <span className="pa-card__title">{card.title}</span>
              <span className="pa-card__desc">{card.desc}</span>
            </span>
            <span className="pa-card__cta">{t('platform.cards.open')} →</span>
          </button>
        );
      })}
    </section>
  );
}

interface ViewerDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** Filter / search / action toolbar rendered above the content. */
  toolbar?: ReactNode;
  /** Sticky footer content — usually a Pagination or action buttons. */
  footer?: ReactNode;
  state?: 'loading' | 'error' | 'ready';
  empty?: boolean;
  emptyTitle?: string;
  onRefresh?: () => void;
  children: ReactNode;
}

/**
 * Standard Action Viewer surface: workspace-sized dialog, internal scroll,
 * toolbar slot, loading/error/empty states and a sticky footer.
 */
export function ViewerDialog({
  open,
  onClose,
  title,
  description,
  toolbar,
  footer,
  state = 'ready',
  empty = false,
  emptyTitle,
  onRefresh,
  children,
}: ViewerDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="workspace"
      footer={
        <div className="pa-dialog-footer">
          {onRefresh ? (
            <Button variant="secondary" className="btn--sm" onClick={onRefresh}>
              {t('platform.viewer.refresh')}
            </Button>
          ) : null}
          <span className="pa-dialog-footer__spacer" />
          {footer}
        </div>
      }
    >
      {toolbar ? <div className="pa-toolbar">{toolbar}</div> : null}
      {state === 'loading' ? (
        <div className="pa-state" aria-busy="true">
          <Spinner label={t('platform.viewer.loading')} />
        </div>
      ) : state === 'error' ? (
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      ) : empty ? (
        <EmptyState title={emptyTitle ?? t('platform.viewer.empty')} />
      ) : (
        children
      )}
    </Dialog>
  );
}

interface FormDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  state?: 'loading' | 'error' | 'ready';
  onRefresh?: () => void;
  children: ReactNode;
}

/** Standard Action Form surface: workspace-sized dialog with scrollable body. */
export function FormDialog({
  open,
  onClose,
  title,
  description,
  state = 'ready',
  onRefresh,
  children,
}: FormDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="workspace"
      footer={
        onRefresh ? (
          <div className="pa-dialog-footer">
            <Button variant="secondary" className="btn--sm" onClick={onRefresh}>
              {t('platform.viewer.refresh')}
            </Button>
          </div>
        ) : undefined
      }
    >
      {state === 'loading' ? (
        <div className="pa-state" aria-busy="true">
          <Spinner label={t('platform.viewer.loading')} />
        </div>
      ) : state === 'error' ? (
        <Alert tone="danger" title={t('platform.error.title')}>
          {t('platform.error.body')}
        </Alert>
      ) : (
        children
      )}
    </Dialog>
  );
}

/** Footer row used inside forms — sticky via .pa-form-actions. */
export function PaFormActions({ children }: { children: ReactNode }) {
  return <div className="pa-form-actions">{children}</div>;
}

/** Two-column field grid for related form fields inside dialogs. */
export function PaFormGrid({ children }: { children: ReactNode }) {
  return <div className="pa-form-grid">{children}</div>;
}

/** Key/value detail grid used by detail viewers. */
export function PaDetailGrid({ children }: { children: ReactNode }) {
  return <dl className="pa-detail">{children}</dl>;
}

export function PaDetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="pa-detail__item">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Render a paged API result's Pagination control for a ViewerDialog footer. */
export function PaPager({
  result,
  page,
  onPageChange,
}: {
  result: Paged<unknown> | null;
  page: number;
  onPageChange: (page: number) => void;
}) {
  if (!result) return null;
  const pageCount = Math.max(1, Math.ceil(result.total / result.pageSize));
  return <Pagination page={page} pageCount={pageCount} onPageChange={onPageChange} />;
}

import type { ReactNode } from 'react';
import { Dialog } from '../../../components/ui';
import { Skeleton } from '../../../components/ui';
import { Button } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';

interface ActionViewerProps {
  open: boolean;
  onClose: () => void;
  titleKey: TranslationKey;
  descriptionKey?: TranslationKey;
  descriptionParams?: Record<string, string | number>;
  children: ReactNode;
}

/**
 * Shared modal shell for every Overview action viewer — consistent title,
 * description, close button, backdrop and focus trap via the ui Dialog.
 * Viewers mount only while open, so their data hooks stay idle otherwise.
 */
export function ActionViewer({
  open,
  onClose,
  titleKey,
  descriptionKey,
  descriptionParams,
  children,
}: ActionViewerProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t(titleKey)}
      description={descriptionKey ? t(descriptionKey, descriptionParams) : undefined}
      size="workspace"
    >
      {children}
    </Dialog>
  );
}

type ViewerStatus = 'idle' | 'loading' | 'ready' | 'error';

interface ViewerBodyProps {
  status: ViewerStatus;
  isEmpty: boolean;
  emptyKey: TranslationKey;
  onRetry?: () => void;
  children: ReactNode;
}

/** Uniform loading / error / empty body for viewer lists. */
export function ViewerBody({ status, isEmpty, emptyKey, onRetry, children }: ViewerBodyProps) {
  const { t } = useTranslation();
  if (status === 'loading' || status === 'idle') {
    return (
      <div className="viewer-loading" role="status" aria-label={t('dashboard.loading')}>
        <Skeleton lines={5} height="2.6rem" />
      </div>
    );
  }
  if (status === 'error') {
    return (
      <div className="viewer-message">
        <p>{t('dashboard.viewer.error')}</p>
        {onRetry ? <Button onClick={onRetry}>{t('dashboard.error.retry')}</Button> : null}
      </div>
    );
  }
  if (isEmpty) {
    return <p className="viewer-message">{t(emptyKey)}</p>;
  }
  return <>{children}</>;
}

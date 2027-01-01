import type { ReactNode } from 'react';
import { Dialog } from '../../../components/ui';
import { useTranslation } from '../../../lib/i18n/i18n';
import type { TranslationKey } from '../../../lib/i18n/en';
import '../../money-management/money-management.css';
import '../reports.css';

/**
 * Shared shell for every Reports & Intelligence Action Viewer — the same
 * workspace Dialog used by Money Management and Stock Operations
 * (96vw / 1600px / 94dvh desktop, full-screen mobile via ui.css).
 * Viewers mount only while open so their data hooks stay idle otherwise.
 */
export function ReportViewerDialog({
  open,
  onClose,
  titleKey,
  descriptionKey,
  children,
}: {
  open: boolean;
  onClose: () => void;
  titleKey: TranslationKey;
  descriptionKey?: TranslationKey;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t(titleKey)}
      description={descriptionKey ? t(descriptionKey) : undefined}
      size="workspace"
    >
      <div className="ri-viewer" data-tour="report-viewer">
        {children}
      </div>
    </Dialog>
  );
}

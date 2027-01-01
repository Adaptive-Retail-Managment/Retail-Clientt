import { Link } from 'react-router-dom';
import { useTranslation } from '../../../lib/i18n/i18n';
import { ActionViewer } from './ActionViewer';
import type { TranslationKey } from '../../../lib/i18n/en';

export interface AttentionEntry {
  id: string;
  labelKey: TranslationKey;
  count: number;
  to: string;
  tone: 'warning' | 'danger';
}

interface AttentionViewerProps {
  onClose: () => void;
  items: AttentionEntry[];
}

/**
 * Attention viewer — the same verified alerts shown on the Overview, each
 * linking to the relevant existing module/filter. No new workflows here.
 */
export function AttentionViewer({ onClose, items }: AttentionViewerProps) {
  const { t } = useTranslation();
  return (
    <ActionViewer
      open
      onClose={onClose}
      titleKey="dashboard.viewer.attention.title"
      descriptionKey="dashboard.viewer.attention.desc"
    >
      {items.length === 0 ? (
        <p className="viewer-message">{t('dashboard.viewer.empty.attention')}</p>
      ) : (
        <ul className="attention-list">
          {items.map((item) => (
            <li key={item.id} className="attention-item">
              <span
                className={`attention-dot attention-dot--${item.tone === 'danger' ? 'danger' : 'warning'}`}
                aria-hidden="true"
              />
              <div className="attention-item__main">
                <p className="attention-item__title">
                  {t(item.labelKey, { count: item.count })}
                </p>
              </div>
              <Link to={item.to} className="attention-item__link" onClick={onClose}>
                {t('dashboard.attention.open')}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </ActionViewer>
  );
}

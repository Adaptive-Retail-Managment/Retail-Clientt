import { useState } from 'react';
import { Activity, ScrollText } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { PlatformCardGrid, type PlatformCardItem } from '../components/platform-ui';
import { AuditLogsViewer, PlatformEventsViewer } from '../components/activity-surfaces';
import '../platform-admin.css';

type CardId = 'audit' | 'events';

/** Platform Activity module — two horizontal cards: audit logs + platform events. */
export function PlatformActivityPage() {
  const { t } = useTranslation();
  const [active, setActive] = useState<CardId | null>(null);
  const close = () => setActive(null);

  const cards: PlatformCardItem[] = [
    {
      id: 'audit',
      icon: ScrollText,
      title: t('platform.act.card.audit'),
      desc: t('platform.act.auditDesc'),
    },
    {
      id: 'events',
      icon: Activity,
      title: t('platform.act.card.events'),
      desc: t('platform.act.eventsDesc'),
    },
  ];

  return (
    <div className="page-stack platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.act.title')}</h1>
          <p className="page-header__sub">{t('platform.act.subtitle')}</p>
        </div>
      </header>

      <PlatformCardGrid cards={cards} onOpen={(id) => setActive(id as CardId)} />

      <AuditLogsViewer open={active === 'audit'} onClose={close} />
      <PlatformEventsViewer open={active === 'events'} onClose={close} />
    </div>
  );
}

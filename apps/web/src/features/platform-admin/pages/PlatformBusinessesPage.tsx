import { useState } from 'react';
import { Building2, ClipboardCheck, ListChecks, Search } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { PlatformCardGrid, type PlatformCardItem } from '../components/platform-ui';
import {
  BusinessesViewer,
  BusinessDetailsPanel,
  BusinessStatusPanel,
} from '../components/business-surfaces';
import '../platform-admin.css';

type CardId = 'all' | 'registrations' | 'status' | 'details';

/** Businesses module — four horizontal cards, each an Action Viewer or Form+Viewer. */
export function PlatformBusinessesPage() {
  const { t } = useTranslation();
  const [active, setActive] = useState<CardId | null>(null);
  const close = () => setActive(null);

  const cards: PlatformCardItem[] = [
    {
      id: 'all',
      icon: ListChecks,
      title: t('platform.biz.card.all'),
      desc: t('platform.biz.allDesc'),
    },
    {
      id: 'registrations',
      icon: ClipboardCheck,
      title: t('platform.biz.card.registrations'),
      desc: t('platform.biz.registrationsDesc'),
    },
    {
      id: 'status',
      icon: Building2,
      title: t('platform.biz.card.status'),
      desc: t('platform.biz.statusDesc'),
    },
    {
      id: 'details',
      icon: Search,
      title: t('platform.biz.card.details'),
      desc: t('platform.biz.detailsDesc'),
    },
  ];

  return (
    <div className="page-stack platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.businesses.title')}</h1>
          <p className="page-header__sub">{t('platform.businesses.subtitle')}</p>
        </div>
      </header>

      <PlatformCardGrid cards={cards} onOpen={(id) => setActive(id as CardId)} />

      <BusinessesViewer open={active === 'all'} onClose={close} />
      <BusinessesViewer open={active === 'registrations'} onClose={close} preset="registrations" />
      <BusinessStatusPanel open={active === 'status'} onClose={close} />
      <BusinessDetailsPanel open={active === 'details'} onClose={close} />
    </div>
  );
}

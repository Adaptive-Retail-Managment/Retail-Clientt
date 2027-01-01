import { useState } from 'react';
import { FileSearch, ListChecks, RefreshCw } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { PlatformCardGrid, type PlatformCardItem } from '../components/platform-ui';
import {
  PaymentDetailPanel,
  PaymentsViewer,
  ReconciliationPanel,
} from '../components/payment-surfaces';
import '../platform-admin.css';

type CardId = 'all' | 'details' | 'recon';

/** Payments module — three horizontal cards: viewer, detail viewer, reconciliation. */
export function PlatformPaymentsPage() {
  const { t } = useTranslation();
  const [active, setActive] = useState<CardId | null>(null);
  const close = () => setActive(null);

  const cards: PlatformCardItem[] = [
    {
      id: 'all',
      icon: ListChecks,
      title: t('platform.pay.card.all'),
      desc: t('platform.pay.allDesc'),
    },
    {
      id: 'details',
      icon: FileSearch,
      title: t('platform.pay.card.details'),
      desc: t('platform.pay.detailsDesc'),
    },
    {
      id: 'recon',
      icon: RefreshCw,
      title: t('platform.pay.card.recon'),
      desc: t('platform.pay.reconDesc'),
    },
  ];

  return (
    <div className="page-stack platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.payments.title')}</h1>
          <p className="page-header__sub">{t('platform.payments.subtitle')}</p>
        </div>
      </header>

      <PlatformCardGrid cards={cards} onOpen={(id) => setActive(id as CardId)} />

      <PaymentsViewer open={active === 'all'} onClose={close} />
      <PaymentDetailPanel open={active === 'details'} onClose={close} />
      <ReconciliationPanel open={active === 'recon'} onClose={close} />
    </div>
  );
}

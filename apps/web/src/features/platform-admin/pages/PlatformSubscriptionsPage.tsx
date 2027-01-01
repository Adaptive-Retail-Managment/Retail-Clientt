import { useState } from 'react';
import { CreditCard, LayoutGrid, ListChecks, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { PlatformCardGrid, type PlatformCardItem } from '../components/platform-ui';
import {
  EntitlementsViewer,
  PlansViewer,
  SubscriptionManagementPanel,
  SubscriptionsViewer,
} from '../components/subscription-surfaces';
import '../platform-admin.css';

type CardId = 'overview' | 'plans' | 'manage' | 'entitlements';

/** Subscriptions & Plans module — four horizontal cards. */
export function PlatformSubscriptionsPage() {
  const { t } = useTranslation();
  const [active, setActive] = useState<CardId | null>(null);
  const close = () => setActive(null);

  const cards: PlatformCardItem[] = [
    {
      id: 'overview',
      icon: ListChecks,
      title: t('platform.subs.card.overview'),
      desc: t('platform.subs.overviewDesc'),
    },
    {
      id: 'plans',
      icon: LayoutGrid,
      title: t('platform.subs.card.plans'),
      desc: t('platform.subs.plansDesc'),
    },
    {
      id: 'manage',
      icon: SlidersHorizontal,
      title: t('platform.subs.card.manage'),
      desc: t('platform.subs.manageDesc'),
    },
    {
      id: 'entitlements',
      icon: CreditCard,
      title: t('platform.subs.card.entitlements'),
      desc: t('platform.subs.entitlementsDesc'),
    },
  ];

  return (
    <div className="page-stack platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.subscriptions.title')}</h1>
          <p className="page-header__sub">{t('platform.subscriptions.subtitle')}</p>
        </div>
      </header>

      <PlatformCardGrid cards={cards} onOpen={(id) => setActive(id as CardId)} />

      <SubscriptionsViewer open={active === 'overview'} onClose={close} />
      <PlansViewer open={active === 'plans'} onClose={close} />
      <SubscriptionManagementPanel open={active === 'manage'} onClose={close} />
      <EntitlementsViewer open={active === 'entitlements'} onClose={close} />
    </div>
  );
}

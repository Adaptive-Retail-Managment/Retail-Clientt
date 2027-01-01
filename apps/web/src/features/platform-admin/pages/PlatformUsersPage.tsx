import { useState } from 'react';
import { ListChecks, ShieldCheck, UserCog } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { PlatformCardGrid, type PlatformCardItem } from '../components/platform-ui';
import { PlatformAccessPanel, UserStatusPanel, UsersViewer } from '../components/user-surfaces';
import '../platform-admin.css';

type CardId = 'all' | 'manage' | 'access';

/** Users module — three horizontal cards: viewer, account form+viewer, platform access. */
export function PlatformUsersPage() {
  const { t } = useTranslation();
  const [active, setActive] = useState<CardId | null>(null);
  const close = () => setActive(null);

  const cards: PlatformCardItem[] = [
    {
      id: 'all',
      icon: ListChecks,
      title: t('platform.users.card.all'),
      desc: t('platform.users.allDesc'),
    },
    {
      id: 'manage',
      icon: UserCog,
      title: t('platform.users.card.manage'),
      desc: t('platform.users.manageDesc'),
    },
    {
      id: 'access',
      icon: ShieldCheck,
      title: t('platform.users.card.access'),
      desc: t('platform.users.accessDesc'),
    },
  ];

  return (
    <div className="page-stack platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.users.title')}</h1>
          <p className="page-header__sub">{t('platform.users.subtitle')}</p>
        </div>
      </header>

      <PlatformCardGrid cards={cards} onOpen={(id) => setActive(id as CardId)} />

      <UsersViewer open={active === 'all'} onClose={close} />
      <UserStatusPanel open={active === 'manage'} onClose={close} />
      <PlatformAccessPanel open={active === 'access'} onClose={close} />
    </div>
  );
}

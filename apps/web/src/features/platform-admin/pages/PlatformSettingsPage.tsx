import { useState } from 'react';
import { Blocks, Settings2, ShieldCheck } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { PlatformCardGrid, type PlatformCardItem } from '../components/platform-ui';
import {
  AdministrationViewer,
  IntegrationsViewer,
  SettingsPanel,
} from '../components/settings-surfaces';
import '../platform-admin.css';

type CardId = 'config' | 'integrations' | 'admin';

/** Platform Settings module — three horizontal cards: config form, integrations, administration. */
export function PlatformSettingsPage() {
  const { t } = useTranslation();
  const [active, setActive] = useState<CardId | null>(null);
  const close = () => setActive(null);

  const cards: PlatformCardItem[] = [
    {
      id: 'config',
      icon: Settings2,
      title: t('platform.set.card.config'),
      desc: t('platform.set.configDesc'),
    },
    {
      id: 'integrations',
      icon: Blocks,
      title: t('platform.set.card.integrations'),
      desc: t('platform.set.integrationsDesc'),
    },
    {
      id: 'admin',
      icon: ShieldCheck,
      title: t('platform.set.card.admin'),
      desc: t('platform.set.adminDesc'),
    },
  ];

  return (
    <div className="page-stack platform-content">
      <header className="page-header">
        <div>
          <h1>{t('platform.settings.title')}</h1>
          <p className="page-header__sub">{t('platform.settings.subtitle')}</p>
        </div>
      </header>

      <PlatformCardGrid cards={cards} onOpen={(id) => setActive(id as CardId)} />

      <SettingsPanel open={active === 'config'} onClose={close} />
      <IntegrationsViewer open={active === 'integrations'} onClose={close} />
      <AdministrationViewer open={active === 'admin'} onClose={close} />
    </div>
  );
}

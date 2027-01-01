/**
 * People & Branch Management module — exactly three functional cards:
 * Employees, Branches and Roles & Access. Each card offers View plus a
 * contextual action (Add / Invite) that opens the workspace dialog
 * straight into the matching form. Attendance is intentionally not part
 * of this module; salary payments live in Money Management.
 */
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Building2, ShieldCheck, Users } from 'lucide-react';
import { useTranslation } from '../../../lib/i18n/i18n';
import { useActivePermissions } from '../../../app/hooks/use-permissions';
import { EmployeesPanel } from '../../employees/components/EmployeesPanel';
import { BranchesPanel } from '../components/BranchesPanel';
import { RolesAccessPanel } from '../components/RolesAccessPanel';
import '../people-branch.css';

type PanelId = 'employees' | 'branches' | 'roles';
type CardAction = 'view' | 'add' | 'invite';

interface ActivePanel {
  panel: PanelId;
  action: CardAction;
}

const PANELS: PanelId[] = ['employees', 'branches', 'roles'];

const CARDS: {
  id: PanelId;
  icon: typeof Users;
  titleKey:
    | 'peopleBranch.cards.employees.title'
    | 'peopleBranch.cards.branches.title'
    | 'peopleBranch.cards.roles.title';
  descKey:
    | 'peopleBranch.cards.employees.desc'
    | 'peopleBranch.cards.branches.desc'
    | 'peopleBranch.cards.roles.desc';
  /** Permission required for the card's write action (view is always allowed). */
  managePermission: string;
  action: Exclude<CardAction, 'view'>;
  actionKey: 'peopleBranch.add' | 'peopleBranch.invite';
}[] = [
  {
    id: 'employees',
    icon: Users,
    titleKey: 'peopleBranch.cards.employees.title',
    descKey: 'peopleBranch.cards.employees.desc',
    managePermission: 'employees.manage',
    action: 'add',
    actionKey: 'peopleBranch.add',
  },
  {
    id: 'branches',
    icon: Building2,
    titleKey: 'peopleBranch.cards.branches.title',
    descKey: 'peopleBranch.cards.branches.desc',
    managePermission: 'branch.manage',
    action: 'add',
    actionKey: 'peopleBranch.add',
  },
  {
    id: 'roles',
    icon: ShieldCheck,
    titleKey: 'peopleBranch.cards.roles.title',
    descKey: 'peopleBranch.cards.roles.desc',
    managePermission: 'employees.manage',
    action: 'invite',
    actionKey: 'peopleBranch.invite',
  },
];

export function PeopleBranchPage() {
  const { t } = useTranslation();
  const { can } = useActivePermissions();
  const [searchParams, setSearchParams] = useSearchParams();
  const param = searchParams.get('panel');
  const initial: PanelId | null = PANELS.includes(param as PanelId) ? (param as PanelId) : null;
  const [active, setActive] = useState<ActivePanel | null>(() =>
    initial ? { panel: initial, action: 'view' } : null,
  );

  const open = (panel: PanelId, action: CardAction) => {
    setActive({ panel, action });
    const next = new URLSearchParams(searchParams);
    next.set('panel', panel);
    setSearchParams(next, { replace: true });
  };

  const close = () => {
    setActive(null);
    const next = new URLSearchParams(searchParams);
    next.delete('panel');
    setSearchParams(next, { replace: true });
  };

  return (
    <div className="page-stack pb-home">
      <header className="page-header">
        <div>
          <h1>{t('nav.peopleBranch')}</h1>
          <p className="page-header__sub">{t('peopleBranch.subtitle')}</p>
        </div>
      </header>

      <section className="pb-cards" aria-label={t('nav.peopleBranch')}>
        {CARDS.map((card) => {
          const Icon = card.icon;
          const canManage = can(card.managePermission);
          return (
            <div key={card.id} className="pb-card" data-tour={`pb-card-${card.id}`}>
              <div className="pb-card__head">
                <span className="pb-card__icon" aria-hidden="true">
                  <Icon size={24} strokeWidth={1.8} />
                </span>
                <div>
                  <div className="pb-card__title">{t(card.titleKey)}</div>
                  <div className="pb-card__desc">{t(card.descKey)}</div>
                </div>
              </div>
              <div className="pb-card__actions">
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  aria-label={`${t(card.titleKey)} — ${t('peopleBranch.view')}`}
                  onClick={() => open(card.id, 'view')}
                >
                  {t('peopleBranch.view')}
                </button>
                {canManage ? (
                  <button
                    type="button"
                    className="btn btn--sm"
                    data-tour={
                      card.id === 'employees'
                        ? 'pb-card-employees-open'
                        : card.id === 'branches'
                          ? 'pb-card-branches-open'
                          : 'pb-card-roles-open'
                    }
                    aria-label={`${t(card.titleKey)} — ${t(card.actionKey)}`}
                    onClick={() => open(card.id, card.action)}
                  >
                    {t(card.actionKey)}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </section>

      <p className="pb-home__note">{t('peopleBranch.note')}</p>

      <EmployeesPanel
        open={active?.panel === 'employees'}
        onClose={close}
        autoAction={active?.panel === 'employees' ? active.action : 'view'}
      />
      <BranchesPanel
        open={active?.panel === 'branches'}
        onClose={close}
        autoAction={active?.panel === 'branches' ? active.action : 'view'}
      />
      <RolesAccessPanel
        open={active?.panel === 'roles'}
        onClose={close}
        autoAction={active?.panel === 'roles' ? active.action : 'view'}
      />
    </div>
  );
}

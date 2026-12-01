import type { ReactNode } from 'react';

interface TabsProps {
  tabs: { id: string; label: ReactNode }[];
  active: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}

/** Accessible tab strip (selection only — panels rendered by caller). */
export function Tabs({ tabs, active, onChange, ariaLabel }: TabsProps) {
  return (
    <div className="tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className="tabs__tab"
          data-active={active === tab.id || undefined}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

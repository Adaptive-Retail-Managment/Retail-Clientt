import type { ReactNode } from 'react';

interface SkeletonProps {
  width?: string;
  height?: string;
  lines?: number;
}

/** Loading placeholder — use while real data is fetching. */
export function Skeleton({ width = '100%', height = '1rem', lines = 1 }: SkeletonProps) {
  return (
    <>
      {Array.from({ length: lines }, (_, i) => (
        <span
          key={i}
          className="skeleton"
          style={{ width: i === lines - 1 && lines > 1 ? '60%' : width, height }}
          aria-hidden="true"
        />
      ))}
    </>
  );
}

/** Dropdown menu built on <details> — keyboard accessible, no JS needed. */
export function Dropdown({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <details className="dropdown">
      <summary className="dropdown__trigger">{label}</summary>
      <div className="dropdown__menu" role="menu">
        {children}
      </div>
    </details>
  );
}

/** CSS-only tooltip wrapper: wraps trigger, shows hint on hover/focus. */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <span className="tooltip">
      {children}
      <span className="tooltip__bubble" role="tooltip">
        {label}
      </span>
    </span>
  );
}

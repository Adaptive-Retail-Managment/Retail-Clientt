interface BrandMarkProps {
  className?: string;
}

/**
 * Original geometric brand mark: a hexagonal outline containing a faceted
 * "peak" — the platform's retail-tech motif. Pure line work in
 * `currentColor`, so it works on any brand surface.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {/* Outer hexagon */}
      <path d="M16 3.5 26.5 9.75v10.5L16 26.5 5.5 20.25V9.75L16 3.5Z" />
      {/* Inner facet — rising peak */}
      <path d="M16 10.5 21.5 16 16 21.5 10.5 16 16 10.5Z" />
      <path d="M10.5 16h11" />
      <path d="M16 10.5v11" opacity="0.45" />
    </svg>
  );
}

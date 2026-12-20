interface BrandMarkProps {
  className?: string;
}

/**
 * Official MODERN-MANAGE brand mark: stylized geometric M monogram with
 * stacked retail layers and an upward growth chevron on Midnight Navy.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <img
      className={className}
      src="/modern-manage-logo.jpg"
      alt=""
      aria-hidden="true"
      style={{
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        borderRadius: 'inherit',
        display: 'block',
      }}
    />
  );
}

interface BrandMarkProps {
  size?: number;
}

export function BrandMark({ size = 18 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="3" y="4" width="18" height="2.5" rx="1" fill="currentColor" />
      <rect x="3" y="17.5" width="18" height="2.5" rx="1" fill="currentColor" />
      <rect x="4.5" y="9" width="15" height="6" rx="1.5" stroke="currentColor" strokeWidth="1.75" />
      <rect x="8.5" y="11" width="7" height="2" rx="0.75" fill="var(--action-primary)" />
    </svg>
  );
}

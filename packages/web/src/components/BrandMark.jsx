export default function BrandMark({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="8" style={{ stroke: 'var(--color-accent)' }} strokeWidth="1.5" />
      <path d="M10.5 23.5V8.5h5.1a4.3 4.3 0 0 1 0 8.6h-5.1" style={{ stroke: 'var(--color-text)' }} strokeWidth="2.1" strokeLinecap="square" />
      <path d="M15.2 17.1 19.6 23.5" style={{ stroke: 'var(--color-text)' }} strokeWidth="2.1" strokeLinecap="square" />
    </svg>
  );
}

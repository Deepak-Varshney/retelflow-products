/** A wristband strip closed by its clasp. Same drawing as icon.svg. */
export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`${className} shrink-0`} aria-hidden>
      <rect width="64" height="64" rx="16" fill="#0f5e78" />
      <g transform="rotate(-32 32 32)">
        <path d="M16 22h22v20H16a10 10 0 0 1 0-20z" fill="#fff" />
        <path d="M41 22h7a10 10 0 0 1 0 20h-7z" fill="#8fd6ec" />
        <circle cx="17" cy="32" r="3.4" fill="#0f5e78" />
        <circle cx="48" cy="32" r="3.4" fill="#0f5e78" />
      </g>
    </svg>
  );
}

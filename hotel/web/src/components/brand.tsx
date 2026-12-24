/** A brass key tag on its hook. The same drawing as app/icon.svg. */
export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`${className} shrink-0`} aria-hidden>
      <rect width="64" height="64" rx="15" fill="#7c1f32" />
      <g transform="rotate(-9 32 14)">
        <path fill="#d9a94c" fillRule="evenodd" d="M29 12h6a11 11 0 0 1 11 11v24a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V23a11 11 0 0 1 11-11Zm3 5.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z" />
        <path fill="#7c1f32" d="M24 32h16v4H24zm0 8h10v4H24z" />
      </g>
      <path d="M32 21.5V9" stroke="#f6eeee" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** A tick across the margin of a ruled page. Same drawing as app/icon.svg. */
export function BrandMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={`${className} shrink-0 rounded-[22%]`} aria-hidden>
      <rect width="64" height="64" fill="#2152c4" />
      <path d="M0 20h64M0 34h64M0 48h64" stroke="#fff" strokeOpacity=".22" strokeWidth="2" />
      <path d="M21 0v64" stroke="#ff8b93" strokeWidth="3" />
      <path d="M12 33l13 14 27-31" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

import { isChristmas } from '@/lib/season';

/** A hat for the logo's corner, over Christmas only. */
export default function SantaHat() {
  if (!isChristmas(new Date())) return null;
  return (
    <svg className="santa-hat" viewBox="0 0 32 26" aria-hidden="true">
      <path
        d="M4 20C5 10 11 3 18 3c6 0 9 4 10 10l-4 1c-1-2-2-3-3-3 2 3 3 6 3 9Z"
        fill="#d8323c"
      />
      <path d="M18 3c6 0 9 4 10 10l-4 1c-1-5-3-9-8-10.7Z" fill="#b3232d" />
      <rect x="1.5" y="18" width="25" height="6.5" rx="3.25" fill="#f7f8f9" />
      <circle cx="27" cy="14.5" r="3.5" fill="#f7f8f9" />
    </svg>
  );
}

import { isChristmas } from '@/lib/season';

/** The logo's hat, over Christmas only. `.brand-mark` makes the room for it. */
export default function SantaHat() {
  if (!isChristmas(new Date())) return null;
  return (
    <svg
      className="santa-hat"
      viewBox="0 0 64 48"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="santa-red"
          x1="16"
          y1="8"
          x2="48"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#ff5252" />
          <stop offset=".48" stopColor="#dc2626" />
          <stop offset="1" stopColor="#8b1218" />
        </linearGradient>
        <linearGradient
          id="santa-light"
          x1="22"
          y1="6"
          x2="36"
          y2="28"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#ff8a8a" stopOpacity=".7" />
          <stop offset="1" stopColor="#ff8a8a" stopOpacity="0" />
        </linearGradient>
        <linearGradient
          id="santa-crease"
          x1="30"
          y1="14"
          x2="45"
          y2="31"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#5e0b10" stopOpacity=".65" />
          <stop offset="1" stopColor="#5e0b10" stopOpacity="0" />
        </linearGradient>
        <linearGradient
          id="santa-tip"
          x1="36"
          y1="12"
          x2="54"
          y2="26"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#f03838" />
          <stop offset=".65" stopColor="#c81e24" />
          <stop offset="1" stopColor="#99141a" />
        </linearGradient>
        <linearGradient
          id="santa-brim"
          x1="32"
          y1="31"
          x2="32"
          y2="46"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#fff" />
          <stop offset=".65" stopColor="#ebf0f5" />
          <stop offset="1" stopColor="#c9d3df" />
        </linearGradient>
        <radialGradient id="santa-pom" cx=".38" cy=".32" r=".68">
          <stop stopColor="#fff" />
          <stop offset=".7" stopColor="#edf2f7" />
          <stop offset="1" stopColor="#bfcad8" />
        </radialGradient>
      </defs>
      <path
        d="M12.5 36C12 19 20 5 35 6C45 6.8 51.5 15 53 26.5L43.5 36Z"
        fill="url(#santa-red)"
      />
      <path
        d="M16 33C16 20 22 8.5 34 8.5C38.5 8.5 42 10.5 44.5 13.5C38 11.5 30 13 24 21C21.5 24.5 19.5 29 19 33Z"
        fill="url(#santa-light)"
      />
      <path
        d="M31.5 15.5C38 15.8 44.5 20.5 47 29.5L42.5 33.5C39.5 26 35.5 20.5 30 18.5Z"
        fill="url(#santa-crease)"
      />
      <path
        d="M31 7.2C41 7.5 49.5 14 52.5 25.5L45.8 27.5C43.5 20.2 38.8 16.2 32.5 15.5C30.8 15.3 29.5 14.5 29 13.2C28.2 11 29.2 7.1 31 7.2Z"
        fill="url(#santa-tip)"
      />
      <path
        d="M12.5 32.5C22 29.5 36 29.5 44.5 32.5L45 36H12Z"
        fill="#5e0b10"
        fillOpacity=".32"
      />
      <circle cx="51.5" cy="27.5" r="6.5" fill="url(#santa-pom)" />
      <circle cx="48.5" cy="25" r="3" fill="#fff" fillOpacity=".55" />
      <path
        d="M9.5 39.5C9.5 35.5 12.2 32.8 15.8 32.8C17.2 31.2 19.5 30.6 21.8 31.2C24 29.8 27 29.6 29.5 30.5C32 29.4 35.5 29.5 38 30.8C40.6 30 43.5 30.6 45.5 32.2C48.5 32 51.5 33.8 52.8 36.2C54 37.5 54.5 39.2 54 41C53.2 43.8 50.5 45.2 47.2 44.8C44.5 46 41 45.8 38.2 44.8C35.2 46 31.2 46.2 28 45C24.8 46 21 45.8 18.2 44.6C14.8 45.6 10.8 44 9.8 41.2C9.6 40.6 9.5 40.1 9.5 39.5Z"
        fill="url(#santa-brim)"
      />
      <path
        d="M14.5 35C18.5 32.6 25 31.8 32 31.8C39 31.8 45.5 32.8 49.5 35.2"
        stroke="#fff"
        strokeWidth="1.6"
        strokeLinecap="round"
        opacity=".85"
      />
    </svg>
  );
}

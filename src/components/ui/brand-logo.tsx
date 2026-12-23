import { useId } from "react";

/**
 * Custom All Your Needs brand mark — geometric "A" open-folio monogram
 * on Deep Oxford Navy with a terracotta bookmark ribbon.
 */
export function BrandLogo({
  size = 32,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  const uid = useId().replace(/:/g, "");
  const gradId = `ayn-grad-${uid}`;
  const clipId = `ayn-clip-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#254874" />
          <stop offset="100%" stopColor="#162C49" />
        </linearGradient>
        <clipPath id={clipId}>
          <rect width="64" height="64" rx="15" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect width="64" height="64" fill={`url(#${gradId})`} />
        <rect
          x="3.5"
          y="3.5"
          width="57"
          height="57"
          rx="12"
          fill="none"
          stroke="#FCF9F4"
          strokeOpacity="0.14"
          strokeWidth="1"
        />
        <path d="M44.5 0 H52.5 V18 L48.5 14.4 L44.5 18 Z" fill="#D46B2E" />
        <path
          d="M32 22 V47.5"
          stroke="#FCF9F4"
          strokeOpacity="0.2"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
        <path
          d="M18.2 44.6 L30.3 17.5 C30.9 16.1 33.1 16.1 33.7 17.5 L45.8 44.6"
          fill="none"
          stroke="#FCF9F4"
          strokeWidth="4.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M22.2 37.2 Q32 32.8 41.8 37.2"
          fill="none"
          stroke="#FCF9F4"
          strokeWidth="3.6"
          strokeLinecap="round"
        />
        <path
          d="M16.5 49.6 Q24.5 46.6 32 49.6 Q39.5 46.6 47.5 49.6"
          fill="none"
          stroke="#D46B2E"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

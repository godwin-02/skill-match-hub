import { useId } from "react";

interface LogoProps {
  size?: number;
  showName?: boolean;
  className?: string;
}

/**
 * SkillSync brand logo.
 * Each instance gets unique SVG defs IDs to prevent gradient/filter collisions
 * when multiple <Logo> appear on the same page (nav + footer + auth, etc.)
 */
export const Logo = ({ size = 36, showName = true, className = "" }: LogoProps) => {
  const uid = useId().replace(/:/g, "");
  const gId   = `ss-g-${uid}`;
  const riId  = `ss-ri-${uid}`;
  const fsId  = `ss-fs-${uid}`;
  const sgId  = `ss-sg-${uid}`;

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <defs>
          <linearGradient id={gId} x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
            <stop offset="0%"   stopColor="#3730a3" />
            <stop offset="25%"  stopColor="#4f46e5" />
            <stop offset="50%"  stopColor="#6d28d9" />
            <stop offset="75%"  stopColor="#7c3aed" />
            <stop offset="100%" stopColor="#9333ea" />
          </linearGradient>

          <radialGradient id={riId} cx="50%" cy="30%" r="60%">
            <stop offset="0%"   stopColor="rgba(255,255,255,0.12)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </radialGradient>

          <filter id={fsId} x="-50%" y="-50%" width="200%" height="200%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="rgba(0,0,0,0.15)" />
          </filter>

          <filter id={sgId} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="0.8" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        {/* Background */}
        <g filter={`url(#${fsId})`}>
          <rect width="48" height="48" rx="13" fill={`url(#${gId})`} />
          <rect width="48" height="48" rx="13" fill={`url(#${riId})`} />
        </g>

        {/* Border */}
        <rect x="1" y="1" width="46" height="46" rx="12" fill="none"
          stroke="rgba(255,255,255,0.08)" strokeWidth="1" />

        {/* S letterform */}
        <g filter={`url(#${sgId})`}>
          <path
            d="M13.5 15.5C13.5 13.843 14.843 12.5 16.5 12.5H31.5C33.157 12.5 34.5 13.843 34.5 15.5C34.5 17.157 33.157 18.5 31.5 18.5H16.5C14.843 18.5 13.5 19.843 13.5 21.5C13.5 23.157 14.843 24.5 16.5 24.5H31.5C33.157 24.5 34.5 25.843 34.5 27.5C34.5 29.157 33.157 30.5 31.5 30.5H16.5C14.843 30.5 13.5 31.843 13.5 33.5C13.5 35.157 14.843 36.5 16.5 36.5H31.5C33.157 36.5 34.5 35.157 34.5 33.5"
            stroke="white"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Accent dots */}
        <circle cx="37" cy="11" r="2.8" fill="#f59e0b" />
        <circle cx="37" cy="11" r="1.4" fill="rgba(255,255,255,0.4)" />
        <circle cx="11" cy="37" r="1.2" fill="rgba(255,255,255,0.25)" />
        <circle cx="37" cy="37" r="0.8" fill="rgba(255,255,255,0.2)" />
        <circle cx="11" cy="11" r="0.6" fill="rgba(255,255,255,0.15)" />
      </svg>

      {showName && (
        <span className="font-display font-bold text-xl tracking-tight bg-gradient-to-r from-indigo-700 via-purple-600 to-violet-600 bg-clip-text text-transparent">
          SkillSync
        </span>
      )}
    </span>
  );
};

import React from 'react';

export const TelebirrLogo: React.FC<{ className?: string; compact?: boolean }> = ({
  className = '',
  compact = false,
}) => (
  <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
    {/* Telebirr Ethio Telecom Official-Style Emblem: Blue & Green dynamic mobile-money ring */}
    <svg
      viewBox="0 0 48 48"
      className="w-9 h-9 shrink-0"
      aria-label="telebirr logo"
      role="img"
    >
      <defs>
        <linearGradient id="telebirrBlue" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0088E8" />
          <stop offset="100%" stopColor="#0055A5" />
        </linearGradient>
        <linearGradient id="telebirrGreen" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#6AB42D" />
          <stop offset="100%" stopColor="#9ED442" />
        </linearGradient>
      </defs>
      <rect x="0.75" y="0.75" width="46.5" height="46.5" rx="11.25" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
      <path
        d="M24 7C14.611 7 7 14.611 7 24c0 5.11 2.256 9.692 5.826 12.804l4.08-4.536A10.96 10.96 0 0 1 13 24c0-6.075 4.925-11 11-11 3.746 0 7.055 1.872 9.044 4.732l5.252-3.285C35.225 9.95 29.96 7 24 7Z"
        fill="url(#telebirrBlue)"
      />
      <path
        d="M39.98 18.234l-5.747 2.267A10.95 10.95 0 0 1 35 24c0 6.075-4.925 11-11 11-2.507 0-4.817-.84-6.667-2.253l-4.01 4.6A16.92 16.92 0 0 0 24 41c9.389 0 17-7.611 17-17 0-2.012-.355-3.94-1.02-5.766Z"
        fill="url(#telebirrGreen)"
      />
      <path
        d="M21.5 18.5h5v2.8h-1.8v8.4c0 .8.45 1.15 1.15 1.15.32 0 .58-.05.85-.14v2.45c-.48.2-1.1.32-1.82.32-2.18 0-3.38-1.2-3.38-3.48v-8.7h-1.5v-2.8h1.5Z"
        fill="#0066B3"
      />
    </svg>
    {!compact && (
      <div className="flex flex-col leading-none">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-lg font-extrabold tracking-tight text-[#0088E8]">
            tele<span className="text-[#8DC63F]">birr</span>
          </span>
          <span className="text-xs font-semibold text-slate-600">ቴሌብር</span>
        </div>
        <span className="text-[11px] text-slate-500 font-medium mt-0.5">ethio telecom</span>
      </div>
    )}
  </div>
);

export const CbeBankLogo: React.FC<{ className?: string; compact?: boolean }> = ({
  className = '',
  compact = false,
}) => (
  <div className={`inline-flex items-center gap-2.5 select-none ${className}`}>
    {/* Commercial Bank of Ethiopia Official-Style Purple & Gold Emblem */}
    <svg
      viewBox="0 0 48 48"
      className="w-9 h-9 shrink-0"
      aria-label="Commercial Bank of Ethiopia CBE logo"
      role="img"
    >
      <defs>
        <linearGradient id="cbePurple" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#7C228E" />
          <stop offset="100%" stopColor="#4F115C" />
        </linearGradient>
        <linearGradient id="cbeGold" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F5C443" />
          <stop offset="100%" stopColor="#C99212" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="12" fill="url(#cbePurple)" />
      {/* Outer Gold Emblem Ring */}
      <circle cx="24" cy="24" r="15.5" fill="none" stroke="url(#cbeGold)" strokeWidth="2.4" />
      {/* Radiating Sun / Arch Pillar Crest */}
      <path
        d="M15 31c0-5.2 4.03-9.5 9-9.5s9 4.3 9 9.5H15Z"
        fill="none"
        stroke="url(#cbeGold)"
        strokeWidth="2"
      />
      <path d="M24 12v6M17.2 14.5l3.2 4.8M30.8 14.5l-3.2 4.8M12.8 20.5l5 2.4M35.2 20.5l-5 2.4" stroke="url(#cbeGold)" strokeWidth="1.9" strokeLinecap="round" />
      <text
        x="24"
        y="30.2"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="7.2"
        fontWeight="800"
        fontFamily="Outfit, sans-serif"
        letterSpacing="0.8"
      >
        CBE
      </text>
    </svg>
    {!compact && (
      <div className="flex flex-col leading-none">
        <div className="flex items-baseline gap-1.5">
          <span className="font-display text-base font-extrabold tracking-tight text-slate-900">
            CBE <span className="text-[#9A6B0A]">Bank</span>
          </span>
        </div>
        <span className="text-[11px] text-slate-500 font-medium mt-0.5">
          Commercial Bank of Ethiopia
        </span>
      </div>
    )}
  </div>
);

export const AviatorWordmark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    className={`font-display italic font-extrabold tracking-tight text-[#E50914] select-none ${className}`}
    style={{ letterSpacing: '-0.03em' }}
  >
    Aviator
  </span>
);

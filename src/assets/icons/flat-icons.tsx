import React from 'react';

export type FlatIconName =
  | 'dashboard'
  | 'sales'
  | 'pos'
  | 'money'
  | 'scan'
  | 'inventory'
  | 'purchases'
  | 'accounts'
  | 'shifts'
  | 'expenses'
  | 'users'
  | 'reports'
  | 'settings'
  | 'easy-load'
  | 'history'
  | 'empty'
  | 'receipt'
  | 'wallet'
  | 'profile'
  | 'activity'
  | 'branch'
  | 'audit'
  | 'shield';

export interface FlatSvgIconProps {
  name: FlatIconName;
  size?: number;
  className?: string;
}

/**
 * Local single-family Flat Business Icon Registry (24x24 grid, minimal flat duotone shapes).
 * Zero external runtime CDN dependencies.
 */
export const FlatSvgIcon: React.FC<FlatSvgIconProps> = ({
  name,
  size = 20,
  className = '',
}) => {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    xmlns: 'http://www.w3.org/2000/svg',
    className,
    'aria-hidden': true as const,
  };

  switch (name) {
    case 'dashboard':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="8" height="8" rx="2" fill="currentColor" opacity="0.9" />
          <rect x="13" y="3" width="8" height="5" rx="1.75" fill="currentColor" opacity="0.45" />
          <rect x="13" y="10" width="8" height="11" rx="2" fill="currentColor" opacity="0.9" />
          <rect x="3" y="13" width="8" height="8" rx="2" fill="currentColor" opacity="0.45" />
        </svg>
      );
    case 'sales':
    case 'pos':
      return (
        <svg {...common}>
          <path
            d="M4 5.5C4 4.67 4.67 4 5.5 4H18.5C19.33 4 20 4.67 20 5.5V9H4V5.5Z"
            fill="currentColor"
            opacity="0.4"
          />
          <rect x="3" y="8" width="18" height="12" rx="2" fill="currentColor" opacity="0.9" />
          <rect x="7" y="13" width="6" height="2" rx="1" fill="#FFFFFF" />
          <circle cx="16.5" cy="14" r="1.5" fill="#FFFFFF" />
        </svg>
      );
    case 'money':
      return (
        <svg {...common}>
          <rect x="2.5" y="6" width="19" height="12" rx="2.5" fill="currentColor" opacity="0.88" />
          <circle cx="12" cy="12" r="3" fill="#FFFFFF" />
          <circle cx="6.25" cy="12" r="1.15" fill="#FFFFFF" opacity="0.85" />
          <circle cx="17.75" cy="12" r="1.15" fill="#FFFFFF" opacity="0.85" />
        </svg>
      );
    case 'scan':
      return (
        <svg {...common}>
          <path
            d="M4 8V5.5C4 4.67 4.67 4 5.5 4H8M16 4H18.5C19.33 4 20 4.67 20 5.5V8M20 16V18.5C20 19.33 19.33 20 18.5 20H16M8 20H5.5C4.67 20 4 19.33 4 18.5V16"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <rect x="6.5" y="10.75" width="11" height="2.5" rx="1.25" fill="currentColor" opacity="0.85" />
        </svg>
      );
    case 'inventory':
      return (
        <svg {...common}>
          <path d="M12 2.5L20 6.8V17.2L12 21.5L4 17.2V6.8L12 2.5Z" fill="currentColor" opacity="0.85" />
          <path d="M12 2.5L20 6.8L12 11L4 6.8L12 2.5Z" fill="#FFFFFF" opacity="0.32" />
          <path d="M12 11V21.5" stroke="#FFFFFF" strokeWidth="1.6" strokeOpacity="0.7" />
        </svg>
      );
    case 'purchases':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="16" height="16" rx="2.5" fill="currentColor" opacity="0.88" />
          <path d="M8.5 9.5H15.5M8.5 13H13.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="16.5" cy="16.5" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'accounts':
    case 'wallet':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2.5" fill="currentColor" opacity="0.9" />
          <path d="M15 10H21V14H15C13.9 14 13 13.1 13 12C13 10.9 13.9 10 15 10Z" fill="#FFFFFF" opacity="0.9" />
          <circle cx="15.5" cy="12" r="1" fill="currentColor" />
        </svg>
      );
    case 'shifts':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" fill="currentColor" opacity="0.88" />
          <path d="M12 7.2V12.2L15.2 14.2" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'expenses':
      return (
        <svg {...common}>
          <path d="M6 3H18V21L15 19.2L12 21L9 19.2L6 21V3Z" fill="currentColor" opacity="0.88" />
          <path d="M9 8.5H15M9 12.5H13.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'users':
      return (
        <svg {...common}>
          <circle cx="9.5" cy="8.5" r="3.2" fill="currentColor" opacity="0.9" />
          <path d="M3.5 18.5C3.5 15.5 6.2 13.5 9.5 13.5C12.8 13.5 15.5 15.5 15.5 18.5V19.5H3.5V18.5Z" fill="currentColor" opacity="0.85" />
          <circle cx="16.8" cy="9.2" r="2.3" fill="currentColor" opacity="0.45" />
          <path d="M15.8 14C18.2 14.3 20.5 15.9 20.5 18.5V19.5H17" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
        </svg>
      );
    case 'reports':
      return (
        <svg {...common}>
          <rect x="4" y="13" width="3.8" height="7" rx="1.2" fill="currentColor" opacity="0.5" />
          <rect x="10.1" y="8" width="3.8" height="12" rx="1.2" fill="currentColor" opacity="0.82" />
          <rect x="16.2" y="4" width="3.8" height="16" rx="1.2" fill="currentColor" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common}>
          <rect x="4" y="6" width="16" height="2.4" rx="1.2" fill="currentColor" opacity="0.45" />
          <rect x="4" y="11" width="16" height="2.4" rx="1.2" fill="currentColor" opacity="0.7" />
          <rect x="4" y="16" width="16" height="2.4" rx="1.2" fill="currentColor" opacity="0.9" />
          <circle cx="9" cy="7.2" r="2.2" fill="currentColor" />
          <circle cx="15" cy="12.2" r="2.2" fill="currentColor" />
          <circle cx="10" cy="17.2" r="2.2" fill="currentColor" />
        </svg>
      );
    case 'easy-load':
      return (
        <svg {...common}>
          <rect x="6.5" y="2.5" width="11" height="19" rx="2.4" fill="currentColor" opacity="0.9" />
          <path d="M12.7 7L9.5 12.2H12L11.2 16.5L14.6 11.2H12.1L12.7 7Z" fill="#FFFFFF" />
        </svg>
      );
    case 'history':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" fill="currentColor" opacity="0.2" />
          <path
            d="M6.2 8.2C7.6 5.7 10.4 4.3 13.4 4.7C17 5.2 19.6 8.3 19.4 12C19.2 15.8 16.1 19 12 19C8.9 19 6.3 17 5.4 14.2"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path d="M12 8.5V12.2L14.5 13.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'receipt':
      return (
        <svg {...common}>
          <path d="M5 3H19V21L16.5 19.5L14 21L12 19.5L10 21L7.5 19.5L5 21V3Z" fill="currentColor" opacity="0.88" />
          <rect x="8" y="7" width="8" height="1.8" rx="0.9" fill="#FFFFFF" />
          <rect x="8" y="10.8" width="8" height="1.8" rx="0.9" fill="#FFFFFF" opacity="0.85" />
          <rect x="8" y="14.5" width="5" height="1.8" rx="0.9" fill="#FFFFFF" opacity="0.7" />
        </svg>
      );
    case 'profile':
      return (
        <svg {...common}>
          <circle cx="12" cy="8.2" r="3.8" fill="currentColor" opacity="0.9" />
          <path d="M4.5 19.2C4.5 15.8 7.8 13.6 12 13.6C16.2 13.6 19.5 15.8 19.5 19.2V20.2H4.5V19.2Z" fill="currentColor" opacity="0.82" />
        </svg>
      );
    case 'activity':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2.5" fill="currentColor" opacity="0.18" />
          <path d="M5.5 12.5H8.5L10.5 8L13.5 16L15.5 12.5H18.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'branch':
      return (
        <svg {...common}>
          <rect x="4" y="4" width="10" height="16" rx="1.8" fill="currentColor" opacity="0.88" />
          <rect x="14" y="9" width="6" height="11" rx="1.5" fill="currentColor" opacity="0.48" />
          <rect x="7" y="7.5" width="4" height="2" rx="0.6" fill="#FFFFFF" />
          <rect x="7" y="11.5" width="4" height="2" rx="0.6" fill="#FFFFFF" />
        </svg>
      );
    case 'audit':
      return (
        <svg {...common}>
          <rect x="4" y="3" width="16" height="18" rx="2.5" fill="currentColor" opacity="0.85" />
          <path d="M8.5 12.2L10.8 14.5L15.8 9.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 2.5L19.5 5.6V11.2C19.5 15.9 16.3 19.7 12 21.5C7.7 19.7 4.5 15.9 4.5 11.2V5.6L12 2.5Z" fill="currentColor" opacity="0.88" />
          <path d="M9.2 12L11.2 14L15 10" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'empty':
    default:
      return (
        <svg {...common}>
          <path d="M3 6.5C3 5.4 3.9 4.5 5 4.5H9.5L11.3 6.5H19C20.1 6.5 21 7.4 21 8.5V17.5C21 18.6 20.1 19.5 19 19.5H5C3.9 19.5 3 18.6 3 17.5V6.5Z" fill="currentColor" opacity="0.22" />
          <rect x="7" y="11" width="10" height="2" rx="1" fill="currentColor" opacity="0.65" />
        </svg>
      );
  }
};

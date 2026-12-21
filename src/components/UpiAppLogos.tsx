import React from 'react';
import { UpiAppDeepLinks } from '../utils/storeLogic';

export type UpiBrandApp = 'GPay' | 'Paytm';

export function GPayLogo({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <span
      className={`${className} inline-flex items-center justify-center rounded-full border border-[#E5E7EB] bg-white shadow-xs shrink-0`}
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        role="img"
        aria-label="Google Pay logo"
      >
        <path
          fill="#4285F4"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        />
        <path
          fill="#34A853"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="#FBBC05"
          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        />
        <path
          fill="#EA4335"
          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        />
      </svg>
    </span>
  );
}

export function PaytmLogo({ className = 'h-9' }: { className?: string }) {
  return (
    <span
      className={`${className} inline-flex items-center justify-center rounded-full border border-[#BAE6FD] bg-[#F5FBFF] px-2.5 shrink-0`}
    >
      <svg
        viewBox="0 0 72 24"
        className="h-4 w-auto"
        role="img"
        aria-label="Paytm logo"
      >
        <text
          x="36"
          y="16.5"
          textAnchor="middle"
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          fontSize="16"
          fontWeight="800"
          letterSpacing="-0.4"
        >
          <tspan fill="#002970">Pay</tspan>
          <tspan fill="#00BAF2">tm</tspan>
        </text>
        <rect x="8" y="20" width="29" height="2" rx="1" fill="#002970" />
        <rect x="39" y="20" width="25" height="2" rx="1" fill="#00BAF2" />
      </svg>
    </span>
  );
}

interface UpiQuickPayButtonsProps {
  upiAppLinks: UpiAppDeepLinks;
  formattedAmount: string;
  activeApp: string | null;
  onSelectApp: (app: UpiBrandApp) => void;
}

const UPI_BUTTONS: ReadonlyArray<{
  id: UpiBrandApp;
  linkKey: keyof Pick<UpiAppDeepLinks, 'gpay' | 'paytm'>;
  subtitle: string;
  activeClass: string;
  hoverClass: string;
  renderLogo: () => React.ReactNode;
}> = [
  {
    id: 'GPay',
    linkKey: 'gpay',
    subtitle: 'Pay UPI',
    activeClass: 'border-[#1A73E8] bg-[#EFF6FF] ring-1 ring-[#1A73E8]/35',
    hoverClass: 'hover:border-[#1A73E8] hover:bg-[#EFF6FF]/70',
    renderLogo: () => <GPayLogo className="h-9 w-9" />,
  },
  {
    id: 'Paytm',
    linkKey: 'paytm',
    subtitle: 'Pay UPI',
    activeClass: 'border-[#009CE0] bg-[#F0FAFF] ring-1 ring-[#009CE0]/35',
    hoverClass: 'hover:border-[#009CE0] hover:bg-[#F0FAFF]/70',
    renderLogo: () => <PaytmLogo className="h-9" />,
  },
];

export const UpiQuickPayButtons: React.FC<UpiQuickPayButtonsProps> = ({
  upiAppLinks,
  formattedAmount,
  activeApp,
  onSelectApp,
}) => {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold uppercase tracking-wider text-[#593E43]">
          Pay via UPI App
        </span>
        <span className="font-semibold text-[#B91C1C] tabular-nums">
          {formattedAmount} pre-filled
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {UPI_BUTTONS.map(({ id, linkKey, subtitle, activeClass, hoverClass, renderLogo }) => {
          const isSelected = activeApp === id;
          return (
            <a
              key={id}
              href={upiAppLinks[linkKey]}
              onClick={() => onSelectApp(id)}
              aria-label={`Pay ${formattedAmount} via ${id} UPI`}
              className={`group flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-center transition-colors ${
                isSelected
                  ? activeClass
                  : `border-[#EFE3E3] bg-white ${hoverClass}`
              }`}
            >
              {renderLogo()}
              <span className="text-xs font-bold text-[#241115] leading-tight">
                {id}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                {subtitle}
              </span>
            </a>
          );
        })}
      </div>
    </div>
  );
};

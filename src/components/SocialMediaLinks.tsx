import React from 'react';
import { getSocialLinks, SocialChannelLink } from '../utils/socialLinks';

function SocialBrandIcon({ id }: { id: SocialChannelLink['id'] }) {
  if (id === 'facebook') {
    return (
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4 shrink-0"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M13.5 22v-8.2h2.75l.41-3.2H13.5V8.55c0-.93.26-1.56 1.59-1.56h1.7V4.13c-.29-.04-1.31-.13-2.48-.13-2.46 0-4.14 1.5-4.14 4.25v2.35H7.4v3.2h2.77V22h3.33Z" />
      </svg>
    );
  }

  if (id === 'instagram') {
    return (
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <rect x="2.5" y="2.5" width="19" height="19" rx="5.2" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  if (id === 'pinterest') {
    return (
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4 shrink-0"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M12.02 2C6.5 2 2 6.48 2 12c0 4.24 2.65 7.86 6.39 9.29-.09-.78-.17-1.98.03-2.83.18-.77 1.18-5.01 1.18-5.01s-.3-.6-.3-1.49c0-1.4.81-2.44 1.82-2.44.86 0 1.27.64 1.27 1.42 0 .86-.55 2.15-.83 3.35-.24 1 .5 1.82 1.49 1.82 1.79 0 3.16-1.89 3.16-4.61 0-2.41-1.73-4.1-4.21-4.1-2.87 0-4.55 2.15-4.55 4.37 0 .87.33 1.8.75 2.3.08.1.09.19.07.29-.08.31-.25 1-.28 1.14-.04.19-.15.23-.34.14-1.26-.59-2.05-2.42-2.05-3.9 0-3.17 2.31-6.09 6.65-6.09 3.49 0 6.2 2.49 6.2 5.81 0 3.47-2.19 6.26-5.22 6.26-1.02 0-1.98-.53-2.31-1.15l-.63 2.39c-.23.88-.84 1.98-1.25 2.65.94.29 1.94.45 2.98.45 5.52 0 10-4.48 10-10S17.54 2 12.02 2Z" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12.04 2C6.54 2 2.08 6.45 2.08 11.94c0 1.94.56 3.76 1.53 5.29L2.6 21.5l4.39-.98a9.92 9.92 0 0 0 5.05 1.37h.01c5.49 0 9.95-4.46 9.95-9.95C22 6.45 17.53 2 12.04 2Zm5.8 14.08c-.24.69-1.42 1.32-1.97 1.4-.5.07-1.15.1-1.85-.12-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.9-4.29-5.05-4.49-.15-.2-1.21-1.6-1.21-3.06 0-1.45.76-2.17 1.03-2.46.27-.29.59-.37.79-.37.2 0 .39 0 .56.01.18.01.42-.07.66.5.24.59.83 2.04.9 2.19.08.15.13.32.03.52-.1.2-.15.32-.3.5-.15.17-.31.39-.44.52-.15.15-.3.31-.13.61.17.3.77 1.27 1.65 2.06 1.13 1.01 2.08 1.32 2.38 1.47.3.15.47.12.64-.08.17-.2.74-.86.94-1.16.2-.3.39-.25.66-.15.27.1 1.72.81 2.02.96.3.15.49.22.56.34.08.13.08.73-.17 1.42Z" />
    </svg>
  );
}

const ACCENT_STYLES: Record<SocialChannelLink['id'], string> = {
  facebook: 'hover:border-[#1877F2] hover:bg-[#1877F2]/10 hover:text-[#1877F2]',
  instagram: 'hover:border-[#C13584] hover:bg-[#C13584]/10 hover:text-[#C13584]',
  whatsapp: 'hover:border-[#16A34A] hover:bg-[#16A34A]/10 hover:text-[#15803D]',
  pinterest: 'hover:border-[#E60023] hover:bg-[#E60023]/10 hover:text-[#E60023]',
};

interface SocialMediaLinksProps {
  variant?: 'icon' | 'labeled';
  className?: string;
}

export const SocialMediaLinks: React.FC<SocialMediaLinksProps> = ({
  variant = 'icon',
  className = '',
}) => {
  const configuredWhatsApp =
    import.meta.env.VITE_WHATSAPP_URL || import.meta.env.VITE_WHATSAPP_NUMBER;
  const links = getSocialLinks(configuredWhatsApp);

  if (variant === 'labeled') {
    return (
      <div className={`flex flex-wrap items-center gap-2.5 ${className}`}>
        {links.map((item) => (
          <a
            key={item.id}
            href={item.href}
            {...(item.isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            aria-label={item.ariaLabel}
            title={item.label}
            className={`inline-flex items-center gap-2 rounded-lg border border-[#EFE3E3] bg-white px-3.5 py-2 text-xs font-semibold text-[#241115] transition-colors ${ACCENT_STYLES[item.id]}`}
          >
            <SocialBrandIcon id={item.id} />
            <span>{item.label}</span>
          </a>
        ))}
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      {links.map((item) => (
        <a
          key={item.id}
          href={item.href}
          {...(item.isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          aria-label={item.ariaLabel}
          title={item.label}
          className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] text-[#241115] transition-colors ${ACCENT_STYLES[item.id]}`}
        >
          <SocialBrandIcon id={item.id} />
        </a>
      ))}
    </div>
  );
};

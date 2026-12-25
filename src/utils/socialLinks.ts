export interface SocialChannelLink {
  id: 'facebook' | 'instagram' | 'whatsapp' | 'pinterest';
  label: string;
  ariaLabel: string;
  href: string;
  isExternal: boolean;
}

export const STORE_SUPPORT_EMAIL = 'kcross.net@gmail.com';
export const STORE_MAILTO_URL = `mailto:${STORE_SUPPORT_EMAIL}`;

export const FACEBOOK_URL =
  'https://www.facebook.com/share/1LpRc86hPZ/?mibextid=wwXIfr';

export const INSTAGRAM_URL =
  'https://www.instagram.com/kcrossindai.store?avpt=MTNuZm5rbXJxcnFrMw%3D%3D&utm_source=qr';

export const PINTEREST_URL =
  'https://in.pinterest.com/kcross_india_store/_profile/';

const DEFAULT_WHATSAPP_SHARE_TEXT =
  'Hello kcross india store, I would like to connect regarding your beauty & studio offerings (https://kcrossindia.store).';

export function buildWhatsAppUrl(rawNumberOrUrl?: unknown): string {
  if (typeof rawNumberOrUrl === 'string') {
    const trimmed = rawNumberOrUrl.trim();
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com|whatsapp\.com|chat\.whatsapp\.com)\//i.test(trimmed)) {
      return trimmed;
    }
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length >= 8 && digits.length <= 15) {
      return `https://wa.me/${digits}?text=${encodeURIComponent(
        'Hello kcross india store, I have a question about an order or product.'
      )}`;
    }
  }
  return `https://wa.me/?text=${encodeURIComponent(DEFAULT_WHATSAPP_SHARE_TEXT)}`;
}

export function getSocialLinks(whatsappOverride?: unknown): SocialChannelLink[] {
  return [
    {
      id: 'facebook',
      label: 'Facebook',
      ariaLabel: 'Follow kcross india store on Facebook',
      href: FACEBOOK_URL,
      isExternal: true,
    },
    {
      id: 'instagram',
      label: 'Instagram',
      ariaLabel: 'Follow kcross india store on Instagram',
      href: INSTAGRAM_URL,
      isExternal: true,
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      ariaLabel: 'Connect with kcross india store on WhatsApp',
      href: buildWhatsAppUrl(whatsappOverride),
      isExternal: true,
    },
    {
      id: 'pinterest',
      label: 'Pinterest',
      ariaLabel: 'Follow kcross india store on Pinterest',
      href: PINTEREST_URL,
      isExternal: true,
    },
  ];
}

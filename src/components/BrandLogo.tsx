import React, { useEffect, useState } from 'react';
import { getBrandLogoMeta } from '../utils/brandLogos';

interface BrandLogoProps {
  brandId: string;
  brandName: string;
  variant?: 'card' | 'flush';
}

const SERIF = '"Cormorant Garamond", Georgia, serif';
const SANS = '"Montserrat", system-ui, sans-serif';

export const BrandLogo: React.FC<BrandLogoProps> = ({
  brandId,
  brandName,
  variant = 'card',
}) => {
  const meta = getBrandLogoMeta(brandId);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [brandId, meta.logoUrl]);

  const renderSvg = () => {
    switch (brandId) {
      case 'olaplex':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Geometric bond-ring mark */}
            <circle cx="34" cy="36" r="14" fill="none" stroke="#111111" strokeWidth="2.5" />
            <line x1="25" y1="45" x2="43" y2="27" stroke="#111111" strokeWidth="2.2" />
            <circle cx="44" cy="26" r="3" fill="#111111" />
            <circle cx="24" cy="46" r="3" fill="#111111" />
            <text
              x="64"
              y="42"
              fill="#111111"
              fontFamily={SANS}
              fontSize="24"
              fontWeight="700"
              letterSpacing="5"
            >
              OLAPLEX
            </text>
            <line x1="64" y1="50" x2="236" y2="50" stroke="#D4D4D8" strokeWidth="1" />
            <text
              x="64"
              y="60"
              fill="#52525B"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="600"
              letterSpacing="2.4"
            >
              BOND BUILDING SCIENCE
            </text>
          </svg>
        );

      case 'davidoff':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <text
              x="130"
              y="36"
              textAnchor="middle"
              fill="#0C2D48"
              fontFamily={SERIF}
              fontSize="26"
              fontWeight="700"
              letterSpacing="4.5"
            >
              DAVIDOFF
            </text>
            <path
              d="M44 45 Q87 40 130 45 T216 45"
              fill="none"
              stroke="#2E5B88"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <text
              x="130"
              y="59"
              textAnchor="middle"
              fill="#2E5B88"
              fontFamily={SANS}
              fontSize="8"
              fontWeight="600"
              letterSpacing="3.5"
            >
              PARFUMS · GENÈVE
            </text>
          </svg>
        );

      case 'giorgio-armani':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Classic winged oval GA monogram */}
            <ellipse cx="130" cy="21" rx="18" ry="11" fill="#141414" />
            <path d="M107 18 L119 18 M109 22 L117 22 M141 18 L153 18 M143 22 L151 22" stroke="#FAF9F7" strokeWidth="1.4" />
            <text
              x="130"
              y="25"
              textAnchor="middle"
              fill="#FAF9F7"
              fontFamily={SERIF}
              fontSize="12"
              fontWeight="700"
              letterSpacing="1"
            >
              GA
            </text>
            <text
              x="130"
              y="49"
              textAnchor="middle"
              fill="#141414"
              fontFamily={SANS}
              fontSize="14.5"
              fontWeight="700"
              letterSpacing="3.2"
            >
              GIORGIO ARMANI
            </text>
            <text
              x="130"
              y="62"
              textAnchor="middle"
              fill="#6B6560"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="600"
              letterSpacing="3"
            >
              MILANO
            </text>
          </svg>
        );

      case 'versace':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Geometric Greek-key octagonal crest */}
            <circle cx="130" cy="19" r="13" fill="none" stroke="#B8933A" strokeWidth="1.8" />
            <circle cx="130" cy="19" r="9.2" fill="none" stroke="#B8933A" strokeWidth="1" strokeDasharray="3 2" />
            <text
              x="130"
              y="23"
              textAnchor="middle"
              fill="#B8933A"
              fontFamily={SERIF}
              fontSize="12"
              fontWeight="700"
            >
              V
            </text>
            <text
              x="130"
              y="50"
              textAnchor="middle"
              fill="#141414"
              fontFamily={SERIF}
              fontSize="24"
              fontWeight="700"
              letterSpacing="5.5"
            >
              VERSACE
            </text>
            <line x1="66" y1="57" x2="194" y2="57" stroke="#B8933A" strokeWidth="1.2" />
          </svg>
        );

      case 'creed':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Triple-plume royal crest */}
            <path
              d="M130 9 C126 14 126 20 130 23 C134 20 134 14 130 9 Z M121 12 C119 16 121 21 126 23 C126 19 124 15 121 12 Z M139 12 C141 16 139 21 134 23 C134 19 136 15 139 12 Z"
              fill="#A6813B"
            />
            <rect x="120" y="24" width="20" height="2.2" rx="1" fill="#A6813B" />
            <text
              x="92"
              y="22"
              textAnchor="end"
              fill="#A6813B"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="600"
              letterSpacing="1.5"
            >
              EST.
            </text>
            <text
              x="168"
              y="22"
              textAnchor="start"
              fill="#A6813B"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="600"
              letterSpacing="1.5"
            >
              1760
            </text>
            <text
              x="130"
              y="49"
              textAnchor="middle"
              fill="#161B26"
              fontFamily={SERIF}
              fontSize="26"
              fontWeight="700"
              letterSpacing="6"
            >
              CREED
            </text>
            <text
              x="130"
              y="62"
              textAnchor="middle"
              fill="#A6813B"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="600"
              letterSpacing="3"
            >
              HOUSE OF CREED · PARIS
            </text>
          </svg>
        );

      case 'cetaphil':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Clinical water-drop / derm circle emblem */}
            <circle cx="32" cy="34" r="14" fill="#005DAA" />
            <path d="M32 23.5 C32 23.5 25.5 31 25.5 36.2 A6.5 6.5 0 0 0 38.5 36.2 C38.5 31 32 23.5 32 23.5 Z" fill="#00A39B" />
            <circle cx="30" cy="36.5" r="1.6" fill="#FFFFFF" />
            <text
              x="56"
              y="40"
              fill="#005DAA"
              fontFamily={SANS}
              fontSize="25"
              fontWeight="700"
              letterSpacing="-0.5"
            >
              Cetaphil
            </text>
            <path d="M56 47 Q132 52 208 45" fill="none" stroke="#00A39B" strokeWidth="2.2" strokeLinecap="round" />
            <text
              x="57"
              y="60"
              fill="#4B6B8A"
              fontFamily={SANS}
              fontSize="6.5"
              fontWeight="600"
              letterSpacing="1.1"
            >
              DERMATOLOGIST RECOMMENDED
            </text>
          </svg>
        );

      case 'cerave':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <circle cx="44" cy="34" r="15" fill="#0B3B75" />
            <path d="M49 27 A8.5 8.5 0 1 0 49 41" fill="none" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
            <circle cx="51" cy="34" r="2.6" fill="#0095DA" />
            <text x="70" y="42" fontFamily={SANS} fontSize="27" fontWeight="800" letterSpacing="-0.6">
              <tspan fill="#0B3B75">Cera</tspan>
              <tspan fill="#0095DA">Ve</tspan>
            </text>
            <text
              x="71"
              y="56"
              fill="#3A5F8C"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="600"
              letterSpacing="1.2"
            >
              DEVELOPED WITH DERMATOLOGISTS
            </text>
          </svg>
        );

      case 'bioderma':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <ellipse cx="40" cy="33" rx="14" ry="10" fill="none" stroke="#0E2D5C" strokeWidth="2.4" />
            <ellipse cx="44" cy="35" rx="7" ry="5" fill="#D62839" opacity="0.9" />
            <text
              x="64"
              y="38"
              fill="#0E2D5C"
              fontFamily={SANS}
              fontSize="21"
              fontWeight="800"
              letterSpacing="2.2"
            >
              BIODERMA
            </text>
            <line x1="64" y1="45" x2="225" y2="45" stroke="#D62839" strokeWidth="1.5" />
            <text
              x="64"
              y="56"
              fill="#0E2D5C"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="600"
              letterSpacing="1.6"
            >
              LABORATOIRE DERMATOLOGIQUE
            </text>
          </svg>
        );

      case 'loreal-professionnel':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <text
              x="130"
              y="28"
              textAnchor="middle"
              fill="#111111"
              fontFamily={SERIF}
              fontSize="24"
              fontWeight="700"
              letterSpacing="4.5"
            >
              L&apos;ORÉAL
            </text>
            <line x1="56" y1="34" x2="204" y2="34" stroke="#111111" strokeWidth="1" />
            <text
              x="130"
              y="47"
              textAnchor="middle"
              fill="#111111"
              fontFamily={SANS}
              fontSize="10.5"
              fontWeight="700"
              letterSpacing="3"
            >
              PROFESSIONNEL
            </text>
            <text
              x="130"
              y="60"
              textAnchor="middle"
              fill="#52525B"
              fontFamily={SANS}
              fontSize="8"
              fontWeight="600"
              letterSpacing="4"
            >
              PARIS
            </text>
          </svg>
        );

      case 'schwarzkopf':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Iconic cameo silhouette badge */}
            <rect x="20" y="18" width="32" height="32" rx="4" fill="#111111" />
            <path
              d="M37 24 C32 24 29 27.5 29 32 C29 34.5 30.2 36.2 31 37.5 L30 43 L42 43 L40.5 38.5 C42 37.5 43.5 35.5 43.5 34 L44.8 33.5 L43.5 31.2 C43.2 26.8 40.8 24 37 24 Z"
              fill="#FFFFFF"
            />
            <text
              x="62"
              y="36"
              fill="#111111"
              fontFamily={SERIF}
              fontSize="21.5"
              fontWeight="700"
              letterSpacing="0.4"
            >
              Schwarzkopf
            </text>
            <line x1="62" y1="43" x2="228" y2="43" stroke="#111111" strokeWidth="1.2" />
            <text
              x="63"
              y="55"
              fill="#3F3F46"
              fontFamily={SANS}
              fontSize="8.2"
              fontWeight="700"
              letterSpacing="3.2"
            >
              PROFESSIONAL
            </text>
          </svg>
        );

      case 'alan-truman':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <polygon points="24,19 42,19 47,36 33,51 19,36" fill="#18181B" />
            <text
              x="33"
              y="39"
              textAnchor="middle"
              fill="#C97A40"
              fontFamily={SANS}
              fontSize="12.5"
              fontWeight="800"
            >
              AT
            </text>
            <text
              x="57"
              y="39"
              fill="#18181B"
              fontFamily={SANS}
              fontSize="15.5"
              fontWeight="800"
              letterSpacing="1.8"
            >
              ALAN TRUMAN
            </text>
            <line x1="57" y1="46" x2="232" y2="46" stroke="#C97A40" strokeWidth="1.6" />
            <text
              x="57"
              y="58"
              fill="#52525B"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="600"
              letterSpacing="2.1"
            >
              PROFESSIONAL STYLING TOOLS
            </text>
          </svg>
        );

      case 'sugar-cosmetics':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Tilted diamond lipstick-crown dot above SUGAR */}
            <polygon points="130,8 139,17 130,26 121,17" fill="#E11D48" />
            <text
              x="130"
              y="50"
              textAnchor="middle"
              fill="#111111"
              fontFamily={SANS}
              fontSize="27"
              fontWeight="800"
              letterSpacing="6"
            >
              SUGAR
            </text>
            <text
              x="130"
              y="62"
              textAnchor="middle"
              fill="#E11D48"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="3.5"
            >
              COSMETICS
            </text>
          </svg>
        );

      case 'aveeno':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            {/* Golden oat stalk botanical crest */}
            <path d="M44 50 C44 34 49 24 54 17" fill="none" stroke="#C29B59" strokeWidth="2" strokeLinecap="round" />
            <ellipse cx="43" cy="30" rx="3.5" ry="6" transform="rotate(-24 43 30)" fill="#C29B59" />
            <ellipse cx="52" cy="28" rx="3.2" ry="5.5" transform="rotate(24 52 28)" fill="#C29B59" />
            <ellipse cx="48" cy="20" rx="3" ry="5" transform="rotate(-12 48 20)" fill="#C29B59" />
            <text
              x="70"
              y="42"
              fill="#2C5E3B"
              fontFamily={SERIF}
              fontSize="30"
              fontWeight="700"
              letterSpacing="1"
            >
              Aveeno
            </text>
            <text
              x="72"
              y="56"
              fill="#8D6E34"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="2.4"
            >
              ACTIVE NATURALS · OATCARE
            </text>
          </svg>
        );

      case 'prada':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <polygon points="130,10 156,28 104,28" fill="none" stroke="#141115" strokeWidth="1.5" />
            <text
              x="130"
              y="51"
              textAnchor="middle"
              fill="#141115"
              fontFamily={SERIF}
              fontSize="27"
              fontWeight="700"
              letterSpacing="7"
            >
              PRADA
            </text>
            <text
              x="130"
              y="62"
              textAnchor="middle"
              fill="#C27D8C"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="3.8"
            >
              MILANO
            </text>
          </svg>
        );

      case 'john-varvatos':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <circle cx="38" cy="36" r="15" fill="#19222B" />
            <text
              x="38"
              y="40.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontFamily={SERIF}
              fontSize="14"
              fontWeight="700"
              letterSpacing="1"
            >
              JV
            </text>
            <text
              x="64"
              y="34"
              fill="#19222B"
              fontFamily={SANS}
              fontSize="15.5"
              fontWeight="700"
              letterSpacing="2"
            >
              JOHN VARVATOS
            </text>
            <line x1="64" y1="42" x2="232" y2="42" stroke="#3E6B89" strokeWidth="1.4" />
            <text
              x="64"
              y="54"
              fill="#3E6B89"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="600"
              letterSpacing="2.4"
            >
              NEW YORK · FRAGRANCES
            </text>
          </svg>
        );

      case 'coach':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <rect x="84" y="13" width="92" height="1.4" fill="#9A6B42" />
            <text
              x="130"
              y="43"
              textAnchor="middle"
              fill="#241B17"
              fontFamily={SERIF}
              fontSize="28"
              fontWeight="700"
              letterSpacing="5.5"
            >
              COACH
            </text>
            <text
              x="130"
              y="57"
              textAnchor="middle"
              fill="#9A6B42"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="3.5"
            >
              NEW YORK · EST. 1941
            </text>
          </svg>
        );

      case 'franck-olivier':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <text
              x="130"
              y="35"
              textAnchor="middle"
              fill="#2B1F1B"
              fontFamily={SERIF}
              fontSize="23"
              fontWeight="700"
              letterSpacing="1.6"
            >
              Franck Olivier
            </text>
            <line x1="54" y1="43" x2="206" y2="43" stroke="#A67C46" strokeWidth="1.2" />
            <text
              x="130"
              y="56"
              textAnchor="middle"
              fill="#A67C46"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="3.8"
            >
              PARIS · HAUTE PARFUMERIE
            </text>
          </svg>
        );

      case 'jimmy-choo':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <rect x="34" y="15" width="192" height="42" fill="none" stroke="#18181B" strokeWidth="1.2" />
            <text
              x="130"
              y="37"
              textAnchor="middle"
              fill="#18181B"
              fontFamily={SANS}
              fontSize="17"
              fontWeight="700"
              letterSpacing="4"
            >
              JIMMY CHOO
            </text>
            <text
              x="130"
              y="49"
              textAnchor="middle"
              fill="#71717A"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="600"
              letterSpacing="3.4"
            >
              LONDON
            </text>
          </svg>
        );

      case 'guy-laroche':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <circle cx="40" cy="36" r="14" fill="#111111" />
            <text
              x="40"
              y="40.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontFamily={SERIF}
              fontSize="13.5"
              fontWeight="700"
              letterSpacing="0.8"
            >
              GL
            </text>
            <text
              x="66"
              y="38"
              fill="#111111"
              fontFamily={SERIF}
              fontSize="22"
              fontWeight="700"
              letterSpacing="2"
            >
              GUY LAROCHE
            </text>
            <line x1="66" y1="45" x2="232" y2="45" stroke="#52525B" strokeWidth="1.1" />
            <text
              x="66"
              y="56"
              fill="#52525B"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="600"
              letterSpacing="3"
            >
              PARIS · PARFUMS
            </text>
          </svg>
        );

      case 'paco-rabanne':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <rect x="34" y="13" width="192" height="46" fill="none" stroke="#94783A" strokeWidth="1.2" />
            <text
              x="130"
              y="36"
              textAnchor="middle"
              fill="#141316"
              fontFamily={SANS}
              fontSize="16"
              fontWeight="800"
              letterSpacing="3.4"
            >
              PACO RABANNE
            </text>
            <line x1="68" y1="43" x2="192" y2="43" stroke="#94783A" strokeWidth="1" />
            <text
              x="130"
              y="53"
              textAnchor="middle"
              fill="#94783A"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="700"
              letterSpacing="3.5"
            >
              PARIS · PARFUMS
            </text>
          </svg>
        );

      case 'burberry':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <line x1="50" y1="14" x2="210" y2="14" stroke="#9C7B52" strokeWidth="1.5" />
            <text
              x="130"
              y="42"
              textAnchor="middle"
              fill="#231F20"
              fontFamily={SERIF}
              fontSize="24"
              fontWeight="700"
              letterSpacing="5.5"
            >
              BURBERRY
            </text>
            <text
              x="130"
              y="57"
              textAnchor="middle"
              fill="#9C7B52"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="4"
            >
              LONDON · ENGLAND
            </text>
          </svg>
        );

      case 'bvlgari':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <text
              x="130"
              y="40"
              textAnchor="middle"
              fill="#161616"
              fontFamily={SERIF}
              fontSize="29"
              fontWeight="700"
              letterSpacing="6.5"
            >
              BVLGARI
            </text>
            <line x1="58" y1="48" x2="202" y2="48" stroke="#B4914B" strokeWidth="1.4" />
            <text
              x="130"
              y="60"
              textAnchor="middle"
              fill="#B4914B"
              fontFamily={SANS}
              fontSize="7.5"
              fontWeight="700"
              letterSpacing="4"
            >
              ROMA · PARFUMS
            </text>
          </svg>
        );

      case 'armaf':
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <polygon points="130,10 140,20 130,30 120,20" fill="none" stroke="#A16227" strokeWidth="1.6" />
            <circle cx="130" cy="20" r="3" fill="#A16227" />
            <text
              x="130"
              y="51"
              textAnchor="middle"
              fill="#1D1917"
              fontFamily={SANS}
              fontSize="24"
              fontWeight="800"
              letterSpacing="7"
            >
              ARMAF
            </text>
            <text
              x="130"
              y="62"
              textAnchor="middle"
              fill="#A16227"
              fontFamily={SANS}
              fontSize="7"
              fontWeight="700"
              letterSpacing="3"
            >
              STERLING PARFUMERIE
            </text>
          </svg>
        );

      case 'azzaro':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="130" cy="18" r="7" fill="none" stroke="#9A6F2E" strokeWidth="1.6" />
            <line x1="90" y1="18" x2="117" y2="18" stroke="#9A6F2E" strokeWidth="1.2" />
            <line x1="143" y1="18" x2="170" y2="18" stroke="#9A6F2E" strokeWidth="1.2" />
            <text x="130" y="47" textAnchor="middle" fill="#1D1916" fontFamily={SANS} fontSize="25" fontWeight="800" letterSpacing="6">
              AZZARO
            </text>
            <text x="130" y="60" textAnchor="middle" fill="#9A6F2E" fontFamily={SANS} fontSize="7.5" fontWeight="700" letterSpacing="3.5">
              PARIS
            </text>
          </svg>
        );

      case 'the-ordinary':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="14" width="204" height="44" fill="none" stroke="#18181B" strokeWidth="1.4" />
            <text x="130" y="37" textAnchor="middle" fill="#18181B" fontFamily={SANS} fontSize="19" fontWeight="700" letterSpacing="1.8">
              The Ordinary.
            </text>
            <text x="130" y="50" textAnchor="middle" fill="#52525B" fontFamily={SANS} fontSize="6.8" fontWeight="600" letterSpacing="2.2">
              CLINICAL FORMULATIONS WITH INTEGRITY
            </text>
          </svg>
        );

      case 'carmex':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="34" y="14" width="192" height="44" rx="10" fill="#FACC15" stroke="#991B1B" strokeWidth="2.2" />
            <text x="130" y="42" textAnchor="middle" fill="#991B1B" fontFamily={SANS} fontSize="25" fontWeight="800" letterSpacing="2.5">
              CARMEX
            </text>
            <text x="130" y="53" textAnchor="middle" fill="#7F1D1D" fontFamily={SANS} fontSize="6.5" fontWeight="700" letterSpacing="2">
              SOOTHING LIP CARE · EST. 1937
            </text>
          </svg>
        );

      case 'avene':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <path d="M40 44 Q52 24 64 44" fill="none" stroke="#D96B43" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="52" cy="25" r="3" fill="#0E4C75" />
            <text x="76" y="34" fill="#0E4C75" fontFamily={SANS} fontSize="8" fontWeight="600" letterSpacing="2.2">
              EAU THERMALE
            </text>
            <text x="76" y="53" fill="#D96B43" fontFamily={SERIF} fontSize="26" fontWeight="700" letterSpacing="3">
              Avène
            </text>
          </svg>
        );

      case 'aveeno-baby':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <path d="M36 48 C36 33 41 24 46 18" fill="none" stroke="#C29B59" strokeWidth="2" strokeLinecap="round" />
            <ellipse cx="36" cy="29" rx="3.2" ry="5.5" transform="rotate(-22 36 29)" fill="#C29B59" />
            <ellipse cx="45" cy="27" rx="3" ry="5" transform="rotate(22 45 27)" fill="#C29B59" />
            <text x="60" y="40" fill="#2C5E3B" fontFamily={SERIF} fontSize="25" fontWeight="700" letterSpacing="0.8">
              Aveeno
            </text>
            <text x="155" y="40" fill="#4B7F6E" fontFamily={SANS} fontSize="15" fontWeight="700" letterSpacing="2">
              BABY
            </text>
            <text x="61" y="55" fill="#4B7F6E" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2">
              PEDIATRICIAN RECOMMENDED
            </text>
          </svg>
        );

      case 'dove-baby':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <path d="M126 14 C132 10 142 12 146 18 C139 20 132 20 126 14 Z" fill="#C89B3C" />
            <text x="130" y="44" textAnchor="middle" fill="#005A8D" fontFamily={SERIF} fontSize="28" fontStyle="italic" fontWeight="700">
              Baby Dove
            </text>
            <text x="130" y="58" textAnchor="middle" fill="#4B6B8A" fontFamily={SANS} fontSize="7" fontWeight="600" letterSpacing="2.4">
              HYPOALLERGENIC SKIN CARE
            </text>
          </svg>
        );

      case 'carolina-herrera':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="130" cy="19" r="11" fill="#A81C34" />
            <text x="130" y="23" textAnchor="middle" fill="#FFFFFF" fontFamily={SERIF} fontSize="10.5" fontWeight="700" letterSpacing="0.8">
              CH
            </text>
            <text x="130" y="48" textAnchor="middle" fill="#181416" fontFamily={SERIF} fontSize="20" fontWeight="700" letterSpacing="2.4">
              CAROLINA HERRERA
            </text>
            <text x="130" y="61" textAnchor="middle" fill="#A81C34" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3.4">
              NEW YORK · 212
            </text>
          </svg>
        );

      case 'calvin-klein':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="48" y="44" fill="#14171A" fontFamily={SANS} fontSize="26" fontWeight="800" letterSpacing="-1">
              cK
            </text>
            <line x1="88" y1="20" x2="88" y2="52" stroke="#CBD5E1" strokeWidth="1.5" />
            <text x="100" y="38" fill="#14171A" fontFamily={SANS} fontSize="17" fontWeight="600" letterSpacing="1.6">
              Calvin Klein
            </text>
            <text x="100" y="51" fill="#475569" fontFamily={SANS} fontSize="7" fontWeight="600" letterSpacing="3">
              FRAGRANCES
            </text>
          </svg>
        );


      case 'bigen':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="44" y="16" width="172" height="36" rx="4" fill="#1F1E1C" />
            <text x="130" y="41" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="23" fontWeight="800" letterSpacing="5">
              Bigen
            </text>
            <text x="130" y="62" textAnchor="middle" fill="#B45309" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="2.6">
              HOYU JAPAN · HAIR &amp; BEARD
            </text>
          </svg>
        );

      case 'wella-professionals':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <path d="M110 17 Q130 10 150 17" fill="none" stroke="#7F1D1D" strokeWidth="2.2" />
            <text x="130" y="42" textAnchor="middle" fill="#7F1D1D" fontFamily={SANS} fontSize="24" fontWeight="800" letterSpacing="5">
              WELLA
            </text>
            <text x="130" y="56" textAnchor="middle" fill="#B07D2B" fontFamily={SANS} fontSize="8" fontWeight="700" letterSpacing="3.4">
              PROFESSIONALS
            </text>
          </svg>
        );

      case 'hugo-boss':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="130" y="43" textAnchor="middle" fill="#141416" fontFamily={SANS} fontSize="29" fontWeight="800" letterSpacing="7">
              BOSS
            </text>
            <line x1="68" y1="50" x2="192" y2="50" stroke="#141416" strokeWidth="1.4" />
            <text x="130" y="61" textAnchor="middle" fill="#52525B" fontFamily={SANS} fontSize="7.5" fontWeight="700" letterSpacing="3.8">
              HUGO BOSS PARFUMS
            </text>
          </svg>
        );

      case 'brut':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <polygon points="130,10 144,22 130,30 116,22" fill="#9A7D3A" />
            <text x="130" y="52" textAnchor="middle" fill="#144D31" fontFamily={SANS} fontSize="26" fontWeight="800" letterSpacing="6.5">
              BRUT
            </text>
            <text x="130" y="63" textAnchor="middle" fill="#9A7D3A" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3.2">
              PARIS · ORIGINAL
            </text>
          </svg>
        );

      case 'chanel':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <path d="M127 12 A8 8 0 1 0 127 26" fill="none" stroke="#111111" strokeWidth="2.4" />
            <path d="M133 12 A8 8 0 1 1 133 26" fill="none" stroke="#111111" strokeWidth="2.4" />
            <text x="130" y="50" textAnchor="middle" fill="#111111" fontFamily={SANS} fontSize="24" fontWeight="700" letterSpacing="7">
              CHANEL
            </text>
            <text x="130" y="62" textAnchor="middle" fill="#52525B" fontFamily={SANS} fontSize="7.5" fontWeight="600" letterSpacing="3.8">
              PARIS
            </text>
          </svg>
        );

      case 'cleo-pro':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="44" cy="36" r="14" fill="#1E1B18" />
            <text x="44" y="40.5" textAnchor="middle" fill="#FDE68A" fontFamily={SERIF} fontSize="13.5" fontWeight="700">
              CP
            </text>
            <text x="70" y="38" fill="#1E1B18" fontFamily={SANS} fontSize="22" fontWeight="800" letterSpacing="2.4">
              CLEO PRO.
            </text>
            <line x1="70" y1="45" x2="226" y2="45" stroke="#B45309" strokeWidth="1.5" />
            <text x="70" y="56" fill="#B45309" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2.2">
              PROFESSIONAL SALON COLOUR
            </text>
          </svg>
        );

      case 'chicco':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="48" cy="34" r="14" fill="#004B8D" />
            <circle cx="54" cy="28" r="3.5" fill="#E11D48" />
            <text x="46" y="39" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="15" fontWeight="800">
              c
            </text>
            <text x="72" y="42" fill="#004B8D" fontFamily={SANS} fontSize="28" fontWeight="800" letterSpacing="1.2">
              chicco
            </text>
            <text x="73" y="56" fill="#475569" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2">
              BABY MOMENTS · ITALY
            </text>
          </svg>
        );

      case 'colorbar':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="34" y="15" width="192" height="6" rx="3" fill="#DB2777" />
            <text x="130" y="45" textAnchor="middle" fill="#18181B" fontFamily={SANS} fontSize="24" fontWeight="800" letterSpacing="4">
              COLORBAR
            </text>
            <text x="130" y="59" textAnchor="middle" fill="#DB2777" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="3.2">
              COSMETICS · NEW DELHI
            </text>
          </svg>
        );

      case 'chopard':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="60" y1="14" x2="200" y2="14" stroke="#B08941" strokeWidth="1.2" />
            <text x="130" y="43" textAnchor="middle" fill="#1C1917" fontFamily={SERIF} fontSize="28" fontStyle="italic" fontWeight="700" letterSpacing="1.8">
              Chopard
            </text>
            <text x="130" y="58" textAnchor="middle" fill="#B08941" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="3.8">
              GENÈVE · PARFUMS
            </text>
          </svg>
        );

      case 'cetaphil-baby':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="30" cy="34" r="13" fill="#005DAA" />
            <path d="M30 24.5 C30 24.5 24.5 31 24.5 35.8 A5.5 5.5 0 0 0 35.5 35.8 C35.5 31 30 24.5 30 24.5 Z" fill="#00A39B" />
            <text x="51" y="40" fill="#005DAA" fontFamily={SANS} fontSize="21" fontWeight="700" letterSpacing="-0.3">
              Cetaphil
            </text>
            <text x="150" y="40" fill="#00A39B" fontFamily={SANS} fontSize="14" fontWeight="800" letterSpacing="2">
              BABY
            </text>
            <text x="52" y="55" fill="#4B6B8A" fontFamily={SANS} fontSize="6.8" fontWeight="600" letterSpacing="1.6">
              ORGANIC CALENDULA &amp; SHEA CARE
            </text>
          </svg>
        );

      case 'ogx':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <ellipse cx="42" cy="36" rx="14" ry="11" fill="none" stroke="#0F766E" strokeWidth="2.4" />
            <path d="M42 26 C38 32 38 40 42 46 C46 40 46 32 42 26 Z" fill="#0F766E" opacity="0.22" />
            <text x="68" y="44" fill="#1F1C18" fontFamily={SANS} fontSize="30" fontWeight="800" letterSpacing="3">
              ogx
            </text>
            <text x="148" y="34" fill="#0F766E" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="2.2">
              BEAUTY PURE
            </text>
            <text x="148" y="46" fill="#52525B" fontFamily={SANS} fontSize="7.2" fontWeight="600" letterSpacing="2.2">
              AND SIMPLE
            </text>
          </svg>
        );

      case '4711':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="44" y="10" width="172" height="52" rx="4" fill="#003B73" stroke="#C59B3B" strokeWidth="2" />
            <rect x="49" y="14" width="162" height="44" rx="2" fill="none" stroke="#C59B3B" strokeWidth="0.9" opacity="0.7" />
            <text x="130" y="42" textAnchor="middle" fill="#F8E7B9" fontFamily={SERIF} fontSize="29" fontWeight="700" letterSpacing="4">
              4711
            </text>
            <text x="130" y="54" textAnchor="middle" fill="#C59B3B" fontFamily={SANS} fontSize="6.4" fontWeight="700" letterSpacing="2.4">
              ECHT KÖLNISCH WASSER · 1792
            </text>
          </svg>
        );

      case 'revlon':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="130" y="40" textAnchor="middle" fill="#111111" fontFamily={SANS} fontSize="26" fontWeight="800" letterSpacing="5.5">
              REVLON
            </text>
            <line x1="48" y1="48" x2="212" y2="48" stroke="#D61F3C" strokeWidth="2" />
            <text x="130" y="60" textAnchor="middle" fill="#D61F3C" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="3">
              COLORSILK &amp; TOP SPEED · NYC
            </text>
          </svg>
        );

      case 'marc-anthony':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="34" cy="36" r="14" fill="#18181B" />
            <text x="34" y="40.5" textAnchor="middle" fill="#FACC15" fontFamily={SANS} fontSize="11.5" fontWeight="800" letterSpacing="0.8">
              MA
            </text>
            <text x="58" y="37" fill="#18181B" fontFamily={SANS} fontSize="16" fontWeight="800" letterSpacing="1.6">
              MARC ANTHONY
            </text>
            <line x1="58" y1="44" x2="232" y2="44" stroke="#CA8A04" strokeWidth="1.6" />
            <text x="58" y="56" fill="#71717A" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2">
              TRUE PROFESSIONAL · SALON CARE
            </text>
          </svg>
        );

      case 'mothercare':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="34" cy="34" r="13" fill="#0284C7" />
            <path d="M34 40 C28 36 26 31 29 28.5 C31.5 26.5 34 29 34 30.5 C34 29 36.5 26.5 39 28.5 C42 31 40 36 34 40 Z" fill="#FB7185" />
            <text x="56" y="40" fill="#0284C7" fontFamily={SANS} fontSize="22" fontWeight="800" letterSpacing="0.6">
              mothercare
            </text>
            <text x="57" y="54" fill="#64748B" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="2">
              ALL WE KNOW · BABY CARE UK
            </text>
          </svg>
        );

      case 'luxliss-professional':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="20" width="32" height="32" rx="6" fill="#2B2118" stroke="#A16207" strokeWidth="1.5" />
            <text x="44" y="41" textAnchor="middle" fill="#FDE68A" fontFamily={SERIF} fontSize="14" fontWeight="700" letterSpacing="1">
              LX
            </text>
            <text x="72" y="38" fill="#2B2118" fontFamily={SERIF} fontSize="22" fontWeight="700" letterSpacing="3.4">
              LUXLISS
            </text>
            <line x1="72" y1="44" x2="230" y2="44" stroke="#A16207" strokeWidth="1.4" />
            <text x="72" y="56" fill="#A16207" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="2.4">
              KERATIN PROFESSIONAL CARE
            </text>
          </svg>
        );

      case 'mirabelle':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="40" cy="36" r="13" fill="none" stroke="#DB2777" strokeWidth="1.8" />
            <path d="M40 27 C36 33 36 39 40 45 C44 39 44 33 40 27 Z" fill="#DB2777" opacity="0.3" />
            <text x="64" y="41" fill="#9D174D" fontFamily={SERIF} fontSize="25" fontWeight="700" letterSpacing="1.8">
              Mirabelle
            </text>
            <text x="65" y="55" fill="#BE185D" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="2.4">
              KOREA · ESSENCE SHEET MASKS
            </text>
          </svg>
        );

      case 'dunhill':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="60" y1="16" x2="200" y2="16" stroke="#8B6532" strokeWidth="1.2" />
            <text x="130" y="42" textAnchor="middle" fill="#1C1917" fontFamily={SERIF} fontSize="27" fontWeight="700" letterSpacing="4.5">
              dunhill
            </text>
            <text x="130" y="56" textAnchor="middle" fill="#8B6532" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="3.8">
              LONDON · SIGNATURE
            </text>
          </svg>
        );

      case 'fendi':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="44" y="13" width="172" height="46" fill="none" stroke="#C59B27" strokeWidth="1.4" />
            <text x="130" y="41" textAnchor="middle" fill="#1E1B18" fontFamily={SANS} fontSize="25" fontWeight="800" letterSpacing="7">
              FENDI
            </text>
            <text x="130" y="53" textAnchor="middle" fill="#C59B27" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="4">
              ROMA
            </text>
          </svg>
        );

      case 'jus-parfums':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="48" cy="36" r="14" fill="#5B21B6" />
            <circle cx="48" cy="36" r="5" fill="#EA580C" />
            <text x="72" y="39" fill="#5B21B6" fontFamily={SANS} fontSize="21" fontWeight="800" letterSpacing="2.4">
              J.U.S
            </text>
            <text x="145" y="39" fill="#EA580C" fontFamily={SERIF} fontSize="20" fontWeight="700" letterSpacing="1.2">
              PARFUMS
            </text>
            <text x="73" y="54" fill="#6D28D9" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="2.6">
              PARIS · JOYEUX ULTRA SENSORIEL
            </text>
          </svg>
        );

      case 'jovoy-paris':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <polygon points="130,10 137,18 130,26 123,18" fill="#991B1B" />
            <text x="130" y="48" textAnchor="middle" fill="#1F1B1D" fontFamily={SERIF} fontSize="25" fontWeight="700" letterSpacing="5.5">
              JOVOY
            </text>
            <text x="130" y="61" textAnchor="middle" fill="#991B1B" fontFamily={SANS} fontSize="7.2" fontWeight="700" letterSpacing="3.8">
              PARFUMEUR · PARIS
            </text>
          </svg>
        );

      case 'nasomatto':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="30" y="16" width="200" height="40" fill="#111111" />
            <text x="130" y="39" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="18" fontWeight="800" letterSpacing="4.2">
              NASOMATTO
            </text>
            <text x="130" y="50" textAnchor="middle" fill="#D6D3D1" fontFamily={SANS} fontSize="6.8" fontWeight="600" letterSpacing="3">
              EXTRAIT DE PARFUM
            </text>
          </svg>
        );

      case 'sisley':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="130" y="40" textAnchor="middle" fill="#27272A" fontFamily={SERIF} fontSize="30" fontStyle="italic" fontWeight="700" letterSpacing="3">
              Sisley
            </text>
            <line x1="66" y1="47" x2="194" y2="47" stroke="#A16207" strokeWidth="1.2" />
            <text x="130" y="59" textAnchor="middle" fill="#A16207" fontFamily={SANS} fontSize="7.5" fontWeight="700" letterSpacing="4.2">
              PARIS · HAUTE PARFUMERIE
            </text>
          </svg>
        );

      case 'tom-ford':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="13" width="204" height="46" fill="none" stroke="#14110F" strokeWidth="1.5" />
            <text x="130" y="38" textAnchor="middle" fill="#14110F" fontFamily={SANS} fontSize="22" fontWeight="800" letterSpacing="5.5">
              TOM FORD
            </text>
            <line x1="62" y1="44" x2="198" y2="44" stroke="#A17C47" strokeWidth="1.1" />
            <text x="130" y="54" textAnchor="middle" fill="#A17C47" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3.4">
              PRIVATE BLEND · SIGNATURE
            </text>
          </svg>
        );

      case 'van-cleef-arpels':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="130" cy="18" r="7" fill="none" stroke="#B8933A" strokeWidth="1.4" />
            <text x="130" y="45" textAnchor="middle" fill="#142230" fontFamily={SERIF} fontSize="20" fontWeight="700" letterSpacing="1.8">
              Van Cleef &amp; Arpels
            </text>
            <text x="130" y="58" textAnchor="middle" fill="#B8933A" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3.4">
              HAUTE PARFUMERIE · PARIS
            </text>
          </svg>
        );

      case 'yves-saint-laurent':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="38" cy="36" r="14" fill="#111111" stroke="#B8933A" strokeWidth="1.3" />
            <text x="38" y="40" textAnchor="middle" fill="#FDE68A" fontFamily={SERIF} fontSize="11.5" fontWeight="700" letterSpacing="0.8">
              YSL
            </text>
            <text x="64" y="38" fill="#111111" fontFamily={SERIF} fontSize="19" fontWeight="700" letterSpacing="1.6">
              Yves Saint Laurent
            </text>
            <line x1="64" y1="44" x2="232" y2="44" stroke="#B8933A" strokeWidth="1.1" />
            <text x="64" y="56" fill="#78716C" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3">
              PARIS · BEAUTÉ &amp; PARFUMS
            </text>
          </svg>
        );

      case 'acqua-di-parma':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="26" y="13" width="208" height="46" rx="4" fill="#FACC15" fillOpacity="0.22" stroke="#D97706" strokeWidth="1.2" />
            <circle cx="130" cy="19" r="3" fill="#B45309" />
            <text x="130" y="39" textAnchor="middle" fill="#3B2810" fontFamily={SERIF} fontSize="17" fontWeight="700" letterSpacing="2.4">
              ACQUA DI PARMA
            </text>
            <text x="130" y="52" textAnchor="middle" fill="#92400E" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3.4">
              DAL 1916 · PARMA
            </text>
          </svg>
        );

      case 'amouage':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <polygon points="130,9 136,16 130,23 124,16" fill="none" stroke="#B4832C" strokeWidth="1.4" />
            <circle cx="130" cy="16" r="2.2" fill="#B4832C" />
            <text x="130" y="42" textAnchor="middle" fill="#1C1917" fontFamily={SERIF} fontSize="22" fontWeight="700" letterSpacing="5">
              AMOUAGE
            </text>
            <line x1="60" y1="48" x2="200" y2="48" stroke="#B4832C" strokeWidth="1" />
            <text x="130" y="59" textAnchor="middle" fill="#92400E" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.4">
              HAUTE PARFUMERIE · OMAN
            </text>
          </svg>
        );

      case 'aramis':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="56" y1="15" x2="204" y2="15" stroke="#A16207" strokeWidth="1.2" />
            <text x="130" y="41" textAnchor="middle" fill="#3F2318" fontFamily={SERIF} fontSize="26" fontWeight="700" letterSpacing="5.5">
              ARAMIS
            </text>
            <line x1="56" y1="47" x2="204" y2="47" stroke="#A16207" strokeWidth="1.2" />
            <text x="130" y="59" textAnchor="middle" fill="#78350F" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.2">
              NEW YORK · HERITAGE EDITION
            </text>
          </svg>
        );

      case 'casamorati':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="13" width="204" height="46" rx="10" fill="none" stroke="#B45309" strokeWidth="1.3" />
            <text x="130" y="38" textAnchor="middle" fill="#451A03" fontFamily={SERIF} fontSize="20" fontWeight="700" letterSpacing="3.5">
              CASAMORATI
            </text>
            <text x="130" y="52" textAnchor="middle" fill="#B45309" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.5">
              XERJOFF · TORINO 1888
            </text>
          </svg>
        );

      case 'dior':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <ellipse cx="130" cy="36" rx="78" ry="24" fill="none" stroke="#9A7B4F" strokeWidth="1.2" />
            <text x="130" y="40" textAnchor="middle" fill="#14110F" fontFamily={SERIF} fontSize="26" fontWeight="700" letterSpacing="6">
              DIOR
            </text>
            <text x="130" y="53" textAnchor="middle" fill="#78613E" fontFamily={SANS} fontSize="6.4" fontWeight="700" letterSpacing="2.8">
              LA COLLECTION PRIVÉE · PARIS
            </text>
          </svg>
        );

      case 'diptyque':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <ellipse cx="130" cy="36" rx="92" ry="26" fill="none" stroke="#18181B" strokeWidth="1.5" />
            <ellipse cx="130" cy="36" rx="87" ry="22" fill="none" stroke="#52525B" strokeWidth="0.7" />
            <text x="130" y="40" textAnchor="middle" fill="#18181B" fontFamily={SERIF} fontSize="23" fontWeight="700" letterSpacing="2.8">
              diptyque
            </text>
            <text x="130" y="52" textAnchor="middle" fill="#52525B" fontFamily={SANS} fontSize="6.3" fontWeight="700" letterSpacing="2.4">
              34 BOULEVARD SAINT GERMAIN
            </text>
          </svg>
        );

      case 'estee-lauder':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="42" y1="16" x2="218" y2="16" stroke="#B8933A" strokeWidth="1.1" />
            <text x="130" y="40" textAnchor="middle" fill="#1E293B" fontFamily={SERIF} fontSize="20" fontWeight="700" letterSpacing="2.6">
              ESTÉE LAUDER
            </text>
            <text x="130" y="54" textAnchor="middle" fill="#926F22" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3">
              LUXURY FRAGRANCE COLLECTION
            </text>
          </svg>
        );

      case 'mont-blanc':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="42" cy="36" r="14" fill="#111827" />
            <polygon points="42,24 45,33 54,36 45,39 42,48 39,39 30,36 39,33" fill="#FFFFFF" />
            <text x="68" y="38" fill="#111827" fontFamily={SERIF} fontSize="20" fontWeight="700" letterSpacing="2.8">
              MONTBLANC
            </text>
            <line x1="68" y1="44" x2="226" y2="44" stroke="#475569" strokeWidth="1" />
            <text x="68" y="55" fill="#475569" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3">
              PARFUMS · HAMBURG
            </text>
          </svg>
        );

      case 'serge-lutens':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="14" width="204" height="44" fill="none" stroke="#991B1B" strokeWidth="1.2" />
            <text x="130" y="39" textAnchor="middle" fill="#1C1917" fontFamily={SERIF} fontSize="19" fontWeight="700" letterSpacing="3.2">
              SERGE LUTENS
            </text>
            <text x="130" y="52" textAnchor="middle" fill="#991B1B" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.4">
              PALAIS ROYAL · PARIS
            </text>
          </svg>
        );

      case 'geoffrey-beene':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="36" y1="16" x2="224" y2="16" stroke="#5C7362" strokeWidth="1.2" />
            <text x="130" y="39" textAnchor="middle" fill="#1E2421" fontFamily={SERIF} fontSize="18.5" fontWeight="700" letterSpacing="2.8">
              GEOFFREY BEENE
            </text>
            <line x1="68" y1="45" x2="192" y2="45" stroke="#5C7362" strokeWidth="0.9" />
            <text x="130" y="57" textAnchor="middle" fill="#5C7362" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.2">
              NEW YORK · GREY FLANNEL
            </text>
          </svg>
        );

      case 'issey-miyake':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <path d="M40 22 C40 22 33 32 33 38 A7 7 0 0 0 47 38 C47 32 40 22 40 22 Z" fill="none" stroke="#64748B" strokeWidth="1.4" />
            <text x="60" y="39" fill="#141619" fontFamily={SANS} fontSize="18" fontWeight="700" letterSpacing="3.6">
              ISSEY MIYAKE
            </text>
            <line x1="60" y1="45" x2="232" y2="45" stroke="#64748B" strokeWidth="1" />
            <text x="60" y="56" fill="#64748B" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3">
              PARFUMS · TOKYO · PARIS
            </text>
          </svg>
        );

      case 'moschino':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="34" y="14" width="192" height="44" fill="none" stroke="#111111" strokeWidth="1.4" />
            <text x="130" y="40" textAnchor="middle" fill="#111111" fontFamily={SANS} fontSize="22" fontWeight="800" letterSpacing="5.5">
              MOSCHINO
            </text>
            <text x="130" y="52" textAnchor="middle" fill="#B45309" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.6">
              MILANO · PARFUMS
            </text>
          </svg>
        );

      case 'valentino':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <ellipse cx="130" cy="18" rx="14" ry="8" fill="none" stroke="#A61C2E" strokeWidth="1.4" />
            <text x="130" y="21.5" textAnchor="middle" fill="#A61C2E" fontFamily={SERIF} fontSize="11" fontWeight="700">
              V
            </text>
            <text x="130" y="46" textAnchor="middle" fill="#1A1415" fontFamily={SERIF} fontSize="22" fontWeight="700" letterSpacing="5">
              VALENTINO
            </text>
            <text x="130" y="59" textAnchor="middle" fill="#A61C2E" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3.8">
              ROMA · PARFUMS
            </text>
          </svg>
        );

      case 'viktor-rolf':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <polygon points="130,9 138,17 130,25 122,17" fill="#18181B" stroke="#854D0E" strokeWidth="1.1" />
            <text x="130" y="45" textAnchor="middle" fill="#18181B" fontFamily={SERIF} fontSize="20" fontWeight="700" letterSpacing="3">
              VIKTOR &amp; ROLF
            </text>
            <text x="130" y="58" textAnchor="middle" fill="#854D0E" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.4">
              HAUTE PARFUMERIE · AMSTERDAM
            </text>
          </svg>
        );

      case 'iceberg':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="34" y="14" width="192" height="44" fill="none" stroke="#0284C7" strokeWidth="1.3" />
            <text x="130" y="39" textAnchor="middle" fill="#0F172A" fontFamily={SANS} fontSize="22" fontWeight="800" letterSpacing="6.5">
              ICEBERG
            </text>
            <text x="130" y="52" textAnchor="middle" fill="#0284C7" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.6">
              MILANO · PARFUMS
            </text>
          </svg>
        );

      case 'kenneth-cole':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="20" width="32" height="32" fill="#141414" />
            <text x="44" y="41" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="13.5" fontWeight="700" letterSpacing="1">
              KC
            </text>
            <text x="72" y="37" fill="#141414" fontFamily={SANS} fontSize="16.5" fontWeight="700" letterSpacing="2.8">
              KENNETH COLE
            </text>
            <line x1="72" y1="43" x2="232" y2="43" stroke="#475569" strokeWidth="1.2" />
            <text x="72" y="55" fill="#475569" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3">
              NEW YORK · FRAGRANCES
            </text>
          </svg>
        );

      case 'ralph-lauren':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="42" y1="15" x2="218" y2="15" stroke="#B48A3E" strokeWidth="1.1" />
            <text x="130" y="39" textAnchor="middle" fill="#0B1F3A" fontFamily={SERIF} fontSize="21" fontWeight="700" letterSpacing="3.4">
              RALPH LAUREN
            </text>
            <line x1="68" y1="45" x2="192" y2="45" stroke="#B48A3E" strokeWidth="0.9" />
            <text x="130" y="57" textAnchor="middle" fill="#B48A3E" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.4">
              NEW YORK · POLO FRAGRANCES
            </text>
          </svg>
        );

      case 'cartier':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="34" y="13" width="192" height="46" fill="none" stroke="#B48A3E" strokeWidth="1.1" />
            <rect x="38" y="17" width="184" height="38" fill="none" stroke="#7F1D1D" strokeWidth="0.7" />
            <text x="130" y="40" textAnchor="middle" fill="#7F1D1D" fontFamily={SERIF} fontStyle="italic" fontSize="25" fontWeight="700" letterSpacing="2.2">
              Cartier
            </text>
            <text x="130" y="51" textAnchor="middle" fill="#926F22" fontFamily={SANS} fontSize="6.4" fontWeight="700" letterSpacing="3.6">
              PARFUMS · PARIS
            </text>
          </svg>
        );

      case 'chloe':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="56" y1="16" x2="204" y2="16" stroke="#B47B56" strokeWidth="1" />
            <text x="130" y="41" textAnchor="middle" fill="#292524" fontFamily={SERIF} fontSize="24" fontWeight="600" letterSpacing="4.5">
              Chloé
            </text>
            <line x1="78" y1="47" x2="182" y2="47" stroke="#B47B56" strokeWidth="0.8" />
            <text x="130" y="58" textAnchor="middle" fill="#8C5A3C" fontFamily={SANS} fontSize="6.6" fontWeight="700" letterSpacing="3.4">
              MAISON DE PARFUM · PARIS
            </text>
          </svg>
        );

      case 'boucheron':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="13" width="204" height="46" fill="none" stroke="#B48A3E" strokeWidth="1.1" />
            <line x1="36" y1="17" x2="224" y2="17" stroke="#1C1917" strokeWidth="0.7" />
            <text x="130" y="39" textAnchor="middle" fill="#1C1917" fontFamily={SERIF} fontSize="19" fontWeight="700" letterSpacing="4.6">
              BOUCHERON
            </text>
            <text x="130" y="52" textAnchor="middle" fill="#9A7228" fontFamily={SANS} fontSize="6.4" fontWeight="700" letterSpacing="3.8">
              PLACE VENDÔME · PARIS
            </text>
          </svg>
        );

      case 'hermes':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="42" y1="15" x2="218" y2="15" stroke="#C2410C" strokeWidth="1.2" />
            <text x="130" y="40" textAnchor="middle" fill="#7C2D12" fontFamily={SERIF} fontSize="24" fontWeight="700" letterSpacing="5.4">
              HERMÈS
            </text>
            <line x1="62" y1="46" x2="198" y2="46" stroke="#C2410C" strokeWidth="0.9" />
            <text x="130" y="58" textAnchor="middle" fill="#C2410C" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.6">
              PARIS · PARFUMS
            </text>
          </svg>
        );

      case 'ikonic-me':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="24" y="18" width="212" height="36" rx="4" fill="#18181B" />
            <rect x="24" y="18" width="6" height="36" rx="2" fill="#EA580C" />
            <text x="122" y="41" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="18" fontWeight="800" letterSpacing="3.4">
              IKONIC
            </text>
            <text x="195" y="41" textAnchor="middle" fill="#FB923C" fontFamily={SANS} fontStyle="italic" fontSize="18" fontWeight="700" letterSpacing="1">
              me
            </text>
            <text x="130" y="65" textAnchor="middle" fill="#EA580C" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="2.8">
              PRO HAIR STYLING TOOLS
            </text>
          </svg>
        );

      case 'ikonic-professional':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="22" y="14" width="216" height="44" rx="4" fill="#111111" />
            <rect x="25" y="17" width="210" height="38" rx="3" fill="none" stroke="#C89B54" strokeWidth="1" />
            <text x="130" y="36" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="20" fontWeight="800" letterSpacing="5.5">
              IKONIC
            </text>
            <text x="130" y="49" textAnchor="middle" fill="#E2B974" fontFamily={SANS} fontSize="7.4" fontWeight="700" letterSpacing="4.6">
              PROFESSIONAL
            </text>
          </svg>
        );

      case 'sebamed-baby':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="48" cy="36" r="14" fill="#0284C7" />
            <text x="48" y="40" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="9.5" fontWeight="800">
              pH5.5
            </text>
            <text x="152" y="37" textAnchor="middle" fill="#0369A1" fontFamily={SANS} fontSize="21" fontWeight="800" letterSpacing="-0.3">
              sebamed
            </text>
            <text x="152" y="51" textAnchor="middle" fill="#0284C7" fontFamily={SANS} fontSize="8" fontWeight="700" letterSpacing="4">
              BABY CARE
            </text>
          </svg>
        );

      case 'suave-kids':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="30" y="16" width="200" height="40" rx="14" fill="#2563EB" />
            <text x="108" y="42" textAnchor="middle" fill="#FFFFFF" fontFamily={SERIF} fontStyle="italic" fontSize="23" fontWeight="700">
              Suave
            </text>
            <rect x="156" y="23" width="58" height="26" rx="8" fill="#F59E0B" />
            <text x="185" y="41" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="13" fontWeight="800" letterSpacing="1">
              KIDS
            </text>
          </svg>
        );

      case 'johnsons-baby':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="130" y="38" textAnchor="middle" fill="#DB2777" fontFamily={SERIF} fontStyle="italic" fontSize="23" fontWeight="700">
              Johnson&apos;s
            </text>
            <line x1="64" y1="45" x2="196" y2="45" stroke="#38BDF8" strokeWidth="1.5" />
            <text x="130" y="57" textAnchor="middle" fill="#0284C7" fontFamily={SANS} fontSize="8.2" fontWeight="700" letterSpacing="4.5">
              BABY
            </text>
          </svg>
        );

      case 'mamaearth':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="48" cy="36" r="10" fill="#65A30D" />
            <path d="M44 36 C48 28, 55 32, 48 41 Z" fill="#FFFFFF" />
            <text x="148" y="42" textAnchor="middle" fill="#15803D" fontFamily={SANS} fontSize="20" fontWeight="700" letterSpacing="-0.4">
              mamaearth
            </text>
            <text x="148" y="55" textAnchor="middle" fill="#65A30D" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2.8">
              GOODNESS INSIDE
            </text>
          </svg>
        );

      case 'mustela':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="130" y="40" textAnchor="middle" fill="#0369A1" fontFamily={SANS} fontSize="25" fontWeight="700" letterSpacing="1.6">
              Mustela
            </text>
            <circle cx="194" cy="24" r="3.5" fill="#38BDF8" />
            <text x="130" y="55" textAnchor="middle" fill="#0284C7" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="3.4">
              EXPANSCIENCE · PARIS
            </text>
          </svg>
        );

      case 'sudocrem':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="28" y="16" width="204" height="40" rx="6" fill="#FFFFFF" stroke="#B91C1C" strokeWidth="1.6" />
            <text x="130" y="42" textAnchor="middle" fill="#B91C1C" fontFamily={SERIF} fontSize="22" fontWeight="700" letterSpacing="0.8">
              Sudocrem
            </text>
            <text x="130" y="65" textAnchor="middle" fill="#475569" fontFamily={SANS} fontSize="6.6" fontWeight="700" letterSpacing="2.6">
              SOOTHING PROTECTIVE CARE
            </text>
          </svg>
        );

      case 'pigeon':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="58" cy="36" r="11" fill="#E11D48" />
            <circle cx="62" cy="33" r="4" fill="#FFFFFF" />
            <text x="148" y="43" textAnchor="middle" fill="#E11D48" fontFamily={SANS} fontSize="23" fontWeight="700" letterSpacing="0.8">
              pigeon
            </text>
            <text x="148" y="56" textAnchor="middle" fill="#9F1239" fontFamily={SANS} fontSize="6.5" fontWeight="700" letterSpacing="3">
              TOKYO · BABY CARE
            </text>
          </svg>
        );

      case 'banana-boat':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="24" y="16" width="212" height="40" rx="8" fill="#EA580C" />
            <text x="130" y="38" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="16" fontWeight="800" letterSpacing="2">
              BANANA BOAT
            </text>
            <text x="130" y="50" textAnchor="middle" fill="#FEF08A" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3">
              SUN PROTECTION
            </text>
          </svg>
        );

      case 'palmers':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="40" y1="15" x2="220" y2="15" stroke="#D97706" strokeWidth="1.2" />
            <text x="130" y="41" textAnchor="middle" fill="#78350F" fontFamily={SERIF} fontSize="22" fontWeight="700" letterSpacing="2.4">
              PALMER&apos;S
            </text>
            <text x="130" y="56" textAnchor="middle" fill="#B45309" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="2.8">
              COCOA BUTTER FORMULA
            </text>
          </svg>
        );

      case 'desitin':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="34" y="17" width="192" height="38" rx="6" fill="#1D4ED8" />
            <text x="130" y="42" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="21" fontWeight="800" letterSpacing="3">
              DESITIN
            </text>
            <text x="130" y="65" textAnchor="middle" fill="#1D4ED8" fontFamily={SANS} fontSize="6.8" fontWeight="700" letterSpacing="2.6">
              PEDIATRIC RASH RELIEF
            </text>
          </svg>
        );

      case 'la-roche-posay':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="26" y="16" width="14" height="40" rx="2" fill="#0284C7" />
            <text x="142" y="34" textAnchor="middle" fill="#0F172A" fontFamily={SANS} fontSize="14.5" fontWeight="800" letterSpacing="2">
              LA ROCHE-POSAY
            </text>
            <text x="142" y="49" textAnchor="middle" fill="#0284C7" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2.2">
              LABORATOIRE DERMATOLOGIQUE
            </text>
          </svg>
        );

      case 'cantu':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="130" cy="36" r="24" fill="#EA580C" opacity="0.14" />
            <text x="130" y="42" textAnchor="middle" fill="#C2410C" fontFamily={SANS} fontSize="25" fontWeight="800" letterSpacing="-0.5">
              cantu
            </text>
            <text x="130" y="56" textAnchor="middle" fill="#7C2D12" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3">
              SHEA BUTTER HAIR CARE
            </text>
          </svg>
        );

      case 'moroccanoil':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="24" y="16" width="38" height="38" rx="8" fill="#00A9CE" />
            <text x="43" y="44" textAnchor="middle" fill="#E87722" fontFamily={SANS} fontSize="24" fontWeight="800">
              M
            </text>
            <text x="74" y="38" fill="#0F172A" fontFamily={SANS} fontSize="16" fontWeight="800" letterSpacing="2">
              MOROCCANOIL
            </text>
            <text x="75" y="52" fill="#E87722" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2.8">
              ARGAN OIL HAIRCARE
            </text>
          </svg>
        );

      case 'nars':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="130" y="42" textAnchor="middle" fill="#111111" fontFamily={SANS} fontSize="34" fontWeight="900" letterSpacing="8">
              NARS
            </text>
            <line x1="66" y1="50" x2="194" y2="50" stroke="#B91C1C" strokeWidth="1.8" />
            <text x="130" y="61" textAnchor="middle" fill="#52525B" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="3.4">
              PARIS · NEW YORK
            </text>
          </svg>
        );

      case 'tarte':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="72" cy="36" r="12" fill="#6D28D9" />
            <path d="M72 28 C68 33 68 39 72 44 C76 39 76 33 72 28 Z" fill="#F5D0FE" />
            <text x="94" y="43" fill="#4C1D95" fontFamily={SERIF} fontSize="30" fontStyle="italic" fontWeight="700" letterSpacing="1">
              tarte
            </text>
            <text x="95" y="56" fill="#7C3AED" fontFamily={SANS} fontSize="6.6" fontWeight="700" letterSpacing="2.2">
              HIGH-PERFORMANCE NATURALS
            </text>
          </svg>
        );

      case 'natasha-denona':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="24" y="14" width="212" height="44" rx="4" fill="none" stroke="#18181B" strokeWidth="1.3" />
            <text x="130" y="36" textAnchor="middle" fill="#18181B" fontFamily={SERIF} fontSize="19" fontWeight="700" letterSpacing="2.6">
              NATASHA DENONA
            </text>
            <line x1="56" y1="42" x2="204" y2="42" stroke="#A67C46" strokeWidth="1.2" />
            <text x="130" y="52" textAnchor="middle" fill="#A67C46" fontFamily={SANS} fontSize="6.6" fontWeight="700" letterSpacing="2.8">
              MAKEUP ARTIST PALETTES
            </text>
          </svg>
        );

      case 'fenty-beauty':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <text x="130" y="37" textAnchor="middle" fill="#111111" fontFamily={SANS} fontSize="19" fontWeight="800" letterSpacing="3.8">
              FENTY BEAUTY
            </text>
            <line x1="50" y1="45" x2="210" y2="45" stroke="#9F1239" strokeWidth="1.8" />
            <text x="130" y="57" textAnchor="middle" fill="#9F1239" fontFamily={SANS} fontSize="7.4" fontWeight="700" letterSpacing="3.8">
              BY RIHANNA
            </text>
          </svg>
        );

      case 'too-faced':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <line x1="48" y1="16" x2="212" y2="16" stroke="#DB2777" strokeWidth="1.2" />
            <text x="130" y="42" textAnchor="middle" fill="#1F191C" fontFamily={SERIF} fontSize="27" fontStyle="italic" fontWeight="700" letterSpacing="1">
              Too Faced
            </text>
            <text x="130" y="56" textAnchor="middle" fill="#DB2777" fontFamily={SANS} fontSize="7" fontWeight="700" letterSpacing="2.8">
              OWN YOUR PRETTY · CALIFORNIA
            </text>
          </svg>
        );

      case 'nivea':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <circle cx="130" cy="36" r="27" fill="#1E3A8A" />
            <text x="130" y="41" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="13.5" fontWeight="800" letterSpacing="2.2">
              NIVEA
            </text>
          </svg>
        );

      case 'vaseline':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="34" y="15" width="192" height="42" rx="10" fill="#1E40AF" />
            <rect x="38" y="19" width="184" height="34" rx="8" fill="none" stroke="#FBBF24" strokeWidth="1.2" />
            <text x="130" y="42" textAnchor="middle" fill="#FFFFFF" fontFamily={SERIF} fontSize="21" fontWeight="700" letterSpacing="0.8">
              Vaseline
            </text>
          </svg>
        );

      case 'tigi-bed-head':
        return (
          <svg viewBox="0 0 260 72" className="h-14 w-full max-w-[230px]" role="img" aria-label={`${brandName} logo`}>
            <rect x="24" y="14" width="212" height="44" rx="8" fill="#18181B" />
            <rect x="28" y="18" width="52" height="36" rx="5" fill="#DB2777" />
            <text x="54" y="42" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="15" fontWeight="800" letterSpacing="1.6">
              TIGI
            </text>
            <text x="158" y="38" textAnchor="middle" fill="#FFFFFF" fontFamily={SANS} fontSize="17" fontWeight="800" letterSpacing="2">
              BED HEAD
            </text>
            <text x="158" y="50" textAnchor="middle" fill="#F472B6" fontFamily={SANS} fontSize="6.5" fontWeight="700" letterSpacing="2.4">
              SALON STYLING &amp; REPAIR
            </text>
          </svg>
        );

      default:
        return (
          <svg
            viewBox="0 0 260 72"
            className="h-14 w-full max-w-[230px]"
            role="img"
            aria-label={`${brandName} logo`}
          >
            <rect x="26" y="18" width="36" height="36" rx="8" fill={meta.primaryColor} />
            <text
              x="44"
              y="41"
              textAnchor="middle"
              fill="#FFFFFF"
              fontFamily={SANS}
              fontSize="14"
              fontWeight="700"
            >
              {meta.monogram}
            </text>
            <text
              x="74"
              y="42"
              fill={meta.primaryColor}
              fontFamily={SANS}
              fontSize="20"
              fontWeight="700"
            >
              {brandName}
            </text>
          </svg>
        );
    }
  };

  const showImage = Boolean(meta.logoUrl) && !imgFailed;
  const surfaceColor = showImage
    ? meta.logoOnDark
      ? '#181414'
      : '#FFFFFF'
    : meta.surfaceColor;

  const containerClass =
    variant === 'flush'
      ? 'flex h-20 w-full items-center justify-center border-b border-[#F5ECEC] px-5 py-3'
      : 'flex h-24 w-full items-center justify-center rounded-xl border border-[#EFE3E3] px-4 py-2';

  return (
    <div
      data-testid={`brand-logo-${brandId}`}
      style={{ backgroundColor: surfaceColor }}
      className={containerClass}
    >
      {showImage ? (
        <img
          src={meta.logoUrl}
          alt={`${brandName} official logo`}
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="h-12 w-full max-w-[190px] object-contain select-none"
        />
      ) : (
        renderSvg()
      )}
    </div>
  );
};

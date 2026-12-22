import React, { useMemo, useState } from 'react';
import { ArrowRight, Calendar, MapPin, RefreshCw, Sparkles, Truck } from 'lucide-react';
import { BRANDS, CATEGORIES, PRODUCTS, SERVICES, STORES } from '../data/catalog';
import { ActiveView, CategoryId, Product } from '../types/store';
import {
  buildProductPath,
  CuratedEditTab,
  selectCuratedEditProducts,
  validateEmail,
} from '../utils/storeLogic';
import { DEPARTMENT_IMAGES } from '../utils/departmentImages';
import christmasRedBannerBg from '../assets/images/christmas_red_banner_bg_1796199333311.jpg';
import { ProductArt } from './ProductArt';
import { ProductCard } from './ProductCard';

interface HomeViewProps {
  wishlistIds: string[];
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onNavigateCategory: (category: CategoryId, dealOnly?: boolean) => void;
  onNavigateView: (view: ActiveView) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  wishlistIds,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onNavigateCategory,
  onNavigateView,
}) => {
  const [featuredTab, setFeaturedTab] = useState<CuratedEditTab>('deals');
  const [curatedShuffle, setCuratedShuffle] = useState(0);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<{ ok: boolean; text: string } | null>(
    null
  );

  const heroProducts = [
    PRODUCTS.find((p) => p.id === 'bf-2')!, // OLAPLEX No. 4
    PRODUCTS.find((p) => p.id === 'bf-1')!, // Davidoff Cool Water
    PRODUCTS.find((p) => p.id === 'bf-9')!, // CeraVe Cream
    PRODUCTS.find((p) => p.id === 'bf-27')!, // Prada Candy Florale EDT for Women
  ];

  const featuredProducts = useMemo(
    () =>
      selectCuratedEditProducts(PRODUCTS, featuredTab, {
        limit: 6,
        rotationOffset: curatedShuffle,
      }),
    [featuredTab, curatedShuffle]
  );

  const handleNewsletterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateEmail(newsletterEmail)) {
      setNewsletterStatus({ ok: false, text: 'Please enter a valid email address.' });
      return;
    }
    setNewsletterStatus({
      ok: true,
      text: 'Welcome to kcross india store. Use code GLOW15 at checkout for 15% off your first order.',
    });
    setNewsletterEmail('');
  };

  return (
    <div className="space-y-10 sm:space-y-14 lg:space-y-16 pb-12 sm:pb-16">
      {/* Section 1: Storefront Hero with Red Merry Christmas Editorial Banner Background */}
      <section className="pt-4 sm:pt-6 md:pt-8">
        <div className="relative overflow-hidden rounded-2xl border border-[#6E1626] bg-gradient-to-br from-[#3D0814] via-[#5A0E1E] to-[#26060D] px-5 py-6 sm:px-8 sm:py-10 lg:px-10 lg:py-12 shadow-[0_18px_42px_rgba(61,8,20,0.16)]">
          <img
            src={christmasRedBannerBg}
            alt="Merry Christmas crimson velvet drapery, champagne ribbon, red ornaments, and warm candlelight background"
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#2D070E]/92 via-[#4A0D19]/78 to-[#24060C]/35"
          />

          <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-[0.11em] sm:tracking-[0.16em] text-[#F4D59A] whitespace-nowrap">
                Merry Christmas · Festive Crimson Edit
              </p>
              <h1 className="mt-2.5 sm:mt-3 font-display text-3xl sm:text-4xl lg:text-[2.85rem] xl:text-[3.1rem] font-bold leading-[1.1] text-[#FDFBF9]">
                Authentic beauty, salon haircare &amp; studio services.
              </h1>
              <p className="mt-3 sm:mt-4 text-sm sm:text-base text-[#F4E6E8] max-w-[52ch] leading-relaxed">
                Shop 100% brand-sourced skincare, luxury fragrances, salon tools, and mom &amp; baby
                essentials—or book a complimentary shade match and barrier analysis at our flagship
                studios.
              </p>

              <div className="mt-6 sm:mt-7 flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateCategory('all', true)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#B91C1C] px-6 py-3.5 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B] shadow-sm whitespace-nowrap"
                >
                  <span>Shop Weekly Deals</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateView('services')}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/95 px-5 py-3.5 text-sm font-semibold text-[#241115] transition-colors hover:bg-white whitespace-nowrap"
                >
                  <Calendar className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
                  <span>Book Studio Service</span>
                </button>
              </div>

              <div className="mt-7 sm:mt-8 pt-5 sm:pt-6 border-t border-white/15 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 text-xs">
                <div>
                  <span className="block font-semibold text-[#FDFBF9]">100% Authentic</span>
                  <span className="text-[#E4CBD0]">Direct from brand partners</span>
                </div>
                <div>
                  <span className="block font-semibold text-[#FDFBF9]">Pan-India Delivery</span>
                  <span className="text-[#E4CBD0]">Free over ₹999 · COD ready</span>
                </div>
                <div>
                  <span className="block font-semibold text-[#FDFBF9]">5 Flagship Studios</span>
                  <span className="text-[#E4CBD0]">Mumbai · Delhi · Bengaluru</span>
                </div>
              </div>
            </div>

            {/* Right Hero Showcase Grid */}
            <div className="lg:col-span-6 grid grid-cols-2 gap-3 sm:gap-4">
              {heroProducts.map((item) => (
                <a
                  key={item.id}
                  href={buildProductPath(item.slug)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onSelectProduct(item);
                  }}
                  className="group flex flex-col justify-between rounded-xl border border-white/25 bg-white/95 p-2.5 sm:p-3.5 text-left shadow-sm transition-transform duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F4D59A]"
                >
                  <ProductArt
                    form={item.visualForm}
                    brand={item.brand}
                    surfaceTone={item.surfaceTone}
                    accentTone={item.accentTone}
                    imageUrl={item.imageUrl}
                    imageAlt={`${item.brand} ${item.name}`}
                    className="aspect-[4/3] w-full rounded-lg"
                  />
                  <div className="mt-2.5 sm:mt-3 min-w-0">
                    <span className="block text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[#755A60] truncate">
                      {item.brand}
                    </span>
                    <span className="block text-xs sm:text-sm font-semibold text-[#241115] truncate group-hover:text-[#B91C1C]">
                      {item.name}
                    </span>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Shop by Category (All 7 storefront departments) */}
      <section aria-labelledby="categories-heading" className="border-t border-[#EFE3E3] pt-10 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4 mb-5 sm:mb-6">
          <div>
            <h2
              id="categories-heading"
              className="font-display text-2xl sm:text-3xl font-medium text-[#241115]"
            >
              Shop by department
            </h2>
            <p className="mt-1 text-sm text-[#755A60]">
              Explore every category across skincare, makeup, salon hair, luxury scent &amp; tools.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigateView('brands')}
              className="text-sm font-semibold text-[#593E43] hover:text-[#241115] whitespace-nowrap"
            >
              Browse {BRANDS.length} Brands →
            </button>
            <button
              type="button"
              onClick={() => onNavigateCategory('all', false)}
              className="text-sm font-semibold text-[#B91C1C] hover:underline whitespace-nowrap"
            >
              View full catalog ({PRODUCTS.length} items) →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {CATEGORIES.map((cat) => {
            const visual = DEPARTMENT_IMAGES[cat.id];
            const deptCount = PRODUCTS.filter((p) => p.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onNavigateCategory(cat.id, false)}
                className="group flex flex-col overflow-hidden rounded-xl border border-[#EFE3E3] bg-white text-left transition-all duration-200 hover:border-[#B91C1C] hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#FAF3F4]">
                  <img
                    src={visual.src}
                    alt={visual.alt}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  <span
                    className="absolute bottom-0 inset-x-0 h-0.5 opacity-80"
                    style={{ backgroundColor: cat.accentTone }}
                    aria-hidden="true"
                  />
                </div>
                <div className="flex-1 p-3 sm:p-3.5">
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="block text-sm font-semibold text-[#241115] group-hover:text-[#B91C1C] truncate">
                      {cat.label}
                    </span>
                    <span className="text-[11px] font-medium text-[#755A60] tabular-nums shrink-0">
                      {deptCount}
                    </span>
                  </div>
                  <span className="mt-0.5 block text-[11px] leading-snug text-[#755A60] line-clamp-2">
                    {cat.subCategories.slice(0, 2).join(' · ')}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 3: Featured Product Grid */}
      <section aria-labelledby="featured-heading" className="scroll-mt-32 border-t border-[#EFE3E3] pt-10 sm:pt-12">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-5 sm:mb-6">
          <div>
            <h2
              id="featured-heading"
              className="font-display text-2xl sm:text-3xl font-medium text-[#241115]"
            >
              Curated edits
            </h2>
            <p className="mt-1 text-sm text-[#755A60]">
              Auto-set daily across departments · Weekly markdowns, cult staples &amp; luxury icons.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="inline-flex flex-1 sm:flex-initial items-center gap-1 rounded-lg bg-[#F7EAEC] p-1">
              {(
                [
                  ['deals', 'Weekly Deals'],
                  ['bestsellers', 'Must-Haves'],
                  ['luxury', 'Luxury Edit'],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setFeaturedTab(tabKey)}
                  aria-pressed={featuredTab === tabKey}
                  className={`flex-1 sm:flex-none text-center rounded-md px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    featuredTab === tabKey
                      ? 'bg-white text-[#241115] shadow-xs'
                      : 'text-[#755A60] hover:text-[#241115]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setCuratedShuffle((n) => n + 1)}
              aria-label="Shuffle auto-set curated products"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5D3D5] bg-white px-3 py-2 text-xs font-semibold text-[#593E43] transition-colors hover:border-[#B91C1C] hover:text-[#B91C1C] whitespace-nowrap shrink-0"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Shuffle</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {featuredProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isWishlisted={wishlistIds.includes(product.id)}
              onSelect={onSelectProduct}
              onQuickAdd={onQuickAdd}
              onToggleWishlist={onToggleWishlist}
            />
          ))}
        </div>
      </section>

      {/* Section 4: Studio Services + Newsletter */}
      <section className="border-t border-[#EFE3E3] pt-10 sm:pt-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
          {/* In-Store Services Showcase */}
          <div className="lg:col-span-7 rounded-2xl border border-[#EFE3E3] bg-white p-5 sm:p-6 md:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>In-Store Beauty Services</span>
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-medium text-[#241115]">
                Experience personal skin, hair &amp; fragrance consultations.
              </h2>
              <p className="mt-2 text-sm text-[#593E43] max-w-[58ch]">
                Visit our {STORES.length} retail studios across Mumbai, New Delhi, Bengaluru, and
                Hyderabad for shade mapping, scalp scans, and bespoke scent layering.
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {SERVICES.map((svc) => (
                  <div
                    key={svc.id}
                    className="border-t border-[#EFE3E3] pt-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs text-[#755A60]">
                      <span>{svc.category} · {svc.duration}</span>
                      <span className="font-semibold text-[#241115]">{svc.priceLabel}</span>
                    </div>
                    <h3 className="mt-1 font-sans text-sm font-semibold text-[#241115]">
                      {svc.name}
                    </h3>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-6 pt-5 border-t border-[#EFE3E3] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-2 text-xs text-[#755A60]">
                <MapPin className="h-4 w-4 text-[#B91C1C] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                <span>Bandra West · Lower Parel · Khan Market · Indiranagar · Jubilee Hills</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('services')}
                className="w-full sm:w-auto rounded-lg bg-[#241115] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#3B1A20] whitespace-nowrap"
              >
                Reserve Appointment
              </button>
            </div>
          </div>

          {/* Newsletter & Gift Card Block */}
          <div className="lg:col-span-5 rounded-2xl border border-[#6E1626] bg-[#3B0A14] text-[#FDFBF9] p-5 sm:p-6 md:p-8 flex flex-col justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F4D59A]">
                Festive First Order Offer
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-medium">
                Get 15% off with code GLOW15
              </h2>
              <p className="mt-2 text-sm text-[#EAD7DB]">
                Join for new international brand drops, weekly markdown alerts, and studio event
                invitations.
              </p>

              <form onSubmit={handleNewsletterSubmit} noValidate className="mt-5 space-y-3">
                <label className="block">
                  <span className="sr-only">Email address</span>
                  <input
                    type="email"
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-lg border border-white/20 bg-white/10 px-4 py-3 text-sm text-white placeholder:text-white/55 focus:border-[#F4D59A] focus:outline-none"
                  />
                </label>
                <button
                  type="submit"
                  className="w-full rounded-lg bg-[#B91C1C] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B]"
                >
                  Subscribe &amp; Unlock Offer
                </button>
                {newsletterStatus && (
                  <p
                    role="status"
                    className={`text-xs ${
                      newsletterStatus.ok ? 'text-[#FCD38D]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {newsletterStatus.text}
                  </p>
                )}
              </form>
            </div>

            <div className="mt-6 pt-5 border-t border-white/15 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#EAD7DB]">
                <Truck className="h-4 w-4 text-[#F4D59A] shrink-0" aria-hidden="true" />
                <span>Gifting someone special?</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('gift-cards')}
                className="font-semibold text-[#FCD38D] hover:underline whitespace-nowrap"
              >
                Send a Gift Card →
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

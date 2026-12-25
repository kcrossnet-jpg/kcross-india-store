import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  Clock,
  ExternalLink,
  FlaskConical,
  HeartHandshake,
  Leaf,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Store,
  Truck,
} from 'lucide-react';
import { BRANDS, PRODUCTS, SERVICES, STORES } from '../data/catalog';

const SERVICE_MAP = new Map(SERVICES.map((svc) => [svc.id, svc]));

interface FindStudioStorePageProps {
  onBookAtStore: (storeId: string) => void;
  onNavigateContact: () => void;
}

export const FindStudioStorePage: React.FC<FindStudioStorePageProps> = ({
  onBookAtStore,
  onNavigateContact,
}) => {
  const cities = useMemo(
    () => ['All', ...Array.from(new Set(STORES.map((store) => store.city)))],
    []
  );
  const [selectedCity, setSelectedCity] = useState<string>('All');

  const visibleStores = useMemo(
    () =>
      selectedCity === 'All'
        ? STORES
        : STORES.filter((store) => store.city === selectedCity),
    [selectedCity]
  );

  const cityCount = cities.length - 1;

  return (
    <section className="py-6 sm:py-8 space-y-8">
      {/* Editorial Header */}
      <div className="border-b border-[#EFE3E3] pb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Studio Locator</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#241115]">
            Find a Studio Store
          </h1>
          <p className="text-sm text-[#593E43] leading-relaxed">
            Visit any of our {STORES.length} kcross india store studios across {cityCount} cities
            for shade matching, barrier assessments, bond-repair hair consultations, and guided
            fragrance layering.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#EFE3E3] bg-white px-4 py-3 text-center">
          <div>
            <span className="block font-mono-num text-xl font-bold text-[#241115] tabular-nums">
              {STORES.length}
            </span>
            <span className="text-[11px] uppercase tracking-wider text-[#755A60]">Studios</span>
          </div>
          <div className="border-l border-[#EFE3E3] pl-3">
            <span className="block font-mono-num text-xl font-bold text-[#241115] tabular-nums">
              {cityCount}
            </span>
            <span className="text-[11px] uppercase tracking-wider text-[#755A60]">Cities</span>
          </div>
        </div>
      </div>

      {/* City Filter Bar */}
      <div
        className="flex flex-wrap items-center gap-2 border-b border-[#EFE3E3] pb-3"
        role="tablist"
        aria-label="Filter studio stores by city"
      >
        {cities.map((city) => {
          const active = selectedCity === city;
          const count =
            city === 'All'
              ? STORES.length
              : STORES.filter((store) => store.city === city).length;
          return (
            <button
              key={city}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedCity(city)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium transition-colors border ${
                active
                  ? 'border-[#241115] bg-[#241115] text-white'
                  : 'border-[#EFE3E3] bg-white text-[#593E43] hover:border-[#241115]/40 hover:text-[#241115]'
              }`}
            >
              <span>{city}</span>
              <span
                className={`ml-1.5 font-mono-num text-[11px] tabular-nums ${
                  active ? 'text-[#EFE3E3]' : 'text-[#755A60]'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Studio Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {visibleStores.map((store) => {
          const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
            `${store.name} ${store.address}`
          )}`;
          return (
            <article
              key={store.id}
              className="rounded-2xl border border-[#EFE3E3] bg-white p-5 sm:p-6 flex flex-col justify-between gap-5 transition-colors hover:border-[#D9C4C6]"
            >
              <div className="space-y-4">
                <div className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-[#B91C1C]">
                    {store.city}
                  </span>
                  <h2 className="font-display text-2xl font-medium text-[#241115] leading-snug">
                    {store.name}
                  </h2>
                </div>

                <div className="space-y-2.5 text-sm text-[#593E43]">
                  <div className="flex items-start gap-2.5">
                    <MapPin
                      className="h-4 w-4 text-[#B91C1C] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{store.address}</span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock
                      className="h-4 w-4 text-[#755A60] shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <span>{store.hours}</span>
                  </div>
                </div>

                <div className="border-t border-[#EFE3E3] pt-4 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#755A60]">
                    Available In-Store Services
                  </p>
                  <ul className="space-y-1.5 text-xs text-[#241115]">
                    {store.servicesAvailable.map((serviceId) => {
                      const service = SERVICE_MAP.get(serviceId);
                      if (!service) return null;
                      return (
                        <li key={serviceId} className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2 min-w-0">
                            <Check
                              className="h-3.5 w-3.5 text-[#B91C1C] shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">{service.name}</span>
                          </span>
                          <span className="text-[11px] text-[#755A60] shrink-0">
                            {service.duration}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#EFE3E3]">
                <button
                  type="button"
                  onClick={() => onBookAtStore(store.id)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#241115] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#3A1E24] transition-colors"
                >
                  <span>Book Appointment</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3.5 py-2.5 text-xs font-medium text-[#241115] hover:border-[#241115]/40 transition-colors"
                >
                  <span>Open in Maps</span>
                  <ExternalLink className="h-3.5 w-3.5 text-[#755A60]" aria-hidden="true" />
                </a>
              </div>
            </article>
          );
        })}
      </div>

      {/* Studio Experience Strip */}
      <div className="rounded-2xl border border-[#EFE3E3] bg-[#FAF3F4]/70 p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
              Every Location
            </p>
            <h2 className="font-display text-2xl font-medium text-[#241115]">
              What to Expect Inside Our Studios
            </h2>
          </div>
          <button
            type="button"
            onClick={onNavigateContact}
            className="text-xs font-semibold text-[#B91C1C] hover:underline underline-offset-4"
          >
            Need help finding a studio? Contact us
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
          <div className="rounded-xl border border-[#EFE3E3] bg-white p-4 space-y-1.5">
            <Sparkles className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
            <h3 className="font-semibold text-[#241115] text-sm">Sanitized Trial Bars</h3>
            <p className="text-xs text-[#593E43] leading-relaxed">
              Fresh applicators, natural-daylight mirrors, and unhurried shade testing across base
              and lip edits.
            </p>
          </div>
          <div className="rounded-xl border border-[#EFE3E3] bg-white p-4 space-y-1.5">
            <ShieldCheck className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
            <h3 className="font-semibold text-[#241115] text-sm">Verified Authentic Stock</h3>
            <p className="text-xs text-[#593E43] leading-relaxed">
              Every fragrance bottle, derm cleanser, and styling tool is sourced directly from
              authorized brand channels.
            </p>
          </div>
          <div className="rounded-xl border border-[#EFE3E3] bg-white p-4 space-y-1.5">
            <HeartHandshake className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
            <h3 className="font-semibold text-[#241115] text-sm">Gift Card Redemption</h3>
            <p className="text-xs text-[#593E43] leading-relaxed">
              Digital kcross india store E-Gift Cards work seamlessly at checkout across every
              studio counter.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

interface OurStoryPageProps {
  onBrowseBrands: () => void;
  onFindStore: () => void;
  onBrowseCatalog: () => void;
}

export const OurStoryPage: React.FC<OurStoryPageProps> = ({
  onBrowseBrands,
  onFindStore,
  onBrowseCatalog,
}) => {
  const stats = [
    { label: 'Curated Brands', value: `${BRANDS.length}+` },
    { label: 'Authentic Products', value: `${PRODUCTS.length.toLocaleString('en-IN')}+` },
    { label: 'Retail Studios', value: String(STORES.length) },
    { label: 'In-Store Services', value: String(SERVICES.length) },
  ];

  const pillars = [
    {
      icon: Award,
      title: 'Two Decades of Beauty Retail Heritage',
      description:
        'Built from decades of hands-on beauty retail across India, kcross india store pairs brick-and-mortar expertise with a calm, focused online storefront at kcrossindia.store.',
    },
    {
      icon: ShieldCheck,
      title: 'Direct Sourcing & Batch Integrity',
      description:
        'We stock sealed, authentic inventory from authorized luxury fragrance houses, French pharmacy leaders, salon haircare pioneers, and everyday essentials.',
    },
    {
      icon: Store,
      title: 'Studio-First Consultations',
      description:
        'From Mumbai and New Delhi to Bengaluru and Hyderabad, our five studios make room for personal barrier checks, shade matching, and fragrance discovery.',
    },
    {
      icon: Truck,
      title: 'Careful Pan-India Fulfillment',
      description:
        'Orders placed before 3:00 PM IST dispatch within one business day in temperature-safe cushioning from our fulfillment hubs, with free shipping over ₹999.',
    },
  ];

  return (
    <section className="py-6 sm:py-8 space-y-10">
      {/* Editorial Hero */}
      <div className="rounded-2xl border border-[#EFE3E3] bg-[#FAF3F4]/80 p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Company</span>
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-medium text-[#241115] leading-tight">
            Our Story
          </h1>
          <p className="text-sm sm:text-base text-[#593E43] leading-relaxed max-w-[62ch]">
            kcross india store brings together Indian beauty retail heritage with a quiet,
            routine-first philosophy. Whether you are restocking a trusted derm cleanser, exploring
            a signature extrait, or booking a shade trial in store, we make authentic beauty feel
            simple and dependable.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={onBrowseBrands}
              className="inline-flex items-center gap-2 rounded-lg bg-[#241115] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#3A1E24] transition-colors"
            >
              <span>Explore All Brands</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onFindStore}
              className="inline-flex items-center gap-2 rounded-lg border border-[#241115]/25 bg-white px-5 py-2.5 text-xs font-semibold text-[#241115] hover:border-[#241115] transition-colors"
            >
              <span>Find a Studio Store</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col items-center lg:items-end justify-center gap-3">
          <div className="h-28 w-28 sm:h-32 sm:w-32 rounded-2xl border border-[#EFE3E3] bg-white p-3 shadow-sm flex items-center justify-center">
            <img
              src="/assets/aistudio/Kcross_India_Maroon_Stamp_Logo_3f400be3.png"
              alt="kcross india store emblem"
              className="h-full w-full object-contain"
            />
          </div>
          <p className="text-xs text-[#755A60] lg:text-right">
            kcrossindia.store · Serving beauty lovers across India
          </p>
        </div>
      </div>

      {/* Live Storefront Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl border border-[#EFE3E3] bg-white p-5 space-y-1"
          >
            <span className="block font-mono-num text-2xl sm:text-3xl font-bold text-[#241115] tabular-nums">
              {stat.value}
            </span>
            <span className="block text-xs uppercase tracking-wider text-[#755A60]">
              {stat.label}
            </span>
          </div>
        ))}
      </div>

      {/* Heritage & Philosophy Pillars */}
      <div className="space-y-4">
        <div className="border-b border-[#EFE3E3] pb-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            How We Curate
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#241115] mt-0.5">
            What Defines kcross india store
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="rounded-2xl border border-[#EFE3E3] bg-white p-6 space-y-3"
              >
                <div className="h-10 w-10 rounded-lg border border-[#EFE3E3] bg-[#FAF3F4] flex items-center justify-center">
                  <Icon className="h-5 w-5 text-[#B91C1C]" aria-hidden="true" />
                </div>
                <h3 className="font-display text-xl font-medium text-[#241115]">
                  {pillar.title}
                </h3>
                <p className="text-sm text-[#593E43] leading-relaxed">{pillar.description}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Editorial Promise Footer Callout */}
      <div className="rounded-2xl border border-[#EFE3E3] bg-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-xl">
          <h2 className="font-display text-2xl font-medium text-[#241115]">
            Built for Everyday Routines &amp; Signature Moments
          </h2>
          <p className="text-sm text-[#593E43] leading-relaxed">
            Explore derm skincare, salon haircare, luxury fragrances, makeup, and mom &amp; baby
            essentials—all backed by transparent pricing and responsive human support.
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseCatalog}
          className="inline-flex items-center gap-2 rounded-lg bg-[#B91C1C] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#991B1B] transition-colors shrink-0"
        >
          <span>Shop the Collection</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
};

const FEATURED_STANDARD_BRANDS: Array<{ name: string; focus: string }> = [
  { name: 'CeraVe', focus: 'Ceramides & barrier repair cleansers' },
  { name: 'Cetaphil', focus: 'Gentle, dermatologist-recommended daily care' },
  { name: 'La Roche-Posay', focus: 'Thermal spring water & sensitive-skin actives' },
  { name: 'Bioderma', focus: 'Micellar hygiene & reactive-skin biology' },
  { name: 'The Ordinary', focus: 'Single-active clinical formulations' },
  { name: 'Aveeno', focus: 'Colloidal oatmeal soothing hydration' },
  { name: 'OLAPLEX', focus: 'Patented hair bond-building science' },
  { name: 'Kérastase', focus: 'Targeted salon scalp & fiber rituals' },
  { name: 'Moroccanoil', focus: 'Argan oil nourishment & finish care' },
  { name: 'Cetaphil Baby', focus: 'Tear-free gentle formulas for delicate skin' },
  { name: 'Chicco', focus: 'Tested baby bath & daily comfort essentials' },
];

interface IngredientStandardsPageProps {
  onSelectBrand: (brandName: string) => void;
  onBrowseCategory: (category: 'skin' | 'hair' | 'mom-baby') => void;
}

export const IngredientStandardsPage: React.FC<IngredientStandardsPageProps> = ({
  onSelectBrand,
  onBrowseCategory,
}) => {
  const brandCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const product of PRODUCTS) {
      counts.set(product.brand, (counts.get(product.brand) ?? 0) + 1);
    }
    return counts;
  }, []);

  const activeFeaturedBrands = useMemo(
    () =>
      FEATURED_STANDARD_BRANDS.filter((entry) => (brandCounts.get(entry.name) ?? 0) > 0).map(
        (entry) => ({
          ...entry,
          count: brandCounts.get(entry.name) ?? 0,
        })
      ),
    [brandCounts]
  );

  const standards = [
    {
      icon: FlaskConical,
      title: 'Key-Active Disclosure',
      description:
        'Every product page surfaces key ingredients, concentration-focused notes, and clear how-to-use guidance so you can build routines without guesswork.',
    },
    {
      icon: ShieldCheck,
      title: 'Sensitive-Skin & Derm Lines',
      description:
        'We maintain dedicated fragrance-free, barrier-supporting, and non-comedogenic options across trusted pharmacy skincare and baby care.',
    },
    {
      icon: Leaf,
      title: 'Thoughtful Curation Standards',
      description:
        'We prioritize well-documented formulations, cruelty-free house edits, and gentle daily staples designed for varied Indian climates and skin types.',
    },
    {
      icon: PackageCheck,
      title: 'Sealed Storage & Authenticity',
      description:
        'Temperature-sensitive serums, fragrances, and sealed treatments are stored carefully and shipped in factory packaging for full freshness.',
    },
  ];

  const routineNotes = [
    'Patch-test new active serums (acids, retinoids, or strong vitamin C) along the inner forearm or jawline before full-face application.',
    'Introduce one new active at a time and pair daytime routines with broad-spectrum SPF protection.',
    'Check factory batch seals and outer cartons upon delivery; unopened items are eligible for 30-day returns.',
    'Unsure how to pair cleansers, treatments, or bond-repair masks? Book a complimentary skin or hair consultation at any studio store.',
  ];

  return (
    <section className="py-6 sm:py-8 space-y-10">
      {/* Editorial Header */}
      <div className="border-b border-[#EFE3E3] pb-6 space-y-2 max-w-3xl">
        <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
          <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Standards</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-medium text-[#241115]">
          Ingredient Standards
        </h1>
        <p className="text-sm sm:text-base text-[#593E43] leading-relaxed">
          From French pharmacy micellar water and ceramide-rich moisturizers to patented hair bond
          treatments, every line at kcross india store is chosen for transparency, performance, and
          dependable sourcing.
        </p>
      </div>

      {/* Standards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {standards.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.title}
              className="rounded-2xl border border-[#EFE3E3] bg-white p-6 space-y-3"
            >
              <div className="h-10 w-10 rounded-lg border border-[#EFE3E3] bg-[#FAF3F4] flex items-center justify-center">
                <Icon className="h-5 w-5 text-[#B91C1C]" aria-hidden="true" />
              </div>
              <h2 className="font-display text-xl font-medium text-[#241115]">{item.title}</h2>
              <p className="text-sm text-[#593E43] leading-relaxed">{item.description}</p>
            </div>
          );
        })}
      </div>

      {/* Active Formulated Lines */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#EFE3E3] pb-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
              Shop by Standard
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#241115] mt-0.5">
              Trusted Formulations in Our Catalog
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['skin', 'Skin'],
                ['hair', 'Hair'],
                ['mom-baby', 'Mom & Baby'],
              ] as const
            ).map(([catId, label]) => (
              <button
                key={catId}
                type="button"
                onClick={() => onBrowseCategory(catId)}
                className="rounded-lg border border-[#EFE3E3] bg-white px-3 py-1.5 text-xs font-medium text-[#241115] hover:border-[#241115]/40 transition-colors"
              >
                Browse {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {activeFeaturedBrands.map((brand) => (
            <button
              key={brand.name}
              type="button"
              onClick={() => onSelectBrand(brand.name)}
              className="group rounded-xl border border-[#EFE3E3] bg-white p-4 text-left transition-colors hover:border-[#241115]/40 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display text-lg font-medium text-[#241115] group-hover:text-[#B91C1C] transition-colors">
                  {brand.name}
                </h3>
                <span className="font-mono-num text-[11px] text-[#755A60] shrink-0 tabular-nums">
                  {brand.count} {brand.count === 1 ? 'item' : 'items'}
                </span>
              </div>
              <p className="text-xs text-[#593E43] leading-relaxed">{brand.focus}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Routine Safety Notes */}
      <div className="rounded-2xl border border-[#EFE3E3] bg-[#FAF3F4]/70 p-6 sm:p-7 space-y-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            Routine Guidance
          </p>
          <h2 className="font-display text-2xl font-medium text-[#241115]">
            Everyday Safety &amp; Handling Notes
          </h2>
        </div>

        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm text-[#241115]">
          {routineNotes.map((note) => (
            <li
              key={note}
              className="flex items-start gap-2.5 rounded-xl border border-[#EFE3E3] bg-white p-4 text-xs leading-relaxed text-[#593E43]"
            >
              <Check className="h-4 w-4 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
              <span>{note}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
};

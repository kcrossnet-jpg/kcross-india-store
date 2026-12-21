import React, { useEffect, useState } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { BRANDS, CATEGORIES, PRODUCTS } from '../data/catalog';
import { BrandInfo, CategoryId } from '../types/store';
import { getBrandLogoMeta } from '../utils/brandLogos';
import {
  BRAND_INDEX_KEYS,
  filterDirectoryBrands,
  groupBrandsAlphabetically,
} from '../utils/storeLogic';
import { BrandLogo } from './BrandLogo';

interface BrandsViewProps {
  onSelectBrand: (brandName: string, preferredCategory?: CategoryId) => void;
}

interface BrandShowcaseMediaProps {
  brand: BrandInfo;
  showcaseImageUrl: string;
  surfaceColor: string;
  monogram: string;
}

const BrandShowcaseMedia: React.FC<BrandShowcaseMediaProps> = ({
  brand,
  showcaseImageUrl,
  surfaceColor,
  monogram,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [brand.id, showcaseImageUrl]);

  if (!showcaseImageUrl || imgFailed) {
    return (
      <div
        data-testid={`brand-showcase-${brand.id}`}
        style={{ backgroundColor: surfaceColor }}
        className="flex h-44 w-full flex-col items-center justify-center border-b border-[#F5ECEC] px-4 text-center"
      >
        <span className="font-display text-3xl font-semibold tracking-wide text-[#241115]">
          {monogram}
        </span>
        <span className="mt-1 text-xs font-medium text-[#755A60]">{brand.highlight}</span>
      </div>
    );
  }

  return (
    <div
      data-testid={`brand-showcase-${brand.id}`}
      className="flex h-44 w-full items-center justify-center overflow-hidden border-b border-[#F5ECEC] bg-white p-3"
    >
      <img
        src={showcaseImageUrl}
        alt={`${brand.name} signature product showcase`}
        referrerPolicy="no-referrer"
        decoding="async"
        onError={() => setImgFailed(true)}
        className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.03]"
      />
    </div>
  );
};

export const BrandsView: React.FC<BrandsViewProps> = ({ onSelectBrand }) => {
  const [activeLetter, setActiveLetter] = useState<string>('ALL');
  const [department, setDepartment] = useState<CategoryId>('all');
  const [query, setQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'directory' | 'showcase'>('directory');

  const filteredBrands = filterDirectoryBrands(BRANDS, PRODUCTS, {
    department,
    query,
  });

  const allGroups = groupBrandsAlphabetically(filteredBrands);
  const availableKeys = new Set(allGroups.map((g) => g.key));
  const extraSymbolKeys = allGroups
    .map((g) => g.key)
    .filter((k) => !BRAND_INDEX_KEYS.includes(k as (typeof BRAND_INDEX_KEYS)[number]));
  const indexKeys = [...extraSymbolKeys, ...BRAND_INDEX_KEYS];

  const effectiveLetter =
    activeLetter === 'ALL' || availableKeys.has(activeLetter) ? activeLetter : 'ALL';

  const visibleGroups =
    effectiveLetter === 'ALL'
      ? allGroups
      : allGroups.filter((g) => g.key === effectiveLetter);

  const visibleBrands = visibleGroups.flatMap((g) => g.brands);
  const preferredDept = department !== 'all' ? department : undefined;

  return (
    <section className="py-10 space-y-6">
      <div className="text-center space-y-5">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#241115]">
          All Brands
        </h1>

        <nav
          aria-label="Filter brands alphabetically"
          className="flex flex-wrap items-center justify-center gap-1 sm:gap-1.5"
        >
          <button
            type="button"
            onClick={() => setActiveLetter('ALL')}
            aria-pressed={effectiveLetter === 'ALL'}
            className={`rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C] ${
              effectiveLetter === 'ALL'
                ? 'bg-[#B91C1C] text-white'
                : 'text-[#241115] hover:bg-[#FAF0F1] hover:text-[#B91C1C]'
            }`}
          >
            All brands
          </button>

          {indexKeys.map((key) => {
            const hasBrands = availableKeys.has(key);
            const isActive = effectiveLetter === key;
            return (
              <button
                key={key}
                type="button"
                disabled={!hasBrands}
                onClick={() => setActiveLetter(isActive ? 'ALL' : key)}
                aria-pressed={isActive}
                aria-label={key === '#' ? 'Filter brands starting with numbers' : `Filter brands starting with ${key}`}
                className={`min-w-[30px] sm:min-w-[32px] h-9 px-1.5 rounded-md text-base font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C] ${
                  isActive
                    ? 'bg-[#B91C1C] text-white font-semibold'
                    : hasBrands
                      ? 'text-[#241115] hover:bg-[#FAF0F1] hover:text-[#B91C1C]'
                      : 'text-[#C8B9BC] cursor-default'
                }`}
              >
                {key}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFE3E3] pt-2 pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8C7075]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${BRANDS.length} brands...`}
              aria-label="Search brands by name"
              className="w-52 sm:w-60 rounded-lg border border-[#EFE3E3] bg-white pl-8 pr-3 py-2 text-xs text-[#241115] placeholder:text-[#8C7075] focus:border-[#B91C1C] focus:outline-none"
            />
          </div>

          <label className="sr-only" htmlFor="brands-dept-filter">
            Filter brands by department
          </label>
          <select
            id="brands-dept-filter"
            value={department}
            onChange={(e) => setDepartment(e.target.value as CategoryId)}
            className="rounded-lg border border-[#EFE3E3] bg-white px-3 py-2 text-xs font-semibold text-[#241115] focus:border-[#B91C1C] focus:outline-none"
          >
            <option value="all">All Departments</option>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <span className="text-xs text-[#755A60] tabular-nums">
            {visibleBrands.length} {visibleBrands.length === 1 ? 'brand' : 'brands'}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-[#F7EAEC] p-1">
          <button
            type="button"
            onClick={() => setViewMode('directory')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'directory'
                ? 'bg-white text-[#241115] shadow-xs'
                : 'text-[#755A60] hover:text-[#241115]'
            }`}
          >
            A–Z Directory
          </button>
          <button
            type="button"
            onClick={() => setViewMode('showcase')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              viewMode === 'showcase'
                ? 'bg-white text-[#241115] shadow-xs'
                : 'text-[#755A60] hover:text-[#241115]'
            }`}
          >
            Logos &amp; Pictures
          </button>
        </div>
      </div>

      {visibleGroups.length === 0 ? (
        <div className="py-12 text-center space-y-3">
          <p className="text-sm text-[#593E43]">No brands match your current filter.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDepartment('all');
              setActiveLetter('ALL');
            }}
            className="rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991B1B] transition-colors"
          >
            Reset filters
          </button>
        </div>
      ) : viewMode === 'directory' ? (
        <div className="space-y-9 pt-2">
          {visibleGroups.map((group) => (
            <div key={group.key} data-testid={`brand-group-${group.key}`}>
              <h2 className="border-b border-[#EAE0E0] pb-2 text-xl font-medium text-[#241115]">
                {group.key}
              </h2>
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-x-6 gap-y-2">
                {group.brands.map((brand) => (
                  <button
                    key={brand.id}
                    type="button"
                    data-testid={`brand-link-${brand.id}`}
                    onClick={() => onSelectBrand(brand.name, preferredDept)}
                    className="py-1.5 text-left text-sm leading-snug text-[#4E3A3E] hover:text-[#B91C1C] transition-colors focus-visible:outline-none focus-visible:underline"
                  >
                    {brand.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 pt-2">
          {visibleBrands.map((brand) => {
            const brandProducts = PRODUCTS.filter(
              (p) => p.brand.toLowerCase() === brand.name.toLowerCase()
            );
            const count = brandProducts.length;
            const depts = Array.from(
              new Set(
                brandProducts.map(
                  (p) => CATEGORIES.find((c) => c.id === p.category)?.label ?? p.category
                )
              )
            );
            const meta = getBrandLogoMeta(brand.id);

            return (
              <article
                key={brand.id}
                data-testid={`brand-card-${brand.id}`}
                className="group flex flex-col overflow-hidden rounded-xl border border-[#EFE3E3] bg-white transition-colors hover:border-[#B91C1C]"
              >
                <button
                  type="button"
                  onClick={() => onSelectBrand(brand.name, preferredDept)}
                  aria-label={`Browse ${brand.name} in Catalog`}
                  className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#B91C1C]"
                >
                  <BrandShowcaseMedia
                    brand={brand}
                    showcaseImageUrl={meta.showcaseImageUrl}
                    surfaceColor={meta.surfaceColor}
                    monogram={meta.monogram}
                  />
                  <BrandLogo brandId={brand.id} brandName={brand.name} variant="flush" />
                </button>

                <div className="flex flex-1 flex-col justify-between p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#755A60]">
                      <span className="font-semibold text-[#B91C1C] whitespace-nowrap">
                        {brand.tier}
                      </span>
                      <span className="truncate">
                        {depts.length > 0 ? depts.join(' · ') : brand.origin}
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-display text-lg font-semibold text-[#241115]">
                      <button
                        type="button"
                        onClick={() => onSelectBrand(brand.name, preferredDept)}
                        className="text-left hover:text-[#B91C1C] transition-colors focus-visible:outline-none focus-visible:underline"
                      >
                        {brand.name}
                      </button>
                    </h2>
                    <p className="mt-1.5 text-sm text-[#593E43] leading-relaxed">
                      {brand.specialty}
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-[#F7EAEC] flex items-center justify-between gap-3">
                    <span className="text-xs text-[#755A60] truncate">
                      Signature: <strong className="text-[#241115]">{brand.highlight}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectBrand(brand.name, preferredDept)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C] hover:underline whitespace-nowrap shrink-0"
                    >
                      <span>{count > 0 ? `Shop (${count})` : 'Browse'}</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

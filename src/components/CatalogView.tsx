import React from 'react';
import { RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { CATEGORIES, PRODUCTS } from '../data/catalog';
import { CategoryId, Product } from '../types/store';
import { filterProducts, resolveBrandAutoDepartment } from '../utils/storeLogic';
import { ProductCard } from './ProductCard';

interface CatalogViewProps {
  category: CategoryId;
  subCategory: string;
  brand: string;
  searchQuery: string;
  dealOnly: boolean;
  sortBy: 'featured' | 'price-asc' | 'price-desc' | 'discount';
  wishlistIds: string[];
  onChangeCategory: (cat: CategoryId) => void;
  onChangeSubCategory: (sub: string) => void;
  onChangeBrand: (brand: string) => void;
  onChangeSearch: (q: string) => void;
  onToggleDealOnly: (val: boolean) => void;
  onChangeSort: (sort: 'featured' | 'price-asc' | 'price-desc' | 'discount') => void;
  onResetFilters: () => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
}

export const CatalogView: React.FC<CatalogViewProps> = ({
  category,
  subCategory,
  brand,
  searchQuery,
  dealOnly,
  sortBy,
  wishlistIds,
  onChangeCategory,
  onChangeSubCategory,
  onChangeBrand,
  onChangeSearch,
  onToggleDealOnly,
  onChangeSort,
  onResetFilters,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
}) => {
  const scopedProducts =
    category === 'all' ? PRODUCTS : PRODUCTS.filter((p) => p.category === category);
  const brandCountMap = new Map<string, number>();
  for (const item of scopedProducts) {
    brandCountMap.set(item.brand, (brandCountMap.get(item.brand) ?? 0) + 1);
  }
  const uniqueBrands = Array.from(brandCountMap.keys()).sort();
  const activeCatInfo = CATEGORIES.find((c) => c.id === category);

  const handleCategorySwitch = (nextCategory: CategoryId) => {
    onChangeCategory(nextCategory);
    onChangeSubCategory('all');
    if (brand !== 'all' && nextCategory !== 'all') {
      const hasBrandInNext = PRODUCTS.some(
        (p) =>
          p.category === nextCategory &&
          p.brand.toLowerCase() === brand.toLowerCase()
      );
      if (!hasBrandInNext) {
        onChangeBrand('all');
      }
    }
  };

  const handleBrandSwitch = (nextBrand: string) => {
    onChangeBrand(nextBrand);
    onChangeSubCategory('all');
    if (nextBrand !== 'all' && category === 'all') {
      const autoDept = resolveBrandAutoDepartment(PRODUCTS, nextBrand);
      if (autoDept !== 'all') {
        onChangeCategory(autoDept);
      }
    }
  };

  const activeBrandDeptCounts =
    brand !== 'all'
      ? CATEGORIES.map((c) => ({
          cat: c,
          count: PRODUCTS.filter(
            (p) =>
              p.category === c.id &&
              p.brand.toLowerCase() === brand.toLowerCase()
          ).length,
        })).filter((entry) => entry.count > 0)
      : [];

  const displayedResults = filterProducts(PRODUCTS, {
    category,
    subCategory,
    brand,
    query: searchQuery,
    dealOnly,
    sortBy,
  });

  const hasActiveFilter =
    category !== 'all' ||
    subCategory !== 'all' ||
    brand !== 'all' ||
    searchQuery.trim() !== '' ||
    dealOnly;

  return (
    <section className="py-8 sm:py-10 space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3 sm:gap-4 border-b border-[#EFE3E3] pb-5 sm:pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            {brand !== 'all' ? `${brand} Edit` : 'Complete Storefront Catalog'}
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
            {activeCatInfo ? activeCatInfo.label : 'All Beauty Products'}
          </h1>
          <p className="mt-1.5 text-sm text-[#755A60]">
            {activeCatInfo
              ? activeCatInfo.tagline
              : `Browse all ${PRODUCTS.length} curated skincare, makeup, haircare, fragrance, bath & appliance essentials.`}
          </p>
        </div>

        <span className="text-sm font-medium text-[#755A60] tabular-nums">
          Showing {displayedResults.length} of {PRODUCTS.length} products
        </span>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => handleCategorySwitch('all')}
          className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            category === 'all'
              ? 'bg-[#241115] text-white'
              : 'bg-white border border-[#EFE3E3] text-[#593E43] hover:border-[#241115]'
          }`}
        >
          All Departments
        </button>
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => handleCategorySwitch(cat.id)}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
              category === cat.id
                ? 'bg-[#B91C1C] text-white'
                : 'bg-white border border-[#EFE3E3] text-[#593E43] hover:border-[#241115]'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Multi-department breakdown when a cross-department brand is active */}
      {activeBrandDeptCounts.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[#755A60] font-medium mr-1">
            {brand} in Departments:
          </span>
          <button
            type="button"
            onClick={() => handleCategorySwitch('all')}
            aria-pressed={category === 'all'}
            className={`px-2.5 py-1 rounded-md font-medium border transition-colors ${
              category === 'all'
                ? 'border-[#241115] bg-[#241115] text-white'
                : 'border-[#EFE3E3] bg-white text-[#593E43] hover:border-[#241115]'
            }`}
          >
            All ({activeBrandDeptCounts.reduce((sum, e) => sum + e.count, 0)})
          </button>
          {activeBrandDeptCounts.map(({ cat, count }) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => handleCategorySwitch(cat.id)}
              aria-pressed={category === cat.id}
              className={`px-2.5 py-1 rounded-md font-medium border transition-colors ${
                category === cat.id
                  ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                  : 'border-[#EFE3E3] bg-white text-[#593E43] hover:border-[#B91C1C]'
              }`}
            >
              {cat.label} ({count})
            </button>
          ))}
        </div>
      )}

      {/* Subcategories when a specific department is active */}
      {activeCatInfo && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[#755A60] font-medium mr-1">Focus:</span>
          <button
            type="button"
            onClick={() => onChangeSubCategory('all')}
            className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
              subCategory === 'all'
                ? 'bg-[#F7EAEC] text-[#241115]'
                : 'text-[#755A60] hover:text-[#241115]'
            }`}
          >
            All {activeCatInfo.label}
          </button>
          {activeCatInfo.subCategories.map((sub) => (
            <button
              key={sub}
              type="button"
              onClick={() => onChangeSubCategory(sub)}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                subCategory.toLowerCase() === sub.toLowerCase()
                  ? 'bg-[#F7EAEC] text-[#241115]'
                  : 'text-[#755A60] hover:text-[#241115]'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>
      )}

      {/* Search + Brand + Weekly Deal + Sort Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3 bg-white border border-[#EFE3E3] rounded-xl p-3 sm:p-3.5">
        <div className="relative flex-1 min-w-0">
          <Search
            className="h-4 w-4 text-[#755A60] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Search by product, brand, or ingredient (e.g. CeraVe, Colorbar, Chicco, Chopard)"
            aria-label="Search catalog products"
            className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] pl-9 pr-3 py-2 text-sm text-[#241115] placeholder:text-[#8E7379] focus:border-[#B91C1C] focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-center gap-2.5 shrink-0">
          <div className="lg:w-48">
            <label className="sr-only" htmlFor="brand-filter">
              Filter by brand
            </label>
            <select
              id="brand-filter"
              value={brand}
              onChange={(e) => handleBrandSwitch(e.target.value)}
              className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
            >
              <option value="all">All Brands ({uniqueBrands.length})</option>
              {uniqueBrands.map((b) => (
                <option key={b} value={b}>
                  {b} ({brandCountMap.get(b) ?? 0})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:w-40">
            <label className="sr-only" htmlFor="sort-select">
              Sort products
            </label>
            <select
              id="sort-select"
              value={sortBy}
              onChange={(e) =>
                onChangeSort(
                  e.target.value as 'featured' | 'price-asc' | 'price-desc' | 'discount'
                )
              }
              className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
            >
              <option value="featured">Sort: Featured</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="discount">Highest Discount</option>
            </select>
          </div>

          <div className="sm:col-span-2 flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleDealOnly(!dealOnly)}
              aria-pressed={dealOnly}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                dealOnly
                  ? 'border-[#B91C1C] bg-[#B91C1C]/10 text-[#B91C1C]'
                  : 'border-[#EFE3E3] bg-[#FDFBF9] text-[#593E43] hover:text-[#241115]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Deals</span>
            </button>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={onResetFilters}
                aria-label="Reset all filters"
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-[#755A60] hover:text-[#241115] whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Results Grid or Empty State */}
      {displayedResults.length === 0 ? (
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 sm:p-12 text-center">
          <h2 className="font-display text-2xl font-medium text-[#241115]">
            No matching products found
          </h2>
          <p className="mt-2 text-sm text-[#755A60]">
            Try clearing a filter or searching for brands like CeraVe, Avene, Carolina Herrera, Colorbar, or OLAPLEX.
          </p>
          <button
            type="button"
            onClick={onResetFilters}
            className="mt-5 rounded-lg bg-[#B91C1C] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#991B1B]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {displayedResults.map((product) => (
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
      )}
    </section>
  );
};

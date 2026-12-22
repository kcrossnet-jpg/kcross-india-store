import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Headphones,
  Heart,
  Link2,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
} from 'lucide-react';
import { CATEGORIES, PRODUCTS } from '../data/catalog';
import { CategoryId, Product } from '../types/store';
import {
  buildProductPath,
  buildRelatedProducts,
  estimateDeliveryForPincode,
  formatINR,
  getDiscountPercent,
  PincodeDeliveryEstimate,
} from '../utils/storeLogic';
import { ProductArt } from './ProductArt';

interface ProductDetailPageProps {
  product: Product;
  wishlistIds: string[];
  onNavigateHome: () => void;
  onNavigateCategory: (category: CategoryId, subCategory?: string) => void;
  onSelectBrand: (brandName: string, preferredCategory?: CategoryId) => void;
  onSelectProduct: (product: Product) => void;
  onAddToBag: (product: Product, variantIndex: number, quantity: number) => void;
  onToggleWishlist: (productId: string) => void;
  onOpenSupport: () => void;
}

type AccordionKey = 'description' | 'details' | 'reviews';

const DEPARTMENT_DETAIL_LABELS: Record<
  Product['category'],
  { optionLabel: string; highlightsTitle: string; usageLabel: string }
> = {
  fragrance: {
    optionLabel: 'Size',
    highlightsTitle: 'Fragrance Notes & Accords',
    usageLabel: 'How to apply:',
  },
  hair: {
    optionLabel: 'Pack Size',
    highlightsTitle: 'Key Actives & Benefits',
    usageLabel: 'How to use:',
  },
  skin: {
    optionLabel: 'Size / Pack',
    highlightsTitle: 'Key Ingredients & Benefits',
    usageLabel: 'How to use:',
  },
  makeup: {
    optionLabel: 'Shade / Option',
    highlightsTitle: 'Key Formula Highlights',
    usageLabel: 'How to apply:',
  },
  'bath-body': {
    optionLabel: 'Pack Size',
    highlightsTitle: 'Key Ingredients & Notes',
    usageLabel: 'How to use:',
  },
  'mom-baby': {
    optionLabel: 'Size / Pack',
    highlightsTitle: 'Gentle Ingredients & Safety',
    usageLabel: 'How to use:',
  },
  appliances: {
    optionLabel: 'Finish / Option',
    highlightsTitle: 'Key Specifications & Features',
    usageLabel: 'How to use:',
  },
};

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product,
  wishlistIds,
  onNavigateHome,
  onNavigateCategory,
  onSelectBrand,
  onSelectProduct,
  onAddToBag,
  onToggleWishlist,
  onOpenSupport,
}) => {
  const [selectedVariantIdx, setSelectedVariantIdx] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [failedSrcs, setFailedSrcs] = useState<string[]>([]);
  const [variantQuery, setVariantQuery] = useState('');
  const [openSections, setOpenSections] = useState<Record<AccordionKey, boolean>>({
    description: true,
    details: false,
    reviews: false,
  });
  const [pincode, setPincode] = useState('');
  const [pincodeResult, setPincodeResult] = useState<PincodeDeliveryEstimate | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [carouselCanScrollLeft, setCarouselCanScrollLeft] = useState(false);
  const [carouselCanScrollRight, setCarouselCanScrollRight] = useState(true);
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const isWishlisted = wishlistIds.includes(product.id);
  const detailLabels = DEPARTMENT_DETAIL_LABELS[product.category];
  const categoryInfo = CATEGORIES.find((c) => c.id === product.category);
  const categoryLabel = categoryInfo?.label ?? product.category;

  useEffect(() => {
    setSelectedVariantIdx(0);
    setQuantity(1);
    setActiveImageIdx(0);
    setFailedSrcs([]);
    setVariantQuery('');
    setOpenSections({
      description: true,
      details: false,
      reviews: false,
    });
    if (carouselRef.current) {
      carouselRef.current.scrollLeft = 0;
    }
  }, [product.id]);

  const variant = product.variants[selectedVariantIdx] ?? product.variants[0];
  const discount = getDiscountPercent(variant.price, variant.mrp);

  const rawGalleryList = useMemo(() => {
    const list =
      product.galleryImages && product.galleryImages.length > 0
        ? product.galleryImages
        : product.imageUrl
          ? [product.imageUrl]
          : [];
    return Array.from(new Set(list));
  }, [product.galleryImages, product.imageUrl]);

  const galleryList = rawGalleryList.filter((src) => !failedSrcs.includes(src));
  const safeImageIdx = activeImageIdx < galleryList.length ? activeImageIdx : 0;
  const activeImageUrl =
    galleryList[safeImageIdx] ??
    (product.imageUrl && !failedSrcs.includes(product.imageUrl) ? product.imageUrl : undefined);

  const { items: relatedProducts, sameBrandOnly } = useMemo(
    () => buildRelatedProducts(PRODUCTS, product, 12),
    [product]
  );

  const updateCarouselButtons = () => {
    const el = carouselRef.current;
    if (!el) return;
    setCarouselCanScrollLeft(el.scrollLeft > 8);
    setCarouselCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  };

  useEffect(() => {
    updateCarouselButtons();
  }, [relatedProducts.length, product.id]);

  const scrollCarousel = (direction: -1 | 1) => {
    const el = carouselRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.8));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  const toggleSection = (key: AccordionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCheckPincode = (e: React.FormEvent) => {
    e.preventDefault();
    setPincodeResult(estimateDeliveryForPincode(pincode));
  };

  const stepImage = (delta: -1 | 1) => {
    if (galleryList.length <= 1) return;
    setActiveImageIdx((prev) => (prev + delta + galleryList.length) % galleryList.length);
  };

  const detailsListTitle = detailLabels.highlightsTitle;

  const handleCopyProductLink = async () => {
    if (typeof window === 'undefined') return;
    const shareUrl = `${window.location.origin}${buildProductPath(product.slug)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  return (
    <article className="py-5 sm:py-7 pb-24 md:pb-12 space-y-12 sm:space-y-14">
      {/* Breadcrumb Navigation */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#755A60]"
      >
        <button
          type="button"
          onClick={onNavigateHome}
          className="underline underline-offset-2 decoration-[#D8C7CA] hover:text-[#B91C1C] hover:decoration-[#B91C1C] transition-colors whitespace-nowrap"
        >
          Home
        </button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => onNavigateCategory(product.category)}
          className="underline underline-offset-2 decoration-[#D8C7CA] hover:text-[#B91C1C] hover:decoration-[#B91C1C] transition-colors whitespace-nowrap"
        >
          {categoryLabel}
        </button>
        <span aria-hidden="true">/</span>
        <button
          type="button"
          onClick={() => onNavigateCategory(product.category, product.subCategory)}
          className="underline underline-offset-2 decoration-[#D8C7CA] hover:text-[#B91C1C] hover:decoration-[#B91C1C] transition-colors whitespace-nowrap"
        >
          {product.subCategory}
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-[#241115] font-medium truncate max-w-[320px] sm:max-w-[520px]">
          {product.brand} {product.name}
        </span>
      </nav>

      {/* Primary Product Showcase Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        {/* Left: Thumbnail Rail + Large Studio Viewer */}
        <div className="lg:col-span-7 lg:sticky lg:top-24 flex flex-col-reverse sm:flex-row gap-3 sm:gap-4 items-start">
          {galleryList.length > 0 && (
            <div
              className="flex sm:flex-col gap-2.5 overflow-x-auto sm:overflow-y-auto sm:max-h-[540px] w-full sm:w-[76px] shrink-0 pb-1 sm:pb-0 sm:pr-0.5"
              role="group"
              aria-label="Product gallery thumbnails"
            >
              {galleryList.map((imgSrc, idx) => {
                const isSelected = idx === safeImageIdx;
                return (
                  <button
                    key={imgSrc}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-label={`View image ${idx + 1} of ${galleryList.length}`}
                    aria-pressed={isSelected}
                    className={`h-[72px] w-[72px] shrink-0 overflow-hidden rounded-lg border bg-white p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C] ${
                      isSelected
                        ? 'border-[#B91C1C] ring-1 ring-[#B91C1C]'
                        : 'border-[#EFE3E3] hover:border-[#241115]'
                    }`}
                  >
                    <img
                      src={imgSrc}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedSrcs((prev) =>
                          prev.includes(imgSrc) ? prev : [...prev, imgSrc]
                        )
                      }
                      className="h-full w-full object-contain"
                    />
                  </button>
                );
              })}
            </div>
          )}

          <div className="relative w-full flex-1 rounded-2xl border border-[#EFE3E3] bg-white overflow-hidden">
            <ProductArt
              form={product.visualForm}
              brand={product.brand}
              surfaceTone="#FFFFFF"
              accentTone={product.accentTone}
              imageUrl={activeImageUrl}
              imageAlt={`${product.brand} ${product.name}`}
              className="aspect-square sm:aspect-[4/4.2] w-full bg-white p-4 sm:p-8"
            />
            {galleryList.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => stepImage(-1)}
                  aria-label="Previous product image"
                  className="absolute left-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-[#EFE3E3] bg-white/95 text-[#241115] shadow-sm hover:border-[#241115] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => stepImage(1)}
                  aria-label="Next product image"
                  className="absolute right-3 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-full border border-[#EFE3E3] bg-white/95 text-[#241115] shadow-sm hover:border-[#241115] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                >
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="sr-only">
                  Image {safeImageIdx + 1} of {galleryList.length}
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: Contiguous Purchase Module */}
        <div className="lg:col-span-5 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onSelectBrand(product.brand, product.category)}
                className="text-sm font-medium text-[#755A60] hover:text-[#B91C1C] transition-colors"
              >
                {product.brand}
              </button>
              <button
                type="button"
                onClick={() => void handleCopyProductLink()}
                aria-label="Copy link to this product page"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#755A60] hover:text-[#B91C1C] transition-colors whitespace-nowrap"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#1E462A]" aria-hidden="true" />
                    <span className="text-[#1E462A]">Link copied</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy link</span>
                  </>
                )}
              </button>
            </div>
            <h1 className="mt-1 font-display text-2xl sm:text-[28px] font-medium leading-tight text-[#241115] [text-wrap:balance]">
              {product.name}
            </h1>
            {product.subtitle && (
              <p className="mt-1.5 text-sm text-[#593E43]">{product.subtitle}</p>
            )}

            {/* Price & MRP Row */}
            <div className="mt-4 flex flex-wrap items-baseline gap-2.5 tabular-nums">
              {variant.mrp && variant.mrp > variant.price && (
                <span className="text-sm text-[#755A60]">
                  MRP <span className="line-through">{formatINR(variant.mrp)}</span>
                </span>
              )}
              <span className="text-2xl font-bold text-[#241115]">
                {formatINR(variant.price)}
              </span>
              {discount > 0 && (
                <span className="text-sm font-semibold text-[#B91C1C]">({discount}% off)</span>
              )}
            </div>
            <p className="mt-1 text-xs text-[#755A60]">Inclusive Of All Taxes</p>
          </div>

          {/* Variant / Size / Finish Selector */}
          {(product.variants.length > 1 || variant.swatchHex) && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[#755A60]">
                  {detailLabels.optionLabel}:{' '}
                  <strong className="text-[#241115]">{variant.label}</strong>
                </span>
                {product.variants.length > 24 && (
                  <span className="text-[11px] text-[#755A60] tabular-nums">
                    {product.variants.length} options
                  </span>
                )}
              </div>
              {product.variants.length > 24 && (
                <input
                  type="search"
                  value={variantQuery}
                  onChange={(e) => setVariantQuery(e.target.value)}
                  placeholder={`Search ${product.variants.length} shades by name or number...`}
                  aria-label="Filter product variants"
                  className="w-full rounded-lg border border-[#EFE3E3] bg-white px-3 py-2 text-xs text-[#241115] placeholder:text-[#755A60] focus:border-[#B91C1C] focus:outline-none"
                />
              )}
              <div
                className={`flex flex-wrap gap-2 ${
                  product.variants.length > 12 ? 'max-h-44 overflow-y-auto pr-1' : ''
                }`}
              >
                {(() => {
                  const normalized = variantQuery.trim().toLowerCase();
                  const list = product.variants
                    .map((v, idx) => ({ v, idx }))
                    .filter(({ v }) => !normalized || v.label.toLowerCase().includes(normalized));
                  if (list.length === 0) {
                    return (
                      <p className="py-1.5 text-xs text-[#755A60]">
                        No options match "{variantQuery.trim()}".
                      </p>
                    );
                  }
                  return list.map(({ v, idx }) => {
                    const active = idx === selectedVariantIdx;
                    return (
                      <button
                        key={v.label}
                        type="button"
                        onClick={() => setSelectedVariantIdx(idx)}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-[#B91C1C] bg-[#FDF2F2] text-[#241115]'
                            : 'border-[#EFE3E3] bg-white text-[#593E43] hover:border-[#241115]'
                        }`}
                      >
                        {v.swatchHex && (
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-black/15 shrink-0"
                            style={{ backgroundColor: v.swatchHex }}
                            aria-hidden="true"
                          />
                        )}
                        <span>{v.label}</span>
                      </button>
                    );
                  });
                })()}
              </div>
            </div>
          )}

          {/* Quantity Stepper */}
          <div>
            <span className="sr-only">Quantity</span>
            <div className="inline-flex items-center rounded-md border border-[#E2D6D8] bg-white">
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="flex h-10 w-10 items-center justify-center text-base font-medium text-[#593E43] hover:bg-[#FDFBF9] hover:text-[#241115] transition-colors"
              >
                −
              </button>
              <span className="w-10 text-center text-sm font-semibold text-[#241115] tabular-nums">
                {quantity}
              </span>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                aria-label="Increase quantity"
                className="flex h-10 w-10 items-center justify-center text-base font-medium text-[#593E43] hover:bg-[#FDFBF9] hover:text-[#241115] transition-colors"
              >
                +
              </button>
            </div>
          </div>

          {/* Primary Add to Bag + Wishlist Heart Row */}
          <div className="flex items-stretch gap-2.5">
            <button
              type="button"
              disabled={!product.inStock}
              onClick={() => onAddToBag(product, selectedVariantIdx, quantity)}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-md bg-[#B91C1C] px-6 py-3.5 text-sm font-semibold uppercase tracking-wide text-white transition-colors hover:bg-[#991B1B] disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
            >
              <span>{product.inStock ? 'Add to Bag' : 'Out of Stock'}</span>
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              aria-pressed={isWishlisted}
              className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-md border border-[#E2D6D8] bg-white text-[#241115] transition-colors hover:border-[#B91C1C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
            >
              <Heart
                className={`h-5 w-5 ${
                  isWishlisted ? 'fill-[#B91C1C] text-[#B91C1C]' : 'text-[#593E43]'
                }`}
              />
            </button>
          </div>

          {/* Delivery Pincode Checker */}
          <div className="rounded-lg bg-[#F7F3F3] border border-[#EFE3E3] p-4 space-y-2.5">
            <form onSubmit={handleCheckPincode} className="flex items-center gap-2">
              <div className="relative flex-1">
                <MapPin
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#755A60]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => {
                    setPincode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (pincodeResult) setPincodeResult(null);
                  }}
                  placeholder="Enter Pincode"
                  aria-label="Enter delivery pincode"
                  className="w-full rounded-md border border-[#E2D6D8] bg-white pl-9 pr-3 py-2 text-xs text-[#241115] placeholder:text-[#8E7379] tabular-nums focus:border-[#B91C1C] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-md border border-[#E2D6D8] bg-white px-4 py-2 text-xs font-semibold text-[#241115] transition-colors hover:border-[#B91C1C] hover:text-[#B91C1C] whitespace-nowrap"
              >
                Check
              </button>
            </form>
            <div className="flex items-start gap-2 text-xs text-[#593E43]">
              <Truck className="h-3.5 w-3.5 mt-0.5 shrink-0 text-[#755A60]" aria-hidden="true" />
              {pincodeResult ? (
                <span className={pincodeResult.valid ? 'text-[#1E462A] font-medium' : 'text-[#B91C1C]'}>
                  {pincodeResult.message}
                </span>
              ) : (
                <span>Enter your pincode to check delivery.</span>
              )}
            </div>
          </div>

          {/* 2-Column Trust Strip */}
          <div className="grid grid-cols-2 rounded-lg border border-[#EFE3E3] bg-white divide-x divide-[#EFE3E3]">
            <div className="flex items-center justify-center gap-2 px-3 py-3 text-xs font-semibold text-[#241115]">
              <ShieldCheck className="h-4 w-4 text-[#B91C1C] shrink-0" aria-hidden="true" />
              <span>100% Authentic</span>
            </div>
            <button
              type="button"
              onClick={onOpenSupport}
              className="flex items-center justify-center gap-2 px-3 py-3 text-xs font-semibold text-[#241115] hover:text-[#B91C1C] transition-colors"
            >
              <Headphones className="h-4 w-4 text-[#B91C1C] shrink-0" aria-hidden="true" />
              <span>Easy Support</span>
            </button>
          </div>

          {/* Accordion Details Card */}
          <div className="rounded-lg border border-[#EFE3E3] bg-white divide-y divide-[#EFE3E3]">
            {/* 1. Product Description */}
            <div>
              <button
                type="button"
                aria-expanded={openSections.description}
                onClick={() => toggleSection('description')}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-[#241115] hover:bg-[#FDFBF9] transition-colors"
              >
                <span>Product Description</span>
                {openSections.description ? (
                  <ChevronUp className="h-4 w-4 text-[#593E43] shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#593E43] shrink-0" aria-hidden="true" />
                )}
              </button>
              {openSections.description && (
                <div className="px-4 pb-5 space-y-4 text-sm text-[#593E43] leading-relaxed">
                  <div>
                    <p className="text-xs font-semibold text-[#755A60] mb-1">Description</p>
                    <p>{product.description}</p>
                  </div>
                  {product.howToUse && (
                    <div>
                      <p className="text-xs font-semibold text-[#755A60] mb-1">
                        {detailLabels.usageLabel}
                      </p>
                      <p>{product.howToUse}</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 2. Product Details */}
            <div>
              <button
                type="button"
                aria-expanded={openSections.details}
                onClick={() => toggleSection('details')}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-[#241115] hover:bg-[#FDFBF9] transition-colors"
              >
                <span>Product Details</span>
                {openSections.details ? (
                  <ChevronUp className="h-4 w-4 text-[#593E43] shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#593E43] shrink-0" aria-hidden="true" />
                )}
              </button>
              {openSections.details && (
                <div className="px-4 pb-5 space-y-4 text-xs text-[#593E43]">
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-b border-[#F7EAEC] pb-3.5">
                    <div>
                      <dt className="text-[#755A60]">Brand</dt>
                      <dd className="font-semibold text-[#241115]">{product.brand}</dd>
                    </div>
                    <div>
                      <dt className="text-[#755A60]">Department</dt>
                      <dd className="font-semibold text-[#241115]">{categoryLabel}</dd>
                    </div>
                    <div>
                      <dt className="text-[#755A60]">Category</dt>
                      <dd className="font-semibold text-[#241115]">{product.subCategory}</dd>
                    </div>
                    <div>
                      <dt className="text-[#755A60]">Selected Option</dt>
                      <dd className="font-semibold text-[#241115]">{variant.label}</dd>
                    </div>
                    <div>
                      <dt className="text-[#755A60]">Availability</dt>
                      <dd className="font-semibold text-[#1E462A]">
                        {product.inStock ? 'In Stock' : 'Out of Stock'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#755A60]">Sourcing</dt>
                      <dd className="font-semibold text-[#241115]">Authorized Direct Brand</dd>
                    </div>
                  </dl>

                  {product.keyIngredients.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-[#241115]">{detailsListTitle}</p>
                      <ul className="space-y-1.5">
                        {product.keyIngredients.map((item) => (
                          <li key={item} className="flex items-start gap-2 text-xs text-[#241115]">
                            <Check
                              className="h-3.5 w-3.5 mt-0.5 text-[#B91C1C] shrink-0"
                              aria-hidden="true"
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 3. Reviews */}
            <div>
              <button
                type="button"
                aria-expanded={openSections.reviews}
                onClick={() => toggleSection('reviews')}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-sm font-semibold text-[#241115] hover:bg-[#FDFBF9] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <span>Reviews</span>
                  <span className="text-xs font-normal text-[#755A60] tabular-nums">
                    ({product.reviewCount})
                  </span>
                </span>
                {openSections.reviews ? (
                  <ChevronUp className="h-4 w-4 text-[#593E43] shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-[#593E43] shrink-0" aria-hidden="true" />
                )}
              </button>
              {openSections.reviews && (
                <div className="px-4 pb-5 space-y-3 text-xs text-[#593E43]">
                  <div className="flex items-center gap-3">
                    <span className="text-3xl font-bold text-[#241115] tabular-nums">
                      {product.rating.toFixed(1)}
                    </span>
                    <div>
                      <div className="flex items-center gap-0.5" aria-hidden="true">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-3.5 w-3.5 ${
                              star <= Math.round(product.rating)
                                ? 'fill-[#B91C1C] text-[#B91C1C]'
                                : 'text-[#D8C7CA]'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="mt-0.5 text-[#755A60] tabular-nums">
                        Based on {product.reviewCount} verified ratings
                      </p>
                    </div>
                  </div>
                  <p className="leading-relaxed">
                    Customer ratings are aggregated across verified orders for {product.brand}{' '}
                    {product.name}.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* More in Brand Carousel */}
      {relatedProducts.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-xl sm:text-2xl font-medium text-[#241115]">
              {sameBrandOnly ? `More in ${product.brand}` : `More from ${product.brand} & ${categoryLabel}`}
            </h2>
            <button
              type="button"
              onClick={() => onSelectBrand(product.brand, product.category)}
              className="text-xs font-semibold text-[#B91C1C] hover:underline whitespace-nowrap"
            >
              View all
            </button>
          </div>

          <div className="relative">
            {relatedProducts.length > 4 && (
              <button
                type="button"
                onClick={() => scrollCarousel(-1)}
                disabled={!carouselCanScrollLeft}
                aria-label="Scroll related products left"
                className="hidden sm:flex absolute -left-4 top-1/2 -translate-y-1/2 z-10 h-10 w-10 items-center justify-center rounded-full border border-[#EFE3E3] bg-white text-[#241115] shadow-md transition-opacity hover:border-[#241115] disabled:opacity-35"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}

            <div
              ref={carouselRef}
              onScroll={updateCarouselButtons}
              className="flex gap-4 overflow-x-auto scroll-smooth pb-2 snap-x snap-mandatory"
            >
              {relatedProducts.map((rel) => {
                const relDiscount = getDiscountPercent(rel.price, rel.mrp);
                const relWishlisted = wishlistIds.includes(rel.id);
                const relHref = buildProductPath(rel.slug);
                const handleOpenRelated = (e: React.MouseEvent<HTMLAnchorElement>) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onSelectProduct(rel);
                };
                return (
                  <article
                    key={rel.id}
                    className="snap-start shrink-0 w-[210px] sm:w-[224px] flex flex-col rounded-xl border border-[#EFE3E3] bg-white overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(61,8,20,0.08)]"
                  >
                    <div className="relative">
                      <a
                        href={relHref}
                        onClick={handleOpenRelated}
                        aria-label={`Open ${rel.brand} ${rel.name}`}
                        className="block w-full bg-white p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
                      >
                        <ProductArt
                          form={rel.visualForm}
                          brand={rel.brand}
                          surfaceTone="#FFFFFF"
                          accentTone={rel.accentTone}
                          imageUrl={rel.imageUrl}
                          imageAlt={`${rel.brand} ${rel.name}`}
                          className="aspect-square w-full bg-white"
                        />
                      </a>
                      {relDiscount > 0 && (
                        <span className="pointer-events-none absolute top-2.5 left-2.5 rounded bg-[#B91C1C] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                          Sale
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(rel.id)}
                        aria-label={
                          relWishlisted
                            ? `Remove ${rel.name} from wishlist`
                            : `Save ${rel.name} to wishlist`
                        }
                        aria-pressed={relWishlisted}
                        className="absolute top-2 right-2 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-[#241115] border border-[#EFE3E3] hover:bg-white"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            relWishlisted ? 'fill-[#B91C1C] text-[#B91C1C]' : 'text-[#593E43]'
                          }`}
                        />
                      </button>
                    </div>

                    <div className="flex flex-1 flex-col p-3 pt-1 space-y-2">
                      <a
                        href={relHref}
                        onClick={handleOpenRelated}
                        className="text-left text-xs font-medium leading-snug text-[#241115] line-clamp-2 min-h-[2.4em] hover:text-[#B91C1C] transition-colors"
                      >
                        {rel.brand} {rel.name}
                      </a>

                      <div className="mt-auto space-y-2.5 pt-1">
                        <div className="flex flex-wrap items-baseline gap-1.5 text-xs tabular-nums">
                          {rel.mrp && rel.mrp > rel.price && (
                            <span className="text-[11px] text-[#8E7379] line-through">
                              {formatINR(rel.mrp)}
                            </span>
                          )}
                          <span className="text-sm font-bold text-[#241115]">
                            {formatINR(rel.price)}
                          </span>
                          {relDiscount > 0 && (
                            <span className="text-[11px] font-semibold text-[#B91C1C]">
                              ({relDiscount}% off)
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onAddToBag(rel, 0, 1)}
                          className="w-full rounded-md bg-[#B91C1C] px-3 py-2 text-[11px] font-semibold uppercase tracking-wide text-white transition-colors hover:bg-[#991B1B]"
                        >
                          Add to Bag
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {relatedProducts.length > 4 && (
              <button
                type="button"
                onClick={() => scrollCarousel(1)}
                disabled={!carouselCanScrollRight}
                aria-label="Scroll related products right"
                className="hidden sm:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 h-10 w-10 items-center justify-center rounded-full border border-[#EFE3E3] bg-white text-[#241115] shadow-md transition-opacity hover:border-[#241115] disabled:opacity-35"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </section>
      )}

      {/* Storefront Trust Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-6 rounded-xl border border-[#EFE3E3] bg-white px-6 py-5">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-[#241115]">100% Authentic</p>
            <p className="text-xs text-[#755A60]">
              All our products are directly sourced from authorized brands.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Truck className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-[#241115]">Easy Returns</p>
            <p className="text-xs text-[#755A60]">
              Hassle-free pick-ups and support on eligible orders.
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3">
          <Star className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-[#241115]">Curated Selection</p>
            <p className="text-xs text-[#755A60]">
              Over 100 beauty, fragrance &amp; styling appliance brands.
            </p>
          </div>
        </div>
      </section>

      {/* Mobile Sticky Bottom Buy Bar */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[#EFE3E3] bg-white/95 backdrop-blur px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0 tabular-nums">
          <p className="text-[11px] text-[#755A60] truncate">{variant.label}</p>
          <p className="text-base font-bold text-[#241115] leading-tight">
            {formatINR(variant.price * quantity)}
          </p>
        </div>
        <button
          type="button"
          disabled={!product.inStock}
          onClick={() => onAddToBag(product, selectedVariantIdx, quantity)}
          className="inline-flex items-center justify-center gap-2 rounded-md bg-[#B91C1C] px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-white hover:bg-[#991B1B] disabled:opacity-60 whitespace-nowrap"
        >
          <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{product.inStock ? 'Add to Bag' : 'Out of Stock'}</span>
        </button>
      </div>
    </article>
  );
};

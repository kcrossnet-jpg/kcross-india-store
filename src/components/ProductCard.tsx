import React from 'react';
import { Heart, Plus } from 'lucide-react';
import { Product } from '../types/store';
import { buildProductPath, formatINR, getDiscountPercent } from '../utils/storeLogic';
import { ProductArt } from './ProductArt';

interface ProductCardProps {
  product: Product;
  isWishlisted: boolean;
  onSelect: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isWishlisted,
  onSelect,
  onQuickAdd,
  onToggleWishlist,
}) => {
  const discount = getDiscountPercent(product.price, product.mrp);
  const productHref = buildProductPath(product.slug);

  const handleOpenLink = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onSelect(product);
  };

  return (
    <article className="group flex flex-col bg-white border border-[#EFE3E3] rounded-xl overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(61,8,20,0.08)]">
      <div className="relative">
        <a
          href={productHref}
          onClick={handleOpenLink}
          className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
          aria-label={`View details for ${product.brand} ${product.name}`}
        >
          <ProductArt
            form={product.visualForm}
            brand={product.brand}
            surfaceTone={product.surfaceTone}
            accentTone={product.accentTone}
            imageUrl={product.imageUrl}
            imageAlt={`${product.brand} ${product.name}`}
            className="aspect-[4/3] w-full"
          />
        </a>

        <button
          type="button"
          onClick={() => onToggleWishlist(product.id)}
          aria-label={
            isWishlisted
              ? `Remove ${product.name} from wishlist`
              : `Save ${product.name} to wishlist`
          }
          aria-pressed={isWishlisted}
          className="absolute top-3 right-3 flex h-9 w-9 items-center justify-center rounded-lg bg-white/90 text-[#241115] border border-[#EFE3E3] transition-colors hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
        >
          <Heart
            className={`h-4 w-4 ${
              isWishlisted ? 'fill-[#B91C1C] text-[#B91C1C]' : 'text-[#755A60]'
            }`}
          />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-4">
        {/* Zero-pill metadata line with typographic separator */}
        <div className="flex items-center gap-1.5 text-xs text-[#755A60] truncate">
          <span className="font-semibold text-[#241115]">{product.brand}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{product.subCategory}</span>
          {product.tag && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-[#B91C1C] shrink-0">{product.tag}</span>
            </>
          )}
        </div>

        <a
          href={productHref}
          onClick={handleOpenLink}
          className="mt-1.5 text-left text-base font-semibold leading-snug text-[#241115] hover:text-[#B91C1C] transition-colors focus-visible:outline-none"
        >
          {product.name}
        </a>

        <p className="mt-1 text-xs text-[#755A60] line-clamp-1">{product.subtitle}</p>

        <div className="mt-auto pt-4 flex items-center justify-between gap-3 border-t border-[#F7EAEC]">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 tabular-nums">
              <span className="text-[15px] font-bold text-[#241115]">
                {formatINR(product.price)}
              </span>
              {product.mrp && (
                <span className="text-xs text-[#755A60] line-through">
                  {formatINR(product.mrp)}
                </span>
              )}
            </div>
            {discount > 0 ? (
              <span className="block text-[11px] font-semibold text-[#B91C1C] tabular-nums">
                Save {discount}%
              </span>
            ) : (
              <span className="block text-[11px] text-[#755A60] tabular-nums">
                {product.rating.toFixed(1)} ({product.reviewCount})
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onQuickAdd(product)}
            aria-label={`Add ${product.name} to bag`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#241115] bg-transparent px-3 py-2 text-xs font-semibold text-[#241115] whitespace-nowrap shrink-0 transition-colors hover:bg-[#B91C1C] hover:border-[#B91C1C] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B91C1C]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>
      </div>
    </article>
  );
};

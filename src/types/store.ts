export type CategoryId =
  | 'all'
  | 'makeup'
  | 'skin'
  | 'hair'
  | 'fragrance'
  | 'bath-body'
  | 'mom-baby'
  | 'appliances';

export type VisualForm =
  | 'serum'
  | 'cleanser'
  | 'jar'
  | 'lipstick'
  | 'concealer'
  | 'shampoo'
  | 'mask'
  | 'perfume'
  | 'mist'
  | 'appliance'
  | 'lotion'
  | 'baby'
  | 'giftcard';

export interface ProductVariant {
  label: string;
  price: number;
  mrp: number | null;
  swatchHex?: string;
}

export interface Product {
  id: string;
  slug: string;
  category: Exclude<CategoryId, 'all'>;
  subCategory: string;
  brand: string;
  name: string;
  subtitle: string;
  price: number;
  mrp: number | null;
  tag?: 'Bestseller' | 'Weekly Deal' | 'New' | 'Luxury' | 'Salon Pro';
  rating: number;
  reviewCount: number;
  inStock: boolean;
  visualForm: VisualForm;
  imageUrl?: string;
  galleryImages?: string[];
  surfaceTone: string;
  accentTone: string;
  description: string;
  keyIngredients: string[];
  howToUse: string;
  variants: ProductVariant[];
}

export interface CategoryInfo {
  id: Exclude<CategoryId, 'all'>;
  label: string;
  tagline: string;
  subCategories: string[];
  accentTone: string;
}

export interface BrandInfo {
  id: string;
  name: string;
  origin: string;
  tier: 'Luxury' | 'Derm Skincare' | 'Salon Pro' | 'Everyday Beauty';
  specialty: string;
  highlight: string;
}

export interface StoreLocation {
  id: string;
  city: string;
  name: string;
  address: string;
  hours: string;
  servicesAvailable: string[];
}

export interface BeautyService {
  id: string;
  name: string;
  category: 'Skin' | 'Hair' | 'Makeup' | 'Fragrance';
  duration: string;
  priceLabel: string;
  fee: number;
  summary: string;
  includes: string[];
}

export interface ServiceBooking {
  id: string;
  uid?: string;
  serviceId: string;
  serviceName: string;
  storeId: string;
  storeName: string;
  date: string;
  timeSlot: string;
  customerName: string;
  email: string;
  phoneNumber?: string;
  notes: string;
  status: 'Confirmed' | 'Pending';
  createdAt: string;
}

export interface OfferItem {
  code: string;
  title: string;
  description: string;
  minSpend: number;
  discountType: 'percent' | 'flat';
  discountValue: number;
  validNote: string;
}

export interface CartItem {
  key: string;
  productId: string;
  brand: string;
  name: string;
  variantLabel: string;
  price: number;
  mrp: number | null;
  quantity: number;
  visualForm: VisualForm;
  imageUrl?: string;
  surfaceTone: string;
  accentTone: string;
  isGiftCard?: boolean;
  giftRecipientEmail?: string;
  giftMessage?: string;
}

export type OrderTimelineStage = 'Placed' | 'Processing' | 'Shipped' | 'Delivered';

export interface OrderStatusEvent {
  status: 'Confirmed' | 'Packed' | 'In Transit' | 'Delivered';
  stage: OrderTimelineStage;
  timestamp: string;
  title: string;
  description: string;
}

export interface OrderEmailNotification {
  id: string;
  orderNumber: string;
  stage: OrderTimelineStage;
  status: 'Confirmed' | 'Packed' | 'In Transit' | 'Delivered';
  recipientEmail: string;
  subject: string;
  previewText: string;
  sentAt: string;
  deliveryChannel: 'email-api' | 'webhook' | 'automated-dispatch';
  linkedEndpoint?: string;
  remoteSynced?: boolean;
}

export interface PendingCheckoutDraft {
  customerName: string;
  email: string;
  phoneNumber?: string;
  address: string;
  city: string;
  pinCode: string;
  preferredMethod: 'UPI' | 'Card' | 'COD';
}

export interface PaymentVerificationInput {
  method: 'UPI' | 'Card' | 'COD';
  upiMode?: 'qr' | 'vpa';
  upiId?: string;
  qrConfirmed?: boolean;
  cardHolder?: string;
  cardNumber?: string;
  cardExpiry?: string;
  cardCvv?: string;
  codConfirmed?: boolean;
}

export interface RazorpayOrderPayload {
  id: string;
  entity: 'order';
  amount: number;
  amount_due: number;
  amount_paid: number;
  attempts: number;
  created_at: number;
  currency: 'INR';
  notes: Record<string, string>;
  offer_id: string | null;
  receipt: string;
  status: 'created' | 'attempted' | 'paid';
}

export interface RazorpayGatewayConfigResponse {
  ok: boolean;
  configured: boolean;
  mode: 'live' | 'sandbox';
  currency: 'INR';
  merchantVpa?: string;
  merchantName?: string;
}

export interface RazorpayCreateOrderResponse {
  ok: boolean;
  mode: 'live' | 'sandbox';
  keyId: string | null;
  order: RazorpayOrderPayload;
  sandboxToken?: string;
  notice?: string;
}

export interface RazorpayVerifyResponse {
  ok: boolean;
  verified: boolean;
  mode: 'live' | 'sandbox';
  razorpay_order_id: string;
  razorpay_payment_id: string;
  status: 'paid';
}

export interface GooglePayGatewayConfigResponse {
  ok: boolean;
  supportedMethod: 'https://tez.google.com/pay';
  merchantVpa: string;
  merchantName: string;
  mcc: string;
  gstIn?: string;
  gstRatePercent: number;
  currency: 'INR';
  mode: 'live' | 'sandbox';
}

export interface OrderRecord {
  uid?: string;
  orderNumber: string;
  placedAt: string;
  status: 'Confirmed' | 'Packed' | 'In Transit' | 'Delivered';
  paymentMethod: 'UPI' | 'Card' | 'COD';
  paymentRef?: string;
  paymentLabel?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  gpayTransactionId?: string;
  gpayInvoiceNo?: string;
  customerName: string;
  email: string;
  address: string;
  city: string;
  pinCode: string;
  items: CartItem[];
  subtotal: number;
  couponCode: string | null;
  couponDiscount: number;
  shippingFee: number;
  total: number;
  estimatedDelivery: string;
  source?: 'cloud' | 'local';
  backendOrderId?: string;
  statusHistory?: OrderStatusEvent[];
  emailNotifications?: OrderEmailNotification[];
}

export interface CustomerProfile {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  photoURL?: string;
  defaultAddress: string;
  defaultCity: string;
  defaultPinCode: string;
  wishlistIds: string[];
}

export type ActiveView =
  | 'home'
  | 'catalog'
  | 'product'
  | 'brands'
  | 'services'
  | 'offers'
  | 'gift-cards'
  | 'wishlist'
  | 'payment'
  | 'track-order'
  | 'login'
  | 'returns'
  | 'shipping'
  | 'faq'
  | 'contact'
  | 'our-story'
  | 'ingredients';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AuthProvider,
  ConfirmationResult,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  RecaptchaVerifier,
  reload,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile,
  useDeviceLanguage,
  User,
} from 'firebase/auth';
import { Heart, Menu, Search, ShoppingBag, User as UserIcon, X } from 'lucide-react';
import { auth, googleProvider, missingFirebaseEnvVars } from './firebase';
import { CATEGORIES, PRODUCTS } from './data/catalog';
import {
  ActiveView,
  CartItem,
  CategoryId,
  CustomerProfile,
  OrderEmailNotification,
  OrderRecord,
  OrderStatusEvent,
  PendingCheckoutDraft,
  Product,
  ServiceBooking,
} from './types/store';
import {
  buildPagePath,
  buildProductPath,
  buildReorderItems,
  calculateCartTotals,
  canPlaceOrder,
  getOrderStageLabel,
  getUserScopedStorageKey,
  isAuthMethodAvailable,
  LEGACY_SHARED_USER_STORAGE_KEYS,
  mapFirebaseAuthError,
  normalizePhoneNumberWithCountry,
  ORDER_TIMELINE_STEPS,
  OrderMetadataOverride,
  resolveBrandAutoDepartment,
  resolveProductFromPathname,
  resolveViewFromPathname,
  selectUserOnlyBookings,
  selectUserOnlyOrders,
  validateOtpCodeInput,
} from './utils/storeLogic';
import { submitOrderToCommerceBackend } from './services/commerceBackendService';
import {
  deleteBookingFromCloud,
  ensureCustomerDocs,
  saveBookingToCloud,
  saveCustomerDeliveryProfile,
  saveOrderToCloud,
  subscribeCustomerData,
  syncWishlistToCloud,
} from './services/customerAccountService';
import { dispatchOrderStatusEmail } from './services/orderNotificationService';
import { BagDrawer } from './components/BagDrawer';
import { BrandsView } from './components/BrandsView';
import { CatalogView } from './components/CatalogView';
import {
  FindStudioStorePage,
  IngredientStandardsPage,
  OurStoryPage,
} from './components/CompanyPages';
import { CustomerAuthView } from './components/CustomerAuthView';
import {
  ContactView,
  EditorialPolicyView,
  FaqView,
  TrackOrderView,
  WishlistView,
} from './components/HelpAndInfoViews';
import { HomeView } from './components/HomeView';
import { GiftCardsView, GiftCardStyleSelection, OffersView } from './components/OffersAndGiftCardsView';
import {
  AppStoreFooterBadges,
  OfflineIndicator,
  PWAInstallButton,
} from './components/MobileAppInstall';
import { PaymentGatewayView } from './components/PaymentGatewayView';
import { ProductDetailPage } from './components/ProductDetailPage';
import { ServicesView } from './components/ServicesView';
import { SocialMediaLinks } from './components/SocialMediaLinks';

declare global {
  interface Window {
    recaptchaVerifier?: RecaptchaVerifier;
    confirmationResult?: ConfirmationResult;
  }
}

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const initialUrlProduct = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return resolveProductFromPathname(PRODUCTS, window.location.pathname);
  }, []);
  const initialUrlView = useMemo<ActiveView>(() => {
    if (initialUrlProduct) return 'product';
    if (typeof window === 'undefined') return 'home';
    return resolveViewFromPathname(window.location.pathname) ?? 'home';
  }, [initialUrlProduct]);
  const [view, setView] = useState<ActiveView>(initialUrlView);
  const [category, setCategory] = useState<CategoryId>('all');
  const [subCategory, setSubCategory] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dealOnly, setDealOnly] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'featured' | 'price-asc' | 'price-desc' | 'discount'>(
    'featured'
  );

  const [cart, setCart] = useState<CartItem[]>(() => loadStored('bf_cart', []));
  const [wishlistIds, setWishlistIds] = useState<string[]>(() => loadStored('bf_wishlist', []));
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [bookings, setBookings] = useState<ServiceBooking[]>([]);
  const [cloudOrders, setCloudOrders] = useState<OrderRecord[]>([]);
  const [cloudBookings, setCloudBookings] = useState<ServiceBooking[]>([]);
  const [customerProfile, setCustomerProfile] = useState<CustomerProfile | null>(null);
  const [authReady, setAuthReady] = useState(!auth);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [pendingOrderLogin, setPendingOrderLogin] = useState(false);
  const [pendingBookingLogin, setPendingBookingLogin] = useState(false);
  const [pendingPhoneLabel, setPendingPhoneLabel] = useState<string | null>(null);

  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(() =>
    loadStored('bf_coupon', null)
  );

  const [isBagOpen, setIsBagOpen] = useState(false);
  const [bagInitialStep, setBagInitialStep] = useState<'bag' | 'checkout'>('bag');
  const [pendingCheckoutDraft, setPendingCheckoutDraft] = useState<PendingCheckoutDraft | null>(
    null
  );
  const [orderOverrides, setOrderOverrides] = useState<Record<string, OrderMetadataOverride>>({});
  const [latestPaymentNotification, setLatestPaymentNotification] =
    useState<OrderEmailNotification | null>(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(initialUrlProduct);
  const [selectedStoreSeed, setSelectedStoreSeed] = useState<string | undefined>(undefined);
  const [trackOrderSeed, setTrackOrderSeed] = useState<string>('');
  const [showPromoBar, setShowPromoBar] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const wishlistRef = useRef<string[]>(wishlistIds);
  wishlistRef.current = wishlistIds;
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);
  const phoneConfirmationRef = useRef<ConfirmationResult | null>(null);

  useEffect(() => {
    try {
      for (const legacyKey of LEGACY_SHARED_USER_STORAGE_KEYS) {
        localStorage.removeItem(legacyKey);
      }
      localStorage.removeItem('bf_guest_orders');
      localStorage.removeItem('bf_guest_order_meta');
      localStorage.removeItem('bf_guest_bookings');
      localStorage.removeItem('bf_gmail_autoprompt');
    } catch {
      // Ignore storage access errors
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('bf_cart', JSON.stringify(cart));
      localStorage.setItem('bf_coupon', JSON.stringify(appliedCoupon));
      if (authUser?.uid) {
        const ordKey = getUserScopedStorageKey('bf_orders', authUser.uid);
        const metaKey = getUserScopedStorageKey('bf_order_meta', authUser.uid);
        const bkgKey = getUserScopedStorageKey('bf_bookings', authUser.uid);
        const wishKey = getUserScopedStorageKey('bf_wishlist', authUser.uid);
        if (ordKey) localStorage.setItem(ordKey, JSON.stringify(orders));
        if (metaKey) localStorage.setItem(metaKey, JSON.stringify(orderOverrides));
        if (bkgKey) localStorage.setItem(bkgKey, JSON.stringify(bookings));
        if (wishKey) localStorage.setItem(wishKey, JSON.stringify(wishlistIds));
      } else {
        localStorage.setItem('bf_wishlist', JSON.stringify(wishlistIds));
      }
    } catch {
      // Ignore storage quota issues
    }
  }, [cart, wishlistIds, orders, orderOverrides, bookings, appliedCoupon, authUser?.uid]);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }

    let unsubCloud = () => {};

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      unsubCloud();
      unsubCloud = () => {};

      if (!user) {
        setAuthUser(null);
        setAuthReady(true);
        setCloudOrders([]);
        setCloudBookings([]);
        setCustomerProfile(null);
        setOrders([]);
        setOrderOverrides({});
        setBookings([]);
        setPendingCheckoutDraft(null);
        setLatestPaymentNotification(null);
        setWishlistIds(loadStored('bf_wishlist', []));
        return;
      }

      const ordKey = getUserScopedStorageKey('bf_orders', user.uid);
      const metaKey = getUserScopedStorageKey('bf_order_meta', user.uid);
      const bkgKey = getUserScopedStorageKey('bf_bookings', user.uid);
      const wishKey = getUserScopedStorageKey('bf_wishlist', user.uid);

      const scopedOrders = ordKey ? loadStored<OrderRecord[]>(ordKey, []) : [];
      const scopedMeta = metaKey ? loadStored<Record<string, OrderMetadataOverride>>(metaKey, {}) : {};
      const scopedBookings = bkgKey ? loadStored<ServiceBooking[]>(bkgKey, []) : [];
      const guestWishlist = loadStored<string[]>('bf_wishlist', []);
      const scopedWishlist = wishKey ? loadStored<string[]>(wishKey, guestWishlist) : guestWishlist;
      const mergedInitialWishlist = Array.from(new Set([...scopedWishlist, ...guestWishlist])).slice(0, 50);

      setAuthUser(user);
      setAuthReady(true);
      setAuthError(null);
      setOrders(scopedOrders.filter((o) => o.uid === user.uid));
      setOrderOverrides(scopedMeta);
      setBookings(scopedBookings.filter((b) => b.uid === user.uid));
      setWishlistIds(mergedInitialWishlist);
      wishlistRef.current = mergedInitialWishlist;

      void ensureCustomerDocs(user, mergedInitialWishlist).catch(() => {
        // Error surfaced cleanly via handleFirestoreError logs
      });

      unsubCloud = subscribeCustomerData(user, {
        onProfile: (prof) => {
          setCustomerProfile(prof);
          if (prof.wishlistIds.length > 0) {
            const combined = Array.from(new Set([...wishlistRef.current, ...prof.wishlistIds])).slice(0, 50);
            setWishlistIds(combined);
          }
        },
        onOrders: (nextOrders) => {
          setCloudOrders(nextOrders);
        },
        onBookings: (nextBookings) => {
          setCloudBookings(nextBookings);
        },
      });
    });

    return () => {
      unsubCloud();
      unsubAuth();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !authUser) return;
    if (pendingOrderLogin) {
      setPendingOrderLogin(false);
      if (view === 'login') {
        setView('home');
      }
      if (cart.length > 0) {
        setIsBagOpen(true);
      }
      return;
    }
    if (pendingBookingLogin) {
      setPendingBookingLogin(false);
      if (view === 'login') {
        setView('services');
      }
    }
  }, [authReady, authUser, pendingOrderLogin, pendingBookingLogin, view, cart.length]);

  const notify = (msg: string) => {
    setToast(msg);
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const defaultTitleRef = useRef<string>(
    typeof document !== 'undefined' ? document.title : 'kcross india store'
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (view === 'product' && selectedProduct) {
      document.title = `${selectedProduct.brand} ${selectedProduct.name} | kcross india store`;
    } else if (view === 'stores') {
      document.title = 'Find a Studio Store | kcross india store';
    } else if (view === 'our-story') {
      document.title = 'Our Story | kcross india store';
    } else if (view === 'ingredients') {
      document.title = 'Ingredient Standards | kcross india store';
    } else if (view === 'gift-cards') {
      document.title = 'Gift Cards | kcross india store';
    } else {
      document.title = defaultTitleRef.current;
    }
  }, [view, selectedProduct]);

  const previousViewRef = useRef<ActiveView>('home');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = (event: PopStateEvent) => {
      const matchedProduct = resolveProductFromPathname(PRODUCTS, window.location.pathname);
      if (matchedProduct) {
        setSelectedProduct(matchedProduct);
        setView('product');
        setIsMobileMenuOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      setSelectedProduct(null);
      const matchedStaticView = resolveViewFromPathname(window.location.pathname);
      if (matchedStaticView) {
        setView(matchedStaticView);
        setIsMobileMenuOpen(false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const stateView = (event.state as { view?: ActiveView } | null)?.view;
      if (stateView && stateView !== 'product') {
        setView(stateView);
      } else {
        setView((prev) =>
          prev === 'product' ||
          prev === 'stores' ||
          prev === 'our-story' ||
          prev === 'ingredients' ||
          prev === 'gift-cards'
            ? previousViewRef.current && previousViewRef.current !== prev
              ? previousViewRef.current
              : 'home'
            : prev
        );
      }
      setIsMobileMenuOpen(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const syncRootUrl = (targetView?: ActiveView) => {
    if (typeof window === 'undefined') return;
    const nextPath = targetView ? buildPagePath(targetView) : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({ view: targetView ?? 'home' }, '', nextPath);
    }
  };

  const handleOpenProduct = (product: Product) => {
    if (view !== 'product') {
      previousViewRef.current = view;
    }
    setSelectedProduct(product);
    setView('product');
    setIsMobileMenuOpen(false);
    if (typeof window !== 'undefined') {
      const nextPath = buildProductPath(product.slug);
      if (window.location.pathname !== nextPath) {
        window.history.replaceState({ view: previousViewRef.current }, '', window.location.href);
        window.history.pushState(
          { view: 'product', slug: product.slug, fromView: previousViewRef.current },
          '',
          nextPath
        );
      }
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigate = (nextView: ActiveView) => {
    if (nextView !== 'product') {
      syncRootUrl(nextView);
      setSelectedProduct(null);
    }
    setView(nextView);
    setIsMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateCategory = (cat: CategoryId, deals = false, nextSubCategory = 'all') => {
    syncRootUrl('catalog');
    setSelectedProduct(null);
    setCategory(cat);
    setSubCategory(nextSubCategory);
    setBrandFilter('all');
    setDealOnly(deals);
    setView('catalog');
    setIsMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectBrand = (brandName: string, preferredCategory?: CategoryId) => {
    syncRootUrl('catalog');
    setSelectedProduct(null);
    const nextCategory = resolveBrandAutoDepartment(PRODUCTS, brandName, preferredCategory);
    setCategory(nextCategory);
    setSubCategory('all');
    setBrandFilter(brandName);
    setDealOnly(false);
    setSearchQuery('');
    setView('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleResetFilters = () => {
    setCategory('all');
    setSubCategory('all');
    setBrandFilter('all');
    setSearchQuery('');
    setDealOnly(false);
    setSortBy('featured');
  };

  const addProductToBag = (product: Product, variantIndex = 0, qty = 1) => {
    const variant = product.variants[variantIndex] ?? product.variants[0];
    const key = `${product.id}::${variant.label}`;
    setCart((prev) => {
      const existing = prev.find((item) => item.key === key);
      if (existing) {
        return prev.map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + qty } : item
        );
      }
      return [
        ...prev,
        {
          key,
          productId: product.id,
          brand: product.brand,
          name: product.name,
          variantLabel: variant.label,
          price: variant.price,
          mrp: variant.mrp,
          quantity: qty,
          visualForm: product.visualForm,
          imageUrl: product.imageUrl,
          surfaceTone: product.surfaceTone,
          accentTone: product.accentTone,
        },
      ];
    });
    notify(`Added ${product.name} to bag`);
  };

  const handleAddGiftCard = (
    amount: number,
    recipientEmail: string,
    message: string,
    cardStyle?: GiftCardStyleSelection
  ) => {
    const editionLabel = cardStyle?.editionLabel || 'Crimson Holiday';
    const key = `gift-${amount}-${recipientEmail}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setCart((prev) => [
      ...prev,
      {
        key,
        productId: 'gift-card',
        brand: 'kcross india store',
        name: `kcross india store ${editionLabel} Gift Card`,
        variantLabel: `For ${recipientEmail}`,
        price: amount,
        mrp: null,
        quantity: 1,
        visualForm: 'giftcard',
        surfaceTone: cardStyle?.surfaceTone || '#FDF2F4',
        accentTone: cardStyle?.accentTone || '#B91C1C',
        isGiftCard: true,
        giftRecipientEmail: recipientEmail,
        giftMessage: message,
      },
    ]);
    notify(`Added ₹${amount.toLocaleString('en-IN')} Gift Card to bag`);
    setIsBagOpen(true);
  };

  const handleUpdateQuantity = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveItem = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const handleRequireLoginForOrder = () => {
    setPendingBookingLogin(false);
    setPendingOrderLogin(true);
    setIsBagOpen(false);
    setAuthError(null);
    notify('Sign in to complete your order');
    navigate('login');
  };

  const handleRequireLoginForBooking = () => {
    setPendingOrderLogin(false);
    setPendingBookingLogin(true);
    setIsBagOpen(false);
    setAuthError(null);
    notify('Please sign in to confirm studio appointments');
    navigate('login');
  };

  const handleToggleWishlist = (productId: string) => {
    const exists = wishlistIds.includes(productId);
    const next = exists ? wishlistIds.filter((id) => id !== productId) : [...wishlistIds, productId];
    setWishlistIds(next);
    notify(exists ? 'Removed from wishlist' : 'Saved to wishlist');
    if (authUser) {
      void syncWishlistToCloud(authUser.uid, next).catch(() => {
        // Sync retries next state change
      });
    }
  };

  const appendOrderNotificationMeta = (
    orderNumber: string,
    notif: OrderEmailNotification,
    nextStatus?: OrderRecord['status'],
    newEvent?: OrderStatusEvent
  ) => {
    setOrderOverrides((prev) => {
      const existingMeta = prev[orderNumber] || {};
      const nextHistory = newEvent
        ? [
            ...(existingMeta.statusHistory || []).filter((ev) => ev.status !== newEvent.status),
            newEvent,
          ]
        : existingMeta.statusHistory;
      const nextNotifs = [notif, ...(existingMeta.emailNotifications || [])].slice(0, 12);
      return {
        ...prev,
        [orderNumber]: {
          ...existingMeta,
          ...(nextStatus ? { status: nextStatus } : {}),
          ...(nextHistory ? { statusHistory: nextHistory } : {}),
          emailNotifications: nextNotifs,
        },
      };
    });

    setOrders((prev) =>
      prev.map((o) =>
        o.orderNumber === orderNumber
          ? {
              ...o,
              ...(nextStatus ? { status: nextStatus } : {}),
              ...(newEvent
                ? {
                    statusHistory: [
                      ...(o.statusHistory || []).filter((ev) => ev.status !== newEvent.status),
                      newEvent,
                    ],
                  }
                : {}),
              emailNotifications: [notif, ...(o.emailNotifications || [])].slice(0, 12),
            }
          : o
      )
    );
  };

  const handleProceedToPayment = (draft: PendingCheckoutDraft) => {
    const orderGate = canPlaceOrder({
      authReady,
      isAuthenticated: Boolean(authUser),
      itemCount: cart.length,
    });
    if (!orderGate.allowed) {
      notify(orderGate.reason || 'Please sign in before placing an order.');
      if (!authUser) {
        handleRequireLoginForOrder();
      }
      return;
    }
    setPendingCheckoutDraft(draft);
    setBagInitialStep('bag');
    setIsBagOpen(false);
    navigate('payment');
  };

  const handlePlaceOrder = (order: OrderRecord): boolean => {
    const orderGate = canPlaceOrder({
      authReady,
      isAuthenticated: Boolean(authUser),
      itemCount: order.items.length,
    });
    if (!orderGate.allowed || !authUser) {
      notify(orderGate.reason || 'Please sign in before placing an order.');
      if (!authUser) {
        handleRequireLoginForOrder();
      }
      return false;
    }

    const scopedOrder: OrderRecord = {
      ...order,
      uid: authUser.uid,
    };

    setOrders((prev) => [scopedOrder, ...prev.filter((o) => o.orderNumber !== scopedOrder.orderNumber)]);
    setOrderOverrides((prev) => ({
      ...prev,
      [scopedOrder.orderNumber]: {
        status: scopedOrder.status,
        paymentRef: scopedOrder.paymentRef,
        paymentLabel: scopedOrder.paymentLabel,
        razorpayOrderId: scopedOrder.razorpayOrderId,
        razorpayPaymentId: scopedOrder.razorpayPaymentId,
        statusHistory: scopedOrder.statusHistory,
        emailNotifications: scopedOrder.emailNotifications,
      },
    }));
    setCart([]);
    setAppliedCoupon(null);
    notify(`Order ${scopedOrder.orderNumber} placed`);

    void saveOrderToCloud(authUser.uid, scopedOrder).catch(() => {
      // Cloud sync errors logged via handleFirestoreError
    });

    void (async () => {
      const idToken = await authUser.getIdToken().catch(() => null);
      const backendResult = await submitOrderToCommerceBackend(
        scopedOrder,
        idToken,
        authUser.uid
      );
      if (backendResult.orderId) {
        setOrders((prev) =>
          prev.map((o) =>
            o.orderNumber === scopedOrder.orderNumber
              ? { ...o, backendOrderId: backendResult.orderId }
              : o
          )
        );
        if (backendResult.synced && backendResult.orderId !== scopedOrder.orderNumber) {
          notify(`Order ${scopedOrder.orderNumber} placed (ID: ${backendResult.orderId})`);
        }
      }
    })();

    void dispatchOrderStatusEmail(scopedOrder, scopedOrder.status).then((notif) => {
      setLatestPaymentNotification(notif);
      appendOrderNotificationMeta(scopedOrder.orderNumber, notif);
    });
    return true;
  };

  const handleAdvanceOrderStatus = async (
    order: OrderRecord,
    nextStatus: OrderRecord['status']
  ): Promise<OrderEmailNotification | null> => {
    const stepMeta = ORDER_TIMELINE_STEPS.find((s) => s.status === nextStatus);
    const nowIso = new Date().toISOString();
    const newEvent: OrderStatusEvent | undefined = stepMeta
      ? {
          status: stepMeta.status,
          stage: stepMeta.stage,
          timestamp: nowIso,
          title: stepMeta.title,
          description: stepMeta.description,
        }
      : undefined;

    const updatedOrder: OrderRecord = {
      ...order,
      status: nextStatus,
      statusHistory: newEvent
        ? [...(order.statusHistory || []).filter((ev) => ev.status !== nextStatus), newEvent]
        : order.statusHistory,
    };

    const notif = await dispatchOrderStatusEmail(updatedOrder, nextStatus);
    appendOrderNotificationMeta(order.orderNumber, notif, nextStatus, newEvent);
    notify(`Order ${order.orderNumber} → ${getOrderStageLabel(nextStatus)} · Email sent to ${order.email}`);
    return notif;
  };

  const handleTriggerStatusEmail = async (
    order: OrderRecord
  ): Promise<OrderEmailNotification | null> => {
    const notif = await dispatchOrderStatusEmail(order, order.status);
    appendOrderNotificationMeta(order.orderNumber, notif);
    notify(`Status email sent to ${order.email}`);
    return notif;
  };

  const handleReorderOrder = (order: OrderRecord) => {
    const reorderItems = buildReorderItems(order, PRODUCTS);
    if (reorderItems.length === 0) {
      notify('No in-stock catalog items available to reorder from this order.');
      return;
    }
    setCart((prev) => {
      const next = [...prev];
      for (const incoming of reorderItems) {
        const idx = next.findIndex((item) => item.key === incoming.key);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            quantity: Math.min(10, next[idx].quantity + incoming.quantity),
          };
        } else {
          next.push(incoming);
        }
      }
      return next;
    });
    setBagInitialStep('bag');
    setIsBagOpen(true);
    notify(`Added ${reorderItems.length} ${reorderItems.length === 1 ? 'item' : 'items'} from ${order.orderNumber} to bag`);
  };

  const handleCreateBooking = (booking: ServiceBooking): boolean => {
    if (!authUser) {
      handleRequireLoginForBooking();
      return false;
    }
    const scopedBooking: ServiceBooking = {
      ...booking,
      uid: authUser.uid,
    };
    setBookings((prev) => [scopedBooking, ...prev.filter((b) => b.id !== scopedBooking.id)]);
    notify(`Appointment ${scopedBooking.id} confirmed`);
    void saveBookingToCloud(authUser.uid, scopedBooking).catch(() => {
      // Cloud sync errors logged via handleFirestoreError
    });
    return true;
  };

  const handleDeleteBooking = (bookingId: string) => {
    setBookings((prev) => prev.filter((b) => b.id !== bookingId));
    setCloudBookings((prev) => prev.filter((b) => b.id !== bookingId));
    notify(`Appointment ${bookingId} deleted`);
    if (authUser) {
      void deleteBookingFromCloud(authUser.uid, bookingId).catch(() => {
        // Cloud sync errors logged via handleFirestoreError
      });
    }
  };

  const showFirebaseEnvError = () => {
    const missing =
      missingFirebaseEnvVars.length > 0
        ? ` Missing environment variable(s): ${missingFirebaseEnvVars.join(', ')}.`
        : '';
    setAuthError(
      `Firebase Authentication is not configured in this build.${missing} Configure Firebase keys before signing in.`
    );
  };

  const handleOAuthSignIn = async (provider: AuthProvider | null, providerLabel: string) => {
    if (!auth || !provider) {
      showFirebaseEnvError();
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, provider);
      if (cred.user) {
        await ensureCustomerDocs(cred.user, wishlistRef.current).catch(() => {});
      }
      notify(`Signed in with ${providerLabel}`);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setAuthError(mapFirebaseAuthError(code, host));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleGoogleSignIn = () => handleOAuthSignIn(googleProvider, 'Google');

  const clearRecaptchaVerifier = () => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // Ignore clear errors if widget was already removed
      }
      recaptchaVerifierRef.current = null;
    }
    if (typeof window !== 'undefined') {
      window.recaptchaVerifier = undefined;
    }
  };

  const handleSendPhoneOtp = async (
    rawPhone: string,
    recaptchaContainer: HTMLElement | null,
    countryDialCode = '+91'
  ): Promise<boolean> => {
    if (!isAuthMethodAvailable('mobile')) {
      setAuthError('Mobile Phone sign-in is temporarily unavailable. Please use Email ID or Google.');
      return false;
    }
    if (!auth) {
      showFirebaseEnvError();
      return false;
    }
    const normalizedPhone = normalizePhoneNumberWithCountry(rawPhone, countryDialCode);
    if (!normalizedPhone) {
      setAuthError('Enter a valid mobile phone number with country code.');
      return false;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      clearRecaptchaVerifier();
      if (recaptchaContainer) {
        recaptchaContainer.innerHTML = '';
      }
      const target = recaptchaContainer || 'recaptcha-container';
      const verifier = new RecaptchaVerifier(auth, target, {
        size: 'invisible',
      });
      recaptchaVerifierRef.current = verifier;
      if (typeof window !== 'undefined') {
        window.recaptchaVerifier = verifier;
      }
      useDeviceLanguage(auth);
      const confirmation = await signInWithPhoneNumber(auth, normalizedPhone, verifier);
      phoneConfirmationRef.current = confirmation;
      if (typeof window !== 'undefined') {
        window.confirmationResult = confirmation;
      }
      setPendingPhoneLabel(normalizedPhone);
      notify(`OTP sent to ${normalizedPhone}`);
      return true;
    } catch (err) {
      clearRecaptchaVerifier();
      const code = (err as { code?: string })?.code ?? '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setAuthError(mapFirebaseAuthError(code, host));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleVerifyPhoneOtp = async (
    otpCode: string,
    optionalName?: string
  ): Promise<boolean> => {
    if (!isAuthMethodAvailable('mobile')) {
      setAuthError('Mobile Phone sign-in is temporarily unavailable. Please use Email ID or Google.');
      return false;
    }
    const confirmation = phoneConfirmationRef.current;
    if (!confirmation) {
      setAuthError('Verification session expired. Request a new SMS code.');
      setPendingPhoneLabel(null);
      return false;
    }
    const otpErr = validateOtpCodeInput(otpCode);
    if (otpErr) {
      setAuthError(otpErr);
      return false;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const digits = otpCode.replace(/\D/g, '');
      const cred = await confirmation.confirm(digits);
      const cleanName = (optionalName ?? '').trim().slice(0, 120);
      if (cred.user && cleanName && !cred.user.displayName) {
        await updateProfile(cred.user, { displayName: cleanName });
        await reload(cred.user);
      }
      if (cred.user) {
        await ensureCustomerDocs(cred.user, wishlistRef.current).catch(() => {});
      }
      phoneConfirmationRef.current = null;
      if (typeof window !== 'undefined') {
        window.confirmationResult = undefined;
      }
      setPendingPhoneLabel(null);
      clearRecaptchaVerifier();
      notify('Signed in with Mobile Phone');
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setAuthError(mapFirebaseAuthError(code, host));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleResetPhoneOtp = () => {
    phoneConfirmationRef.current = null;
    if (typeof window !== 'undefined') {
      window.confirmationResult = undefined;
    }
    setPendingPhoneLabel(null);
    clearRecaptchaVerifier();
    setAuthError(null);
  };

  const handleEmailSignIn = async (emailInput: string, password: string) => {
    if (!auth) {
      showFirebaseEnvError();
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, emailInput.trim(), password);
      notify('Signed in with Email ID');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setAuthError(mapFirebaseAuthError(code, host));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleEmailRegister = async (
    fullName: string,
    emailInput: string,
    password: string
  ) => {
    if (!auth) {
      showFirebaseEnvError();
      return;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      const cred = await createUserWithEmailAndPassword(auth, emailInput.trim(), password);
      const cleanName = fullName.trim().slice(0, 120);
      if (cred.user && cleanName) {
        await updateProfile(cred.user, { displayName: cleanName });
        await reload(cred.user);
      }
      if (cred.user) {
        await ensureCustomerDocs(cred.user, wishlistRef.current).catch(() => {});
      }
      notify('Account created & signed in');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setAuthError(mapFirebaseAuthError(code, host));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSendPasswordReset = async (emailInput: string): Promise<boolean> => {
    if (!auth) {
      showFirebaseEnvError();
      return false;
    }
    setAuthError(null);
    setIsSigningIn(true);
    try {
      await sendPasswordResetEmail(auth, emailInput.trim());
      notify('Password reset email dispatched');
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      setAuthError(mapFirebaseAuthError(code, host));
      return false;
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    setPendingOrderLogin(false);
    setPendingBookingLogin(false);
    phoneConfirmationRef.current = null;
    if (typeof window !== 'undefined') {
      window.confirmationResult = undefined;
    }
    setPendingPhoneLabel(null);
    clearRecaptchaVerifier();
    await signOut(auth);
    notify('Signed out');
  };

  const handleSaveProfile = async (data: {
    displayName: string;
    email?: string;
    phoneNumber?: string;
    defaultAddress: string;
    defaultCity: string;
    defaultPinCode: string;
  }) => {
    if (!authUser) return;
    await saveCustomerDeliveryProfile(authUser.uid, {
      displayName: data.displayName,
      email: (data.email ?? '').trim() || authUser.email || '',
      phoneNumber: (data.phoneNumber ?? '').trim() || authUser.phoneNumber || '',
      defaultAddress: data.defaultAddress,
      defaultCity: data.defaultCity,
      defaultPinCode: data.defaultPinCode,
      wishlistIds,
    });
    notify('Delivery profile saved');
  };

  const mergedOrders = useMemo(
    () =>
      selectUserOnlyOrders({
        authReady,
        authUserUid: authUser?.uid ?? null,
        cloudOrders,
        localOrders: orders,
        orderOverrides,
      }),
    [authReady, authUser?.uid, cloudOrders, orders, orderOverrides]
  );

  const mergedBookings = useMemo(
    () =>
      selectUserOnlyBookings({
        authReady,
        authUserUid: authUser?.uid ?? null,
        cloudBookings,
        localBookings: bookings,
      }),
    [authReady, authUser?.uid, cloudBookings, bookings]
  );

  const customerPrefill = authUser
    ? {
        name: customerProfile?.displayName || authUser.displayName || '',
        email: customerProfile?.email || authUser.email || '',
        phoneNumber: customerProfile?.phoneNumber || authUser.phoneNumber || '',
        address: customerProfile?.defaultAddress || '',
        city: customerProfile?.defaultCity || '',
        pinCode: customerProfile?.defaultPinCode || '',
      }
    : undefined;

  const customerLabel = useMemo(() => {
    if (!authUser) return 'Sign In';
    const raw =
      customerProfile?.displayName ||
      authUser.displayName ||
      authUser.email?.split('@')[0] ||
      authUser.phoneNumber ||
      'Account';
    return raw.trim().split(/\s+/)[0].slice(0, 14) || 'Account';
  }, [authUser, customerProfile]);

  const handleHeaderSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCategory('all');
    setSubCategory('all');
    setBrandFilter('all');
    setDealOnly(false);
    setView('catalog');
  };

  const totals = calculateCartTotals(cart, appliedCoupon);

  return (
    <div className="min-h-screen flex flex-col bg-[#FDFBF9] text-[#241115]">
      {/* Slim Dismissible Announcement Bar (<= 34px) */}
      {showPromoBar && (
        <div className="bg-[#6B0F1A] text-[#FDFBF9] text-xs px-4 py-1.5 flex items-center justify-center relative">
          <p className="truncate pr-6">
            <span className="font-semibold text-[#F4D59A]">Merry Christmas</span> · Free shipping
            over ₹999 · 100% Authentic &amp; Direct from Brands · Use code{' '}
            <span className="font-mono-num text-[#FCD38D]">GLOW15</span>
          </p>
          <button
            type="button"
            onClick={() => setShowPromoBar(false)}
            aria-label="Dismiss announcement"
            className="absolute right-3 p-1 text-white/75 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 border-b border-[#EFE3E3] bg-[#FDFBF9]/95 backdrop-blur">
        <div className="mx-auto max-w-[1200px] px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-5 lg:gap-8">
          {/* Zone 1: Brand logo + wordmark */}
          <a
            href="#home"
            onClick={(e) => {
              e.preventDefault();
              navigate('home');
            }}
            className="inline-flex items-center gap-1.5 sm:gap-2.5 font-display text-[15px] sm:text-lg lg:text-xl font-bold tracking-tight text-[#241115] whitespace-nowrap shrink-0"
          >
            <img
              src="/assets/aistudio/Kcross_India_Maroon_Stamp_Logo_3f400be3.png"
              alt="Kcross india"
              width={32}
              height={32}
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-md object-contain bg-white border border-[#EFE3E3] shrink-0"
            />
            <span>kcross india store</span>
          </a>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-4 lg:gap-7 text-sm font-medium text-[#593E43]">
            {(
              [
                ['catalog', 'Catalog'],
                ['brands', 'Brands'],
                ['services', 'Services'],
                ['offers', 'Offers'],
                ['gift-cards', 'Gift Cards'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => navigate(key)}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#B91C1C] ${
                  view === key ? 'text-[#B91C1C] font-semibold' : ''
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          {/* Zone 3: Sign In + Bag actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('login')}
              aria-label={authUser ? `Open account (${customerLabel})` : 'Sign in to customer account'}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                view === 'login'
                  ? 'border-[#B91C1C] bg-[#FDF2F4] text-[#B91C1C]'
                  : 'border-[#EFE3E3] bg-white text-[#241115] hover:border-[#241115]'
              }`}
            >
              <UserIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{authUser ? customerLabel : 'Sign In'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setBagInitialStep('bag');
                setIsBagOpen(true);
              }}
              aria-label={`Open shopping bag (${totals.itemCount} items)`}
              className="inline-flex items-center gap-1 sm:gap-2 rounded-lg bg-[#B91C1C] px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors hover:bg-[#991B1B]"
            >
              <ShoppingBag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="tabular-nums">Bag ({totals.itemCount})</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={isMobileMenuOpen}
              className="md:hidden flex h-8 w-8 items-center justify-center rounded-lg border border-[#EFE3E3] bg-white text-[#241115] shrink-0"
            >
              {isMobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer Nav */}
        {isMobileMenuOpen && (
          <div className="md:hidden border-t border-[#EFE3E3] bg-white px-4 py-2 shadow-lg">
            {(
              [
                ['home', 'Home'],
                ['catalog', 'All Products'],
                ['brands', 'Brands'],
                ['services', 'Services & Stores'],
                ['offers', 'Offers'],
                ['gift-cards', 'Gift Cards'],
                ['wishlist', `Wishlist (${wishlistIds.length})`],
                ['login', authUser ? 'My Account' : 'Customer Login'],
                ['track-order', 'Track Order'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => navigate(key)}
                className={`block w-full text-left py-2.5 text-sm border-b border-[#F7EAEC] last:border-b-0 transition-colors ${
                  view === key
                    ? 'font-semibold text-[#B91C1C]'
                    : 'font-medium text-[#241115]'
                }`}
              >
                {label}
              </button>
            ))}
            <div className="pt-2 pb-1">
              <PWAInstallButton className="w-full" />
            </div>
          </div>
        )}
      </header>

      {/* Non-sticky First Navigation Layer: Departments + Search + Wishlist */}
      <div className="border-b border-[#EFE3E3] bg-white">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-2.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex flex-wrap items-center gap-x-3.5 sm:gap-x-4 gap-y-1 text-xs font-medium text-[#593E43]">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigateCategory(cat.id, false)}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors hover:text-[#B91C1C] ${
                  view === 'catalog' && category === cat.id
                    ? 'text-[#B91C1C] font-semibold'
                    : ''
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 w-full lg:w-auto">
            <form onSubmit={handleHeaderSearchSubmit} className="relative flex-1 lg:w-56">
              <Search
                className="h-3.5 w-3.5 text-[#755A60] absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setSearchQuery(nextVal);
                  if (view !== 'catalog' && nextVal.trim().length > 0) {
                    setCategory('all');
                    setSubCategory('all');
                    setBrandFilter('all');
                    setDealOnly(false);
                    setView('catalog');
                  }
                }}
                placeholder="Search brands & products"
                aria-label="Search brands and products"
                className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] pl-8 pr-3 py-1.5 text-xs text-[#241115] placeholder:text-[#8E7379] focus:border-[#B91C1C] focus:outline-none"
              />
            </form>

            <button
              type="button"
              onClick={() => navigate('wishlist')}
              aria-label={`Open wishlist (${wishlistIds.length} saved)`}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#593E43] hover:text-[#B91C1C] whitespace-nowrap shrink-0 py-1"
            >
              <Heart
                className={`h-3.5 w-3.5 ${
                  wishlistIds.length > 0 ? 'fill-[#B91C1C] text-[#B91C1C]' : ''
                }`}
                aria-hidden="true"
              />
              <span className="tabular-nums">Wishlist ({wishlistIds.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 mx-auto w-full max-w-[1200px] px-4 sm:px-6">
        {view === 'home' && (
          <HomeView
            wishlistIds={wishlistIds}
            onSelectProduct={handleOpenProduct}
            onQuickAdd={(p) => addProductToBag(p, 0, 1)}
            onToggleWishlist={handleToggleWishlist}
            onNavigateCategory={navigateCategory}
            onNavigateView={navigate}
          />
        )}

        {view === 'catalog' && (
          <CatalogView
            category={category}
            subCategory={subCategory}
            brand={brandFilter}
            searchQuery={searchQuery}
            dealOnly={dealOnly}
            sortBy={sortBy}
            wishlistIds={wishlistIds}
            onChangeCategory={setCategory}
            onChangeSubCategory={setSubCategory}
            onChangeBrand={setBrandFilter}
            onChangeSearch={setSearchQuery}
            onToggleDealOnly={setDealOnly}
            onChangeSort={setSortBy}
            onResetFilters={handleResetFilters}
            onSelectProduct={handleOpenProduct}
            onQuickAdd={(p) => addProductToBag(p, 0, 1)}
            onToggleWishlist={handleToggleWishlist}
          />
        )}

        {view === 'product' && selectedProduct && (
          <ProductDetailPage
            product={selectedProduct}
            wishlistIds={wishlistIds}
            onNavigateHome={() => navigate('home')}
            onNavigateCategory={(cat, sub) => navigateCategory(cat, false, sub ?? 'all')}
            onSelectBrand={handleSelectBrand}
            onSelectProduct={handleOpenProduct}
            onAddToBag={addProductToBag}
            onToggleWishlist={handleToggleWishlist}
            onOpenSupport={() => navigate('contact')}
          />
        )}

        {view === 'brands' && <BrandsView onSelectBrand={handleSelectBrand} />}

        {view === 'services' && (
          <ServicesView
            bookings={mergedBookings}
            initialStoreId={selectedStoreSeed}
            defaultCustomer={customerPrefill}
            onCreateBooking={handleCreateBooking}
            onDeleteBooking={handleDeleteBooking}
          />
        )}

        {view === 'stores' && (
          <FindStudioStorePage
            onBookAtStore={(storeId) => {
              setSelectedStoreSeed(storeId);
              navigate('services');
            }}
            onNavigateContact={() => navigate('contact')}
          />
        )}

        {view === 'offers' && (
          <OffersView
            activeCoupon={totals.couponCode}
            wishlistIds={wishlistIds}
            onApplyCouponAndOpenBag={(code) => {
              setAppliedCoupon(code);
              setIsBagOpen(true);
            }}
            onSelectProduct={handleOpenProduct}
            onQuickAdd={(p) => addProductToBag(p, 0, 1)}
            onToggleWishlist={handleToggleWishlist}
          />
        )}

        {view === 'gift-cards' && <GiftCardsView onAddGiftCardToBag={handleAddGiftCard} />}

        {view === 'wishlist' && (
          <WishlistView
            wishlistIds={wishlistIds}
            onSelectProduct={handleOpenProduct}
            onQuickAdd={(p) => addProductToBag(p, 0, 1)}
            onToggleWishlist={handleToggleWishlist}
            onBrowseCatalog={() => navigateCategory('all', false)}
          />
        )}

        {view === 'payment' && (
          <PaymentGatewayView
            items={cart}
            appliedCoupon={appliedCoupon}
            draft={pendingCheckoutDraft}
            authReady={authReady}
            isAuthenticated={Boolean(authUser)}
            authUserUid={authUser?.uid ?? null}
            latestNotification={latestPaymentNotification}
            onEditDelivery={() => {
              setBagInitialStep('checkout');
              setIsBagOpen(true);
            }}
            onRequireLogin={handleRequireLoginForOrder}
            onPlaceOrder={handlePlaceOrder}
            onTrackOrder={(orderNo) => {
              setTrackOrderSeed(orderNo);
              navigate('track-order');
            }}
            onContinueShopping={() => navigateCategory('all', false)}
          />
        )}

        {view === 'track-order' && (
          <TrackOrderView
            orders={mergedOrders}
            initialOrderNumber={trackOrderSeed}
            authReady={authReady}
            isAuthenticated={Boolean(authUser)}
            authUserUid={authUser?.uid ?? null}
            onRequireLogin={handleRequireLoginForOrder}
            onAdvanceOrderStatus={handleAdvanceOrderStatus}
            onTriggerStatusEmail={handleTriggerStatusEmail}
          />
        )}

        {view === 'login' && (
          <CustomerAuthView
            authReady={authReady}
            authUser={authUser}
            profile={customerProfile}
            orders={mergedOrders}
            bookings={mergedBookings}
            wishlistCount={wishlistIds.length}
            authError={authError}
            isSigningIn={isSigningIn}
            pendingPhoneLabel={pendingPhoneLabel}
            onSignInWithGoogle={() => void handleGoogleSignIn()}
            onSendPhoneOtp={handleSendPhoneOtp}
            onVerifyPhoneOtp={handleVerifyPhoneOtp}
            onResetPhoneOtp={handleResetPhoneOtp}
            onEmailSignIn={handleEmailSignIn}
            onEmailRegister={handleEmailRegister}
            onSendPasswordReset={handleSendPasswordReset}
            onClearAuthError={() => setAuthError(null)}
            onSignOut={() => void handleSignOut()}
            onSaveProfile={handleSaveProfile}
            onNavigateView={navigate}
            onTrackOrder={(orderNo) => {
              setTrackOrderSeed(orderNo);
              navigate('track-order');
            }}
            onReorderOrder={handleReorderOrder}
            onDeleteBooking={handleDeleteBooking}
            requireLoginForOrder={pendingOrderLogin}
            requireLoginForBooking={pendingBookingLogin}
          />
        )}

        {view === 'contact' && <ContactView />}
        {view === 'faq' && <FaqView />}
        {view === 'our-story' && (
          <OurStoryPage
            onBrowseBrands={() => navigate('brands')}
            onFindStore={() => navigate('stores')}
            onBrowseCatalog={() => navigateCategory('all', false)}
          />
        )}
        {view === 'ingredients' && (
          <IngredientStandardsPage
            onSelectBrand={(brandName) => handleSelectBrand(brandName)}
            onBrowseCategory={(cat) => navigateCategory(cat, false)}
          />
        )}
        {(view === 'returns' || view === 'shipping') && <EditorialPolicyView mode={view} />}
      </main>

      {/* Clean Editorial Footer */}
      <footer className="border-t border-[#EFE3E3] bg-white text-sm text-[#593E43]">
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 py-10 sm:py-12 grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-8">
          <div className="sm:col-span-3 lg:col-span-1 space-y-2.5">
            <div className="inline-flex items-center gap-2.5">
              <img
                src="/assets/aistudio/Kcross_India_Maroon_Stamp_Logo_3f400be3.png"
                alt="Kcross india"
                width={40}
                height={40}
                className="h-10 w-10 rounded-lg object-contain bg-white border border-[#EFE3E3] shrink-0"
              />
              <span className="font-display text-2xl font-semibold text-[#241115] block">
                kcross india store
              </span>
            </div>
            <p className="text-xs text-[#755A60] max-w-[32ch] leading-relaxed">
              Curated beauty, salon haircare, luxury fragrances &amp; in-store studio services
              across India.
            </p>
            <p className="text-xs text-[#241115] font-medium pt-1">
              <a
                href="mailto:kcross.net@gmail.com"
                className="hover:text-[#B91C1C] transition-colors"
              >
                kcross.net@gmail.com
              </a>
            </p>
            <div className="pt-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#755A60] mb-2">
                Follow &amp; Connect
              </p>
              <SocialMediaLinks />
            </div>
            <AppStoreFooterBadges />
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[#241115] mb-3">
              Departments
            </h3>
            <ul className="space-y-2 text-xs">
              {CATEGORIES.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => navigateCategory(c.id, false)}
                    className="hover:text-[#B91C1C]"
                  >
                    {c.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[#241115] mb-3">
              Help &amp; Policies
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => navigate('login')} className="hover:text-[#B91C1C]">
                  {authUser ? 'My Account' : 'Customer Login'}
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('track-order')} className="hover:text-[#B91C1C]">
                  Track Order
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('returns')} className="hover:text-[#B91C1C]">
                  Returns &amp; Cancellations
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('shipping')} className="hover:text-[#B91C1C]">
                  Shipping Policy
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('faq')} className="hover:text-[#B91C1C]">
                  FAQs
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('contact')} className="hover:text-[#B91C1C]">
                  Contact Us / Help Centre
                </button>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="font-sans text-xs font-semibold uppercase tracking-wider text-[#241115] mb-3">
              Services &amp; Company
            </h3>
            <ul className="space-y-2 text-xs">
              <li>
                <button type="button" onClick={() => navigate('stores')} className="hover:text-[#B91C1C]">
                  Find a Studio Store
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('gift-cards')} className="hover:text-[#B91C1C]">
                  Gift Cards
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('our-story')} className="hover:text-[#B91C1C]">
                  Our Story
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('ingredients')} className="hover:text-[#B91C1C]">
                  Ingredient Standards
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-[#EFE3E3] px-4 sm:px-6 py-4 mx-auto max-w-[1200px] flex flex-wrap items-center justify-between gap-2 text-xs text-[#755A60]">
          <span>© 2026 kcross india store · kcrossindia.store. All rights reserved.</span>
          <span>100% Authentic · Direct Brand Sourcing · Pan-India Delivery</span>
        </div>
      </footer>

      {/* Drawers */}

      <BagDrawer
        isOpen={isBagOpen}
        initialStep={bagInitialStep}
        items={cart}
        appliedCoupon={appliedCoupon}
        authReady={authReady}
        isAuthenticated={Boolean(authUser)}
        defaultCustomer={customerPrefill}
        onClose={() => setIsBagOpen(false)}
        onUpdateQuantity={handleUpdateQuantity}
        onRemoveItem={handleRemoveItem}
        onApplyCoupon={setAppliedCoupon}
        onRequireLogin={handleRequireLoginForOrder}
        onProceedToPayment={handleProceedToPayment}
      />

      <OfflineIndicator />

      {/* Toast feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)] text-center rounded-lg bg-[#3B0A14] border border-[#6E1626] px-4 py-2.5 text-xs font-medium text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

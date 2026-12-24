import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  buildFirestoreErrorInfo,
  db,
  ensureFirestoreReachable,
  handleFirestoreError,
  isFirestoreConnectivityError,
  OperationType,
} from '../firebase';
import { PRODUCTS } from '../data/catalog';
import {
  CartItem,
  CustomerProfile,
  OrderRecord,
  ServiceBooking,
  VisualForm,
} from '../types/store';
import {
  formatOrderItemsSummary,
  resolveOrderItemsWithCatalog,
} from '../utils/storeLogic';

function sanitizeWishlist(ids: string[]): string[] {
  return Array.from(
    new Set(
      ids
        .filter((id) => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim().slice(0, 64))
    )
  ).slice(0, 50);
}

function handleOptionalFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): void {
  if (isFirestoreConnectivityError(error)) return;
  handleFirestoreError(error, operationType, path);
}

export async function ensureCustomerDocs(
  user: User,
  localWishlistIds: string[]
): Promise<void> {
  if (!db) return;
  if (!(await ensureFirestoreReachable())) return;
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/profile`;
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'profile');

  const safeDisplayName = (
    user.displayName ||
    user.email?.split('@')[0] ||
    user.phoneNumber ||
    'kcross india store Customer'
  )
    .trim()
    .slice(0, 120);
  const safePhoto = (user.photoURL || '').trim().slice(0, 500);
  const safeEmail = (user.email || '').trim().slice(0, 160);
  const safePhone = (user.phoneNumber || '').trim().slice(0, 24);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.GET, userPath);
    return;
  }

  if (!userSnap.exists()) {
    try {
      await setDoc(userRef, {
        uid,
        displayName: safeDisplayName,
        ...(safePhoto ? { photoURL: safePhoto } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleOptionalFirestoreError(error, OperationType.CREATE, userPath);
      return;
    }
  }

  let privateSnap;
  try {
    privateSnap = await getDoc(privateRef);
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.GET, privatePath);
    return;
  }

  if (!privateSnap.exists()) {
    try {
      await setDoc(privateRef, {
        uid,
        email: safeEmail,
        ...(safePhone ? { phoneNumber: safePhone } : {}),
        defaultAddress: '',
        defaultCity: '',
        defaultPinCode: '',
        wishlistIds: sanitizeWishlist(localWishlistIds),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleOptionalFirestoreError(error, OperationType.CREATE, privatePath);
    }
  }
}

export async function saveCustomerDeliveryProfile(
  uid: string,
  payload: {
    displayName: string;
    email: string;
    phoneNumber?: string;
    defaultAddress: string;
    defaultCity: string;
    defaultPinCode: string;
    wishlistIds: string[];
  }
): Promise<void> {
  if (!db) return;
  if (!(await ensureFirestoreReachable())) return;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/profile`;
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'profile');
  const cleanName = (payload.displayName.trim() || 'kcross india store Customer').slice(0, 120);
  const cleanEmail = payload.email.trim().slice(0, 160);
  const cleanPhone = (payload.phoneNumber || '').trim().slice(0, 24);
  const cleanAddress = payload.defaultAddress.trim().slice(0, 300);
  const cleanCity = payload.defaultCity.trim().slice(0, 80);
  const rawPin = payload.defaultPinCode.trim();
  const cleanPin = /^[1-9][0-9]{5}$/.test(rawPin) ? rawPin : '';
  const cleanWishlist = sanitizeWishlist(payload.wishlistIds);

  try {
    const existingUser = await getDoc(userRef);
    if (existingUser.exists()) {
      await updateDoc(userRef, {
        displayName: cleanName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(userRef, {
        uid,
        displayName: cleanName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.WRITE, userPath);
    return;
  }

  try {
    const existingPrivate = await getDoc(privateRef);
    if (existingPrivate.exists()) {
      await updateDoc(privateRef, {
        email: cleanEmail,
        phoneNumber: cleanPhone,
        defaultAddress: cleanAddress,
        defaultCity: cleanCity,
        defaultPinCode: cleanPin,
        wishlistIds: cleanWishlist,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(privateRef, {
        uid,
        email: cleanEmail,
        ...(cleanPhone ? { phoneNumber: cleanPhone } : {}),
        defaultAddress: cleanAddress,
        defaultCity: cleanCity,
        defaultPinCode: cleanPin,
        wishlistIds: cleanWishlist,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.WRITE, privatePath);
  }
}

export async function syncWishlistToCloud(
  uid: string,
  wishlistIds: string[]
): Promise<void> {
  if (!db) return;
  if (!(await ensureFirestoreReachable())) return;
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/profile`;
  const userRef = doc(db, 'users', uid);
  const privateRef = doc(db, 'users', uid, 'private', 'profile');
  const cleanWishlist = sanitizeWishlist(wishlistIds);
  try {
    const existingPrivate = await getDoc(privateRef);
    if (existingPrivate.exists()) {
      await updateDoc(privateRef, {
        wishlistIds: cleanWishlist,
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingUser = await getDoc(userRef);
      if (!existingUser.exists()) {
        await setDoc(userRef, {
          uid,
          displayName: 'kcross india store Customer',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await setDoc(privateRef, {
        uid,
        email: '',
        defaultAddress: '',
        defaultCity: '',
        defaultPinCode: '',
        wishlistIds: cleanWishlist,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.WRITE, `${userPath} -> ${privatePath}`);
  }
}

export async function saveOrderToCloud(
  uid: string,
  order: OrderRecord
): Promise<void> {
  if (!db || !uid.trim()) return;
  if (!(await ensureFirestoreReachable())) return;
  const orderId = order.orderNumber.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
  const orderPath = `users/${uid}/orders/${orderId}`;
  const { itemsSummary, itemCount } = formatOrderItemsSummary(order.items);

  try {
    const userRef = doc(db, 'users', uid);
    const existingUser = await getDoc(userRef);
    if (!existingUser.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (order.customerName.trim() || 'kcross india store Customer').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const itemSnapshots = order.items.slice(0, 30).map((item) => ({
      productId: String(item.productId || 'item').slice(0, 64),
      brand: String(item.brand || 'kcross india store').slice(0, 80),
      name: String(item.name || 'Beauty Product').slice(0, 160),
      variantLabel: String(item.variantLabel || 'Standard').slice(0, 80),
      quantity: Math.max(1, Math.min(100, Math.round(Number(item.quantity) || 1))),
      price: Math.max(0, Number(item.price) || 0),
      ...(item.imageUrl ? { imageUrl: String(item.imageUrl).slice(0, 500) } : {}),
      visualForm: String(item.visualForm || 'serum').slice(0, 24),
      surfaceTone: String(item.surfaceTone || '#FFF3EB').slice(0, 24),
      accentTone: String(item.accentTone || '#C2410C').slice(0, 24),
    }));

    await setDoc(doc(db, 'users', uid, 'orders', orderId), {
      uid,
      orderNumber: orderId,
      status: 'Confirmed',
      paymentMethod: order.paymentMethod,
      ...(order.paymentRef ? { paymentRef: String(order.paymentRef).trim().slice(0, 80) } : {}),
      ...(order.paymentLabel ? { paymentLabel: String(order.paymentLabel).trim().slice(0, 120) } : {}),
      ...(order.razorpayOrderId
        ? { razorpayOrderId: String(order.razorpayOrderId).trim().slice(0, 64) }
        : {}),
      ...(order.razorpayPaymentId
        ? { razorpayPaymentId: String(order.razorpayPaymentId).trim().slice(0, 64) }
        : {}),
      customerName: order.customerName.trim().slice(0, 120),
      email: order.email.trim().slice(0, 160),
      address: order.address.trim().slice(0, 300),
      city: order.city.trim().slice(0, 80),
      pinCode: order.pinCode.trim().slice(0, 6),
      itemsSummary,
      itemCount,
      itemSnapshots,
      subtotal: Math.max(0, Number(order.subtotal)),
      ...(order.couponCode ? { couponCode: order.couponCode.trim().slice(0, 32) } : {}),
      couponDiscount: Math.max(0, Number(order.couponDiscount)),
      shippingFee: Math.max(0, Number(order.shippingFee)),
      total: Math.max(0, Number(order.total)),
      estimatedDelivery: order.estimatedDelivery.trim().slice(0, 140),
      placedAt: order.placedAt.slice(0, 40),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.CREATE, orderPath);
  }
}

export async function saveBookingToCloud(
  uid: string,
  booking: ServiceBooking
): Promise<void> {
  if (!db) return;
  if (!(await ensureFirestoreReachable())) return;
  const bookingId = booking.id.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
  const bookingPath = `users/${uid}/bookings/${bookingId}`;

  try {
    const userRef = doc(db, 'users', uid);
    const existingUser = await getDoc(userRef);
    if (!existingUser.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: (booking.customerName.trim() || 'kcross india store Customer').slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const cleanPhone = (booking.phoneNumber || '').trim().slice(0, 24);
    await setDoc(doc(db, 'users', uid, 'bookings', bookingId), {
      uid,
      bookingCode: bookingId,
      serviceId: booking.serviceId.trim().slice(0, 64),
      serviceName: booking.serviceName.trim().slice(0, 140),
      storeId: booking.storeId.trim().slice(0, 64),
      storeName: booking.storeName.trim().slice(0, 140),
      date: booking.date.trim().slice(0, 20),
      timeSlot: booking.timeSlot.trim().slice(0, 24),
      customerName: booking.customerName.trim().slice(0, 120),
      email: booking.email.trim().slice(0, 160),
      ...(cleanPhone.length >= 7 ? { phoneNumber: cleanPhone } : {}),
      notes: booking.notes.trim().slice(0, 400),
      status: 'Confirmed',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.CREATE, bookingPath);
  }
}

export async function deleteBookingFromCloud(
  uid: string,
  bookingId: string
): Promise<void> {
  if (!db) return;
  if (!(await ensureFirestoreReachable())) return;
  const cleanId = bookingId.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 32);
  if (!cleanId) return;
  const bookingPath = `users/${uid}/bookings/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'bookings', cleanId));
  } catch (error) {
    handleOptionalFirestoreError(error, OperationType.DELETE, bookingPath);
  }
}

export function subscribeCustomerData(
  user: User,
  callbacks: {
    onProfile: (profile: CustomerProfile) => void;
    onOrders: (orders: OrderRecord[]) => void;
    onBookings: (bookings: ServiceBooking[]) => void;
    onError?: (error: unknown, path: string) => void;
  }
): () => void {
  if (!db) return () => {};
  const uid = user.uid;
  let accountName =
    user.displayName ||
    user.email?.split('@')[0] ||
    user.phoneNumber ||
    'kcross india store Customer';
  let accountPhoto = user.photoURL || undefined;
  let privateData: Partial<CustomerProfile> = {
    email: user.email || '',
    phoneNumber: user.phoneNumber || '',
    defaultAddress: '',
    defaultCity: '',
    defaultPinCode: '',
    wishlistIds: [],
  };

  const emitProfile = () => {
    callbacks.onProfile({
      uid,
      displayName: accountName,
      email: privateData.email || user.email || '',
      phoneNumber: privateData.phoneNumber || user.phoneNumber || '',
      photoURL: accountPhoto,
      defaultAddress: privateData.defaultAddress || '',
      defaultCity: privateData.defaultCity || '',
      defaultPinCode: privateData.defaultPinCode || '',
      wishlistIds: privateData.wishlistIds || [],
    });
  };

  const reportSnapshotError = (
    path: string,
    error: unknown,
    operationType: OperationType = OperationType.GET
  ) => {
    if (isFirestoreConnectivityError(error)) return;
    const errInfo = buildFirestoreErrorInfo(error, operationType, path);
    console.error('Firestore Error: ', JSON.stringify(errInfo));
    callbacks.onError?.(error, path);
  };

  let cancelled = false;
  let unsubs: Array<() => void> = [];

  const attachListeners = () => {
    if (!db || cancelled) return;

    const userPath = `users/${uid}`;
    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          if (typeof d.displayName === 'string') accountName = d.displayName;
          if (typeof d.photoURL === 'string') accountPhoto = d.photoURL;
          emitProfile();
        }
      },
      (error) => reportSnapshotError(userPath, error)
    );

    const privatePath = `users/${uid}/private/profile`;
    const unsubPrivate = onSnapshot(
    doc(db, 'users', uid, 'private', 'profile'),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        privateData = {
          email: typeof d.email === 'string' ? d.email : user.email || '',
          phoneNumber: typeof d.phoneNumber === 'string' ? d.phoneNumber : user.phoneNumber || '',
          defaultAddress: typeof d.defaultAddress === 'string' ? d.defaultAddress : '',
          defaultCity: typeof d.defaultCity === 'string' ? d.defaultCity : '',
          defaultPinCode: typeof d.defaultPinCode === 'string' ? d.defaultPinCode : '',
          wishlistIds: Array.isArray(d.wishlistIds)
            ? d.wishlistIds.filter((id): id is string => typeof id === 'string')
            : [],
        };
        emitProfile();
      }
    },
    (error) => reportSnapshotError(privatePath, error)
  );

  const ordersPath = `users/${uid}/orders`;
  const ordersQuery = query(
    collection(db, 'users', uid, 'orders'),
    where('uid', '==', uid),
    limit(100)
  );
  const unsubOrders = onSnapshot(
    ordersQuery,
    (snap) => {
      const list: OrderRecord[] = snap.docs
        .map((docSnap): OrderRecord => {
          const d = docSnap.data();
          const summary = typeof d.itemsSummary === 'string' ? d.itemsSummary : 'Order Items';
          const count = typeof d.itemCount === 'number' ? d.itemCount : 1;
          const rawSnapshots = Array.isArray(d.itemSnapshots) ? d.itemSnapshots : [];
          const mappedSnapshots: CartItem[] = rawSnapshots
            .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
            .map((entry, idx) => ({
              key: `cloud::${docSnap.id}::${idx}`,
              productId: String(entry.productId || 'cloud-item'),
              brand: String(entry.brand || 'kcross india store'),
              name: String(entry.name || summary),
              variantLabel: String(entry.variantLabel || 'Standard'),
              price: Number(entry.price || 0),
              mrp: null,
              quantity: Math.max(1, Number(entry.quantity || 1)),
              visualForm: (typeof entry.visualForm === 'string' ? entry.visualForm : 'serum') as VisualForm,
              imageUrl: typeof entry.imageUrl === 'string' && entry.imageUrl ? entry.imageUrl : undefined,
              surfaceTone: typeof entry.surfaceTone === 'string' && entry.surfaceTone ? entry.surfaceTone : '#FFF3EB',
              accentTone: typeof entry.accentTone === 'string' && entry.accentTone ? entry.accentTone : '#C2410C',
            }));

          const resolvedItems = resolveOrderItemsWithCatalog(
            mappedSnapshots,
            PRODUCTS,
            summary,
            count
          );

          return {
            uid: String(d.uid || uid),
            orderNumber: String(d.orderNumber || docSnap.id),
            placedAt: String(d.placedAt || new Date().toISOString()),
            status: (d.status as OrderRecord['status']) || 'Confirmed',
            paymentMethod: (d.paymentMethod as OrderRecord['paymentMethod']) || 'UPI',
            ...(typeof d.paymentRef === 'string' && d.paymentRef ? { paymentRef: d.paymentRef } : {}),
            ...(typeof d.paymentLabel === 'string' && d.paymentLabel ? { paymentLabel: d.paymentLabel } : {}),
            ...(typeof d.razorpayOrderId === 'string' && d.razorpayOrderId
              ? { razorpayOrderId: d.razorpayOrderId }
              : {}),
            ...(typeof d.razorpayPaymentId === 'string' && d.razorpayPaymentId
              ? { razorpayPaymentId: d.razorpayPaymentId }
              : {}),
            customerName: String(d.customerName || ''),
            email: String(d.email || ''),
            address: String(d.address || ''),
            city: String(d.city || ''),
            pinCode: String(d.pinCode || ''),
            items: resolvedItems,
            subtotal: Number(d.subtotal || 0),
            couponCode: typeof d.couponCode === 'string' ? d.couponCode : null,
            couponDiscount: Number(d.couponDiscount || 0),
            shippingFee: Number(d.shippingFee || 0),
            total: Number(d.total || 0),
            estimatedDelivery: String(
              d.estimatedDelivery || 'Dispatching within 24 hours · 2–4 working days'
            ),
            source: 'cloud',
          };
        })
        .filter((o) => o.uid === uid)
        .sort((a, b) => b.placedAt.localeCompare(a.placedAt));
      callbacks.onOrders(list);
    },
    (error) => reportSnapshotError(ordersPath, error, OperationType.LIST)
  );

  const bookingsPath = `users/${uid}/bookings`;
  const bookingsQuery = query(
    collection(db, 'users', uid, 'bookings'),
    where('uid', '==', uid),
    limit(100)
  );
  const unsubBookings = onSnapshot(
    bookingsQuery,
    (snap) => {
      const list: ServiceBooking[] = snap.docs
        .map((docSnap): ServiceBooking => {
          const d = docSnap.data();
          const ts =
            d.createdAt && typeof (d.createdAt as { toDate?: () => Date }).toDate === 'function'
              ? (d.createdAt as { toDate: () => Date }).toDate().toISOString()
              : '';
          return {
            id: String(d.bookingCode || docSnap.id),
            uid: String(d.uid || uid),
            serviceId: String(d.serviceId || ''),
            serviceName: String(d.serviceName || ''),
            storeId: String(d.storeId || ''),
            storeName: String(d.storeName || ''),
            date: String(d.date || ''),
            timeSlot: String(d.timeSlot || ''),
            customerName: String(d.customerName || ''),
            email: String(d.email || ''),
            phoneNumber: typeof d.phoneNumber === 'string' ? d.phoneNumber : '',
            notes: String(d.notes || ''),
            status: d.status === 'Confirmed' ? 'Confirmed' : 'Pending',
            createdAt: ts,
          };
        })
        .filter((b) => b.uid === uid)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      callbacks.onBookings(list);
    },
    (error) => reportSnapshotError(bookingsPath, error, OperationType.LIST)
    );

    unsubs = [unsubUser, unsubPrivate, unsubOrders, unsubBookings];
  };

  void ensureFirestoreReachable().then((reachable) => {
    if (reachable && !cancelled) {
      attachListeners();
    }
  });

  return () => {
    cancelled = true;
    for (const unsub of unsubs) {
      unsub();
    }
    unsubs = [];
  };
}

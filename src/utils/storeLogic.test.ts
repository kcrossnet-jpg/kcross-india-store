import test from 'node:test';
import assert from 'node:assert/strict';
import { PRODUCTS, SEEDED_ORDERS } from '../data/catalog';
import { isFirestoreConnectivityError, mapEnvToRawFirebaseConfig, resolveFirebaseConfig } from './firebaseConfig';
import {
  buildPagePath,
  buildProductPath,
  buildRelatedProducts,
  calculateCartTotals,
  canPlaceOrder,
  estimateDeliveryForPincode,
  filterProducts,
  formatINR,
  formatOrderItemsSummary,
  getLocalIsoDate,
  lookupOrder,
  resolveProductFromPathname,
  resolveViewFromPathname,
  STATIC_PAGE_PATHS,
  validateBookingForm,
  validateCheckoutForm,
  validateContactForm,
  validateCustomerProfileForm,
} from './storeLogic';
import { CartItem } from '../types/store';

test('filterProducts filters by category, brand, query, and sorts', () => {
  const hairItems = filterProducts(PRODUCTS, { category: 'hair' });
  assert.ok(hairItems.length >= 3);
  assert.ok(hairItems.every((p) => p.category === 'hair'));

  const olaplex = filterProducts(PRODUCTS, { category: 'all', brand: 'OLAPLEX' });
  assert.equal(olaplex.length, 5);

  const search = filterProducts(PRODUCTS, { category: 'all', query: 'mela b3 anti-spot' });
  assert.equal(search.length, 1);
  assert.equal(search[0].brand, 'La Roche-Posay');

  const asc = filterProducts(PRODUCTS, { category: 'all', sortBy: 'price-asc' });
  assert.ok(asc[0].price <= asc[1].price);
});

test('calculateCartTotals computes subtotal, coupons, and free shipping threshold', () => {
  const sampleItems: CartItem[] = [
    {
      key: 'bf-347::01 Classic Crimson',
      productId: 'bf-347',
      brand: 'Colorbar',
      name: 'Kiss Proof Lipstick (3 g)',
      variantLabel: '01 Classic Crimson',
      price: 349,
      mrp: 499,
      quantity: 2,
      visualForm: 'concealer',
      surfaceTone: '#F6ECE9',
      accentTone: '#9C4B5C',
    },
  ];

  // Subtotal = 698 (< 999), so shipping = 99
  const base = calculateCartTotals(sampleItems);
  assert.equal(base.subtotal, 698);
  assert.equal(base.mrpSavings, 300);
  assert.equal(base.shippingFee, 99);
  assert.equal(base.total, 797);
  assert.equal(base.amountForFreeShipping, 301);

  // Coupon GLOW15 gives 15% off (105)
  const withGlow = calculateCartTotals(sampleItems, 'glow15');
  assert.equal(withGlow.couponCode, 'GLOW15');
  assert.equal(withGlow.couponDiscount, 105);
  assert.equal(withGlow.couponError, null);
  assert.equal(withGlow.total, 698 - 105 + 99);

  // Coupon BEAUTY500 requires 3499
  const belowMin = calculateCartTotals(sampleItems, 'BEAUTY500');
  assert.equal(belowMin.couponCode, null);
  assert.ok(belowMin.couponError?.includes('BEAUTY500'));
});

test('calculateCartTotals waives shipping on digital gift cards', () => {
  const giftItem: CartItem[] = [
    {
      key: 'gift::2500',
      productId: 'gift-card',
      brand: 'kcross india store',
      name: 'kcross india store Digital Gift Card',
      variantLabel: '₹2,500 E-Gift',
      price: 500,
      mrp: null,
      quantity: 1,
      visualForm: 'giftcard',
      surfaceTone: '#FFF3EB',
      accentTone: '#C2410C',
      isGiftCard: true,
    },
  ];
  const totals = calculateCartTotals(giftItem, 'GLOW15');
  assert.equal(totals.shippingFee, 0);
  assert.equal(totals.couponDiscount, 0);
  assert.ok(totals.couponError?.includes('Gift Cards'));
});

test('validateCheckoutForm and validateBookingForm catch empty/invalid/past inputs', () => {
  const badCheckout = validateCheckoutForm({
    customerName: 'A',
    email: 'invalid-email',
    address: '123',
    city: '',
    pinCode: '123',
    paymentMethod: 'UPI',
  });
  assert.ok(badCheckout.customerName);
  assert.ok(badCheckout.email);
  assert.ok(badCheckout.address);
  assert.ok(badCheckout.city);
  assert.ok(badCheckout.pinCode);

  const oversizedCheckout = validateCheckoutForm({
    customerName: 'Priya Nair',
    email: 'priya@example.in',
    address: 'A'.repeat(305),
    city: 'Mumbai',
    pinCode: '400020',
    paymentMethod: 'UPI',
  });
  assert.ok(oversizedCheckout.address);

  const goodCheckout = validateCheckoutForm({
    customerName: 'Priya Nair',
    email: 'priya@example.in',
    address: '14 Marine Drive, Churchgate',
    city: 'Mumbai',
    pinCode: '400020',
    paymentMethod: 'COD',
  });
  assert.deepEqual(goodCheckout, {});

  const badBooking = validateBookingForm({
    serviceId: '',
    storeId: '',
    date: '',
    timeSlot: '',
    customerName: '',
    email: 'bad',
    phoneNumber: '123',
    notes: 'N'.repeat(405),
  });
  assert.ok(
    badBooking.serviceId &&
      badBooking.email &&
      badBooking.phoneNumber &&
      badBooking.notes &&
      badBooking.date
  );

  const today = getLocalIsoDate(0);
  const yesterday = getLocalIsoDate(-1);
  const tomorrow = getLocalIsoDate(1);
  assert.match(today, /^\d{4}-\d{2}-\d{2}$/);
  const pastBooking = validateBookingForm(
    {
      serviceId: 'srv-1',
      storeId: 'store-bom',
      date: yesterday,
      timeSlot: '11:30 AM',
      customerName: 'Ananya Rao',
      email: 'ananya@example.in',
      phoneNumber: '9876543210',
    },
    today
  );
  assert.ok(pastBooking.date?.includes('today or an upcoming date'));

  const validBooking = validateBookingForm(
    {
      serviceId: 'srv-1',
      storeId: 'store-bom',
      date: tomorrow,
      timeSlot: '11:30 AM',
      customerName: 'Ananya Rao',
      email: 'ananya@example.in',
      phoneNumber: '9876543210',
    },
    today
  );
  assert.deepEqual(validBooking, {});

  const badContact = validateContactForm({
    name: '',
    email: 'nope',
    topic: 'Order',
    message: 'hi',
  });
  assert.ok(badContact.name && badContact.email && badContact.message);
});

test('lookupOrder finds seeded orders case-insensitively and formatINR formats cleanly', () => {
  const found = lookupOrder(SEEDED_ORDERS, 'lk-204518');
  assert.ok(found);
  assert.equal(found.status, 'In Transit');
  assert.equal(lookupOrder(SEEDED_ORDERS, 'UNKNOWN-999'), null);
  assert.equal(formatINR(4550), '₹4,550');
});

test('validateCustomerProfileForm and formatOrderItemsSummary enforce blueprint bounds and E.164 phones', () => {
  const badProfile = validateCustomerProfileForm({
    displayName: 'A',
    phoneNumber: '123',
    defaultAddress: 'abc',
    defaultCity: 'X',
    defaultPinCode: '012345',
  });
  assert.ok(badProfile.displayName);
  assert.ok(badProfile.phoneNumber);
  assert.ok(badProfile.defaultAddress);
  assert.ok(badProfile.defaultCity);
  assert.ok(badProfile.defaultPinCode);

  const goodProfile = validateCustomerProfileForm({
    displayName: 'Meera Krishnan',
    phoneNumber: '+14155552671',
    defaultAddress: '',
    defaultCity: '',
    defaultPinCode: '',
  });
  assert.deepEqual(goodProfile, {});

  const summary = formatOrderItemsSummary([
    {
      key: 'bf-2::250 ml',
      productId: 'bf-2',
      brand: 'OLAPLEX',
      name: 'No. 4 Bond Maintenance Shampoo',
      variantLabel: '250 ml',
      price: 2950,
      mrp: 3200,
      quantity: 2,
      visualForm: 'shampoo',
      surfaceTone: '#F6F3EE',
      accentTone: '#2E2925',
    },
  ]);
  assert.equal(summary.itemCount, 2);
  assert.ok(summary.itemsSummary.includes('OLAPLEX No. 4 Bond Maintenance Shampoo (250 ml) × 2'));
});

test('resolveFirebaseConfig rejects malformed or service-account env values and uses valid fallback', () => {
  const corruptedProcessEnv = {
    apiKey: '0',
    authDomain: '0',
    projectId: '0',
    storageBucket: '0',
    messagingSenderId: 'ca3f8afc957cf8e19eee2d5e2c9998c026054c35',
    appId: '118196566563466857443',
    firestoreDatabaseId: 'kcross-india-store',
    measurementId: 'https://accounts.google.com/o/oauth2/auth',
  };
  const validLocal = {
    apiKey: 'AIzaSyD84YOr1Gnl7aB2fG1fLbtCqCxuX3jkgVo',
    authDomain: 'kcross-india-store.firebaseapp.com',
    projectId: 'kcross-india-store',
    storageBucket: 'kcross-india-store.firebasestorage.app',
    messagingSenderId: '521377562957',
    appId: '1:521377562957:web:5d6fabc3090d8697917704',
    firestoreDatabaseId: 'ai-studio-testdb-00000000-0000-0000-0000-000000000000',
    measurementId: '',
  };

  const resolved = resolveFirebaseConfig(corruptedProcessEnv, validLocal);
  assert.equal(resolved.apiKey, validLocal.apiKey);
  assert.equal(resolved.projectId, 'kcross-india-store');
  assert.equal(resolved.appId, validLocal.appId);
  assert.equal(resolved.messagingSenderId, '521377562957');
  assert.equal(resolved.firestoreDatabaseId, validLocal.firestoreDatabaseId);
  assert.equal(resolved.measurementId, '');

  const validHostedOnly = resolveFirebaseConfig(validLocal, {});
  assert.equal(validHostedOnly.apiKey, validLocal.apiKey);
  assert.equal(validHostedOnly.firestoreDatabaseId, validLocal.firestoreDatabaseId);

  const kcrossConfig = resolveFirebaseConfig(
    {},
    {
      apiKey: 'AIzaSyBYozlmHRX1BM3WGh8tIyc50XGj0cJ_pyU',
      authDomain: 'kcross-6b395.firebaseapp.com',
      projectId: 'kcross-6b395',
      storageBucket: 'kcross-6b395.firebasestorage.app',
      messagingSenderId: '91177090203',
      appId: '1:91177090203:web:b892b837dcb9b9953c1a3e',
      measurementId: 'G-6MBL1ZWHLP',
      firestoreDatabaseId: '',
    }
  );
  assert.equal(kcrossConfig.projectId, 'kcross-6b395');
  assert.equal(kcrossConfig.authDomain, 'kcross-6b395.firebaseapp.com');
  assert.equal(kcrossConfig.storageBucket, 'kcross-6b395.firebasestorage.app');
  assert.equal(kcrossConfig.messagingSenderId, '91177090203');
  assert.equal(kcrossConfig.appId, '1:91177090203:web:b892b837dcb9b9953c1a3e');
  assert.equal(kcrossConfig.measurementId, 'G-6MBL1ZWHLP');
  assert.equal(kcrossConfig.firestoreDatabaseId, '');

  const aliasEnv = mapEnvToRawFirebaseConfig({
    VITE_API_KEY: 'AIzaSyBYozlmHRX1BM3WGh8tIyc50XGj0cJ_pyU',
    VITE_AUTHDOMAIN: 'myproject.firebaseapp.com',
    VITE_PROJECT_ID: 'kcross-6b395',
    VITE_STORAGE_BUCKET: 'kcross-6b395.firebasestorage.app',
    VITE_APP_ID: '1:91177090203:web:b892b837dcb9b9953c1a3e',
    VITE_MEASUREMENT_ID: 'G-6MBL1ZWHLP',
  });
  const aliasResolved = resolveFirebaseConfig(aliasEnv, {});
  assert.equal(aliasResolved.apiKey, 'AIzaSyBYozlmHRX1BM3WGh8tIyc50XGj0cJ_pyU');
  assert.equal(aliasResolved.projectId, 'kcross-6b395');
  assert.equal(aliasResolved.authDomain, 'kcross-6b395.firebaseapp.com');
  assert.equal(aliasResolved.storageBucket, 'kcross-6b395.firebasestorage.app');
  assert.equal(aliasResolved.appId, '1:91177090203:web:b892b837dcb9b9953c1a3e');
  assert.equal(aliasResolved.measurementId, 'G-6MBL1ZWHLP');

  const provisionedFallback = {
    apiKey: 'AIzaSyBYozlmHRX1BM3WGh8tIyc50XGj0cJ_pyU',
    authDomain: 'kcross-6b395.firebaseapp.com',
    projectId: 'kcross-6b395',
    storageBucket: 'kcross-6b395.firebasestorage.app',
    messagingSenderId: '91177090203',
    appId: '1:91177090203:web:b892b837dcb9b9953c1a3e',
    measurementId: 'G-6MBL1ZWHLP',
    firestoreDatabaseId: 'ai-studio-testdb-00000000-0000-0000-0000-000000000000',
  };
  const provisioned = resolveFirebaseConfig({}, provisionedFallback);
  assert.equal(
    provisioned.firestoreDatabaseId,
    'ai-studio-testdb-00000000-0000-0000-0000-000000000000'
  );

  const provisionedWithCorruptedEnv = resolveFirebaseConfig(corruptedProcessEnv, provisionedFallback);
  assert.equal(provisionedWithCorruptedEnv.projectId, 'kcross-6b395');
  assert.equal(
    provisionedWithCorruptedEnv.firestoreDatabaseId,
    'ai-studio-testdb-00000000-0000-0000-0000-000000000000'
  );

  const orphanedDbWithDefaultFallback = resolveFirebaseConfig(
    {
      apiKey: 'AIzaSyBYozlmHRX1BM3WGh8tIyc50XGj0cJ_pyU',
      firestoreDatabaseId: 'kcross-india-store',
    },
    {
      projectId: 'kcross-6b395',
      firestoreDatabaseId: '',
    }
  );
  assert.equal(orphanedDbWithDefaultFallback.projectId, 'kcross-6b395');
  assert.equal(orphanedDbWithDefaultFallback.firestoreDatabaseId, '');
});

test('phone normalization, email auth validation, and auth error mapping work accurately', async () => {
  const {
    normalizeIndianPhoneNumber,
    normalizePhoneNumberWithCountry,
    validatePhoneNumberInput,
    validateOtpCodeInput,
    validateEmailAuthForm,
    mapFirebaseAuthError,
  } = await import('./storeLogic');

  assert.equal(normalizeIndianPhoneNumber('98765 43210'), '+919876543210');
  assert.equal(normalizeIndianPhoneNumber('09876543210'), '+919876543210');
  assert.equal(normalizeIndianPhoneNumber('919876543210'), '+919876543210');
  assert.equal(normalizeIndianPhoneNumber('+44 7911 123456'), '+447911123456');
  assert.equal(normalizePhoneNumberWithCountry('415 555 2671', '+1'), '+14155552671');
  assert.equal(normalizePhoneNumberWithCountry('501234567', '+971'), '+971501234567');
  assert.equal(normalizeIndianPhoneNumber('12345'), '');

  assert.equal(validatePhoneNumberInput('9876543210'), null);
  assert.equal(validatePhoneNumberInput('4155552671', '+1'), null);
  assert.ok(validatePhoneNumberInput(''));
  assert.ok(validatePhoneNumberInput('12345'));

  assert.equal(validateOtpCodeInput('123456'), null);
  assert.equal(validateOtpCodeInput('123 456'), null);
  assert.ok(validateOtpCodeInput('12345'));
  assert.ok(validateOtpCodeInput(''));

  const badReg = validateEmailAuthForm('register', {
    fullName: 'A',
    email: 'bad',
    password: '123',
  });
  assert.ok(badReg.fullName && badReg.email && badReg.password);

  const goodSignIn = validateEmailAuthForm('signin', {
    email: 'ananya@example.in',
    password: 'password123',
  });
  assert.deepEqual(goodSignIn, {});

  assert.ok(mapFirebaseAuthError('auth/operation-not-allowed').includes('Phone'));
  assert.ok(mapFirebaseAuthError('auth/operation-not-allowed').includes('Google'));
  assert.ok(mapFirebaseAuthError('auth/billing-not-enabled').includes('Blaze plan'));
  assert.ok(mapFirebaseAuthError('auth/invalid-app-credential', 'kcrossindia.store').includes('kcrossindia.store'));
  assert.ok(mapFirebaseAuthError('auth/invalid-verification-code').includes('OTP'));
  assert.ok(mapFirebaseAuthError('auth/account-exists-with-different-credential').includes('Google'));
  assert.ok(mapFirebaseAuthError('auth/app-not-authorized', 'kcrossindia.store').includes('kcrossindia.store'));
  assert.ok(mapFirebaseAuthError('auth/web-storage-unsupported').includes('storage'));
  assert.ok(mapFirebaseAuthError('auth/popup-blocked').includes('popups'));
  assert.ok(mapFirebaseAuthError('auth/custom-edge-case').includes('auth/custom-edge-case'));
});

test('every brand on Brands page and every product brand has a registered logo specification', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { BRANDS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY, getBrandLogoMeta } = await import('./brandLogos');

  assert.equal(BRANDS.length, 124);
  for (const brand of BRANDS) {
    assert.ok(
      BRAND_LOGO_REGISTRY[brand.id],
      `Missing brand logo entry for ${brand.id} (${brand.name})`
    );
    const meta = getBrandLogoMeta(brand.id);
    assert.ok(meta.primaryColor.startsWith('#'));
    assert.ok(meta.accentColor.startsWith('#'));
    assert.ok(
      meta.logoUrl.startsWith('/assets/brand-logos/'),
      `Missing local logoUrl for ${brand.id}`
    );
    const diskPath = path.join(process.cwd(), 'public', meta.logoUrl);
    assert.ok(
      fs.existsSync(diskPath) && fs.statSync(diskPath).size > 0,
      `Missing or empty logo asset on disk at ${diskPath}`
    );
    assert.ok(
      meta.showcaseImageUrl.startsWith('https://'),
      `Missing HTTPS showcaseImageUrl for ${brand.id}`
    );
  }

  assert.equal(getBrandLogoMeta('serge-lutens').logoOnDark, true);
  assert.equal(getBrandLogoMeta('ikonic-me').logoOnDark, true);

  const brandNames = new Set(BRANDS.map((b) => b.name.toLowerCase()));
  for (const product of PRODUCTS) {
    assert.ok(
      brandNames.has(product.brand.toLowerCase()),
      `Product ${product.id} (${product.name}) references unregistered brand "${product.brand}"`
    );
  }
});

test('all 15 + 50 imported fragrance products from CSV exist in Fragrance department with valid fields', async () => {
  const batch1Handles = [
    'prada-candy-edp-for-women-80ml',
    'prada-candy-florale-edt-for-women-80ml',
    'john-varvatos-nick-jonas-blue-bottle-edt-for-men-125ml',
    'john-varvatos-nick-jonas-red-bottle-edt-for-men-125ml',
    'artisan-blu-edt',
    'john-varvatos-artisan-acqua-edt-for-men-125ml',
    'coach-dreams-edp-for-women-90ml',
    'coach-floral-edp-for-women-90ml',
    'coach-blue-edt-for-men-100ml',
    'coach-platinum-edp-for-men-100ml',
    'franck-olivier-oud-touch-edp-for-men-100ml',
    'jimmy-choo-man-edt-100ml',
    'jimmy-choo-man-ice-edt-100ml',
    'jimmy-choo-urban-hero-edp-for-men-100ml',
    'guy-laroche-drakkar-noir-edt-for-men-100ml',
  ];

  const batch2Handles = [
    'burberry-for-men-eau-de-toilette-100ml',
    'burberry-london--eau-de-toilette-100ml',
    'mr-burberry-eau-de-toilette-150ml',
    'burberry-touch-for-men-eau-de-toilette-100ml',
    'burberry-brit-for-him-eau-de-toilette-100ml',
    'mr-burberry-eau-de-parfum-100ml',
    'mr-burberry-indigo-eau-de-toilette-100ml',
    'burberry-the-beat-for-men-eau-de-toilette-100ml',
    'burberry-her-deodorant-spray-100ml',
    'bvlgari-eau-parfumee-au-the-noir-eau-de-cologne-intense-150ml',
    'bvlgari-omnia-golden-citrine-edt-for-women-65ml',
    'bvlgari-omnia-amethyste-edt-for-women-65ml',
    'bvlgari-omnia-coral-edt-for-women-65ml',
    'bvlgari-goldea-the-roman-night-sensual-edp-for-women-75ml',
    'bvlgari-aqva-pour-homme-marine-edt-for-men-100ml',
    'bvlgari-pour-homme-soir-edt-for-men-100ml',
    'bvlgari-man-edt-for-men-100ml',
    'bvlgari-man-extreme-edt-for-men-100ml',
    'bvlgari-man-wood-essence-edp-for-men-100ml',
    'bvlgari-man-glacial-essence-edp-for-men-100ml',
    'bvlgari-splendida-iris-dor-edp-for-women-100ml',
    'bvlgari-aqva-pour-homme-edt-for-men-100ml',
    'bvlgari-aqva-pour-homme-edt-for-men-150ml',
    'bvlgari-blv-pour-homme-edt-for-men-100ml',
    'bvlgari-aqva-pour-homme-atlantiqve-edt-for-men-100ml',
    'armaf-club-de-nuit-milestone-eau-de-parfum-for-women-105ml',
    'the-pride-of-armaf-pour-homme-edp-for-men-100ml',
    'the-pride-of-armaf-pour-femme-edp-for-women-100ml',
    'armaf-shades-blue-eau-de-toilette-100ml',
    'armaf-voyage-eau-de-parfum-for-men-100ml',
    'armaf-voyage-bleu-eau-de-parfum-for-men-100ml',
    'armaf-hunter-eau-de-parfum-for-men-100ml',
    'armaf-vanity-femme-essence-eau-de-parfum-for-women-100ml',
    'armaf-club-de-nuit-intense-eau-de-toilette-for-men-105ml',
    'armaf-club-de-nuit-intense-eau-de-parfum-for-women-105ml',
    'armaf-niche-bucephalus-x-eau-de-parfum-for-men-100ml',
    'armaf-niche-bucephalus-ix-eau-de-parfum-for-men-100ml',
  ];

  const allowedSubCategories = new Set([
    'Eau de Parfum',
    'Eau de Toilette',
    'Eau de Cologne',
    'Deodorant',
    'Gift Sets',
  ]);
  const fragranceProducts = filterProducts(PRODUCTS, { category: 'fragrance' });
  assert.equal(PRODUCTS.length, 2767);
  assert.equal(fragranceProducts.length, 1170);

  for (const handle of [...batch1Handles, ...batch2Handles]) {
    const product = PRODUCTS.find((p) => p.slug === handle);
    assert.ok(product, `Missing imported CSV fragrance product: ${handle}`);
    assert.equal(product.category, 'fragrance');
    assert.ok(
      allowedSubCategories.has(product.subCategory),
      `Unexpected subCategory "${product.subCategory}" on ${handle}`
    );
    assert.ok(product.price > 0, `Invalid price on ${handle}`);
    if (product.imageUrl) {
      assert.ok(product.imageUrl.startsWith('https://'), `Invalid imageUrl on ${handle}`);
      assert.ok(!product.imageUrl.includes('pacorabanne.com') && !product.imageUrl.includes('ishthari.com'), `Dead CDN imageUrl on ${handle}`);
    }
  }
});

test('all 171 multi-department products from 4products_export map cleanly without duplicates or broken copy', async () => {
  const { CATEGORIES } = await import('../data/catalog');
  const expectedSamples = [
    { slug: 'c0004-01-236ml', category: 'skin', brand: 'CeraVe' },
    { slug: 't0003-12-03-30ml', category: 'skin', brand: 'The Ordinary' },
    { slug: 'c0009-01-01', category: 'skin', brand: 'Carmex' },
    { slug: 'a0007_0001_0001', category: 'skin', brand: 'Avene' },
    { slug: 'b0003-02-02-01-250', category: 'skin', brand: 'Bioderma' },
    { slug: 'bigen-mens-beard_color-b101', category: 'hair', brand: 'Bigen' },
    { slug: 'wella_pro-multi_blonde', category: 'hair', brand: 'Wella Professionals' },
    { slug: 'bioderma_node_ds_sha', category: 'hair', brand: 'Bioderma' },
    { slug: 'a0004-01-01-200ml', category: 'skin', brand: 'Aveeno' },
    { slug: 'b0006-02-01', category: 'bath-body', brand: 'Brut' },
    { slug: 'a0006-04-01-236ml', category: 'mom-baby', brand: 'Aveeno Baby' },
    { slug: 'd0004-01-200ml', category: 'mom-baby', brand: 'Dove Baby' },
    { slug: 'c0005-02-05-edp-80ml', category: 'fragrance', brand: 'Carolina Herrera' },
    { slug: 'wanted-by-night-edp', category: 'fragrance', brand: 'Azzaro' },
    { slug: 'ck-one', category: 'fragrance', brand: 'Calvin Klein' },
    { slug: 'h0002-02-01-edp-100ml', category: 'fragrance', brand: 'Hugo Boss' },
    { slug: 'b0006-01-01', category: 'fragrance', brand: 'Brut' },
    { slug: 'bleu-de-chanel-eau-de-toilette-100ml', category: 'fragrance', brand: 'Chanel' },
    { slug: 'burberry-brit-sheer-for-her-eau-de-toilette-100-ml', category: 'fragrance', brand: 'Burberry' },
    { slug: 'bvlgari-man-in-black-eau-de-parfum-for-men-100-ml', category: 'fragrance', brand: 'BVLGARI' },
  ];

  const seenSlugs = new Set<string>();
  const catSubMap = new Map(CATEGORIES.map((c) => [c.id, new Set(c.subCategories)]));
  for (const p of PRODUCTS) {
    assert.ok(!seenSlugs.has(p.slug), `Duplicate slug detected: ${p.slug}`);
    seenSlugs.add(p.slug);
    assert.ok(catSubMap.get(p.category)?.has(p.subCategory), `Invalid subCategory "${p.subCategory}" for ${p.category} on ${p.slug}`);
    assert.ok(!/<[^>]+>|kcross india storely|Shaing/i.test(p.description), `Unclean description on ${p.slug}`);
    assert.ok(p.price > 0 && p.variants.length > 0, `Invalid pricing/variants on ${p.slug}`);
  }

  for (const sample of expectedSamples) {
    const found = PRODUCTS.find((p) => p.slug === sample.slug);
    assert.ok(found, `Missing sample import ${sample.slug}`);
    assert.equal(found.category, sample.category);
    assert.equal(found.brand, sample.brand);
  }
});

test('all 79 new multi-department entries from 6products_export map cleanly with registered brands and valid categories', async () => {
  const newSamples = [
    { slug: 'c0007-01-20vol', category: 'hair', brand: 'Cleo Pro.' },
    { slug: 'c0010-01-200ml', category: 'mom-baby', brand: 'Chicco' },
    { slug: 'colorbar-24hrs-weightless-liquid-foundation-25ml', category: 'makeup', brand: 'Colorbar' },
    { slug: 'chanel-coco-eau-de-parfum-100ml', category: 'fragrance', brand: 'Chanel' },
    { slug: 'chopard-oud-malaki-eau-de-parfum-for-men', category: 'fragrance', brand: 'Chopard' },
    { slug: 'c0008-04-01', category: 'skin', brand: 'Cetaphil' },
    { slug: 'cetaphil-bright-healthy-radiance-brightness-refresh-toner-150ml', category: 'skin', brand: 'Cetaphil' },
    { slug: 'c0004-06-340g', category: 'skin', brand: 'CeraVe' },
    { slug: 'c0006-01-01', category: 'mom-baby', brand: 'Cetaphil Baby' },
  ];

  for (const sample of newSamples) {
    const found = PRODUCTS.find((p) => p.slug === sample.slug);
    assert.ok(found, `Missing 6products_export item ${sample.slug}`);
    assert.equal(found.category, sample.category);
    assert.equal(found.brand, sample.brand);
  }

  const colorbar = PRODUCTS.find((p) => p.slug === 'colorbar-24hrs-weightless-liquid-foundation-25ml');
  assert.ok(colorbar);
  assert.equal(colorbar.variants.length, 30);
  assert.ok(colorbar.variants.every((v) => Boolean(v.swatchHex)));

  const ceraveTub = PRODUCTS.find((p) => p.id === 'bf-9');
  assert.ok(ceraveTub?.imageUrl?.startsWith('https://'));
});

test('all 14 new Colorbar lines and merged 30-shade foundation from 9products_export import cleanly', () => {
  const colorbarProducts = filterProducts(PRODUCTS, { category: 'makeup', brand: 'Colorbar' });
  assert.equal(colorbarProducts.length, 113);

  const expectedLines = [
    { slug: 'colorbar-flawless-finish-primer-30ml', subCategory: 'Face', variants: 1, hasLiveImg: true },
    { slug: 'colorbar-amino-skin-radiant-foundation-15g', subCategory: 'Face', variants: 8 },
    { slug: 'colorbar-aquafeel-foundation-30ml', subCategory: 'Face', variants: 6 },
    { slug: 'colorbar-full-cover-makeup-stick', subCategory: 'Face', variants: 3 },
    { slug: 'colorbar-flawless-air-brush-finish-loose-powder-9g', subCategory: 'Face', variants: 3 },
    { slug: 'colorbar-cheekillusion-blush-4g', subCategory: 'Face', variants: 8 },
    { slug: 'colorbar-kiss-proof-lipstick-3g', subCategory: 'Lips', variants: 10 },
    { slug: 'colorbar-born-to-glow-lipcolor-2-5g', subCategory: 'Lips', variants: 8 },
    { slug: 'colorbar-drama-blast-lipstick-3-5g', subCategory: 'Lips', variants: 6 },
    { slug: 'colorbar-diva-lipstick-4-2g', subCategory: 'Lips', variants: 3 },
    { slug: 'colorbar-all-matte-eyeliner-2-5ml', subCategory: 'Eyes', variants: 4 },
    { slug: 'colorbar-lux-nail-polish', subCategory: 'Nails', variants: 316 },
    { slug: 'colorbar-glossy-glitter-nail-polish', subCategory: 'Nails', variants: 59 },
    { slug: 'colorbar-arteffects-a-million-bucks-1277', subCategory: 'Nails', variants: 1 },
  ];

  for (const item of expectedLines) {
    const found = PRODUCTS.find((p) => p.slug === item.slug);
    assert.ok(found, `Missing Colorbar product ${item.slug}`);
    assert.equal(found.category, 'makeup');
    assert.equal(found.subCategory, item.subCategory);
    assert.equal(found.variants.length, item.variants);
    assert.ok(!/Beautiful|<style|swatch123/i.test(found.description), `Unclean copy on ${item.slug}`);
    if (item.hasLiveImg) {
      assert.ok(found.imageUrl?.startsWith('https://'));
      assert.equal(found.galleryImages?.length, 6);
    }
  }

  for (const p of PRODUCTS) {
    const seenLabels = new Set<string>();
    for (const v of p.variants) {
      assert.ok(!seenLabels.has(v.label), `Duplicate variant label "${v.label}" in ${p.id}`);
      seenLabels.add(v.label);
      if (v.swatchHex) {
        assert.match(v.swatchHex, /^#[0-9A-Fa-f]{6}$/, `Invalid swatchHex on ${p.id}:${v.label}`);
      }
    }
  }

  const luxPolish = PRODUCTS.find((p) => p.id === 'bf-352');
  assert.ok(luxPolish);
  for (const expectedShade of [
    'After Dark 234',
    'Grey Slate 1002',
    'Innocence 237',
    'Innocence 1147',
    'Blueberry 919',
    'Blueberry 1406',
    "Anne's Song 1153",
    'Boyfriend 1412',
  ]) {
    assert.ok(
      luxPolish.variants.some((v) => v.label === expectedShade),
      `Missing merged Colorbar Lux Nail Polish shade: ${expectedShade}`
    );
  }
});

test('all 8 retained Hair products across Loreal Professionnel, Loreal Paris, and John Frieda import cleanly', () => {
  const hairBatch = [
    { slug: 'lor_pro-inoa-dev-20vol-1000ml', brand: "L'Oréal Professionnel", subCategory: 'Colour & Beard', hasImg: false },
    { slug: 'lor_pro-inoa-dev-30vol-1000ml', brand: "L'Oréal Professionnel", subCategory: 'Colour & Beard', hasImg: false },
    { slug: 'loreal_paris-casting_creme_gloss-hair_color', brand: "L'Oréal Paris", subCategory: 'Colour & Beard', hasImg: false, variants: 11 },
    { slug: 'j0001-01-01-01', brand: 'John Frieda', subCategory: 'Styling', hasImg: true },
    { slug: 'j0001-01-01-02', brand: 'John Frieda', subCategory: 'Styling', hasImg: true },
    { slug: 'j0001-01-01-03', brand: 'John Frieda', subCategory: 'Masks & Treatments', hasImg: true },
    { slug: 'j0001-01-01-04', brand: 'John Frieda', subCategory: 'Styling', hasImg: true },
    { slug: 'j0001-01-02-01', brand: 'John Frieda', subCategory: 'Masks & Treatments', hasImg: true },
  ];

  for (const spec of hairBatch) {
    const found = PRODUCTS.find((p) => p.slug === spec.slug);
    assert.ok(found, `Missing hair import: ${spec.slug}`);
    assert.equal(found.category, 'hair');
    assert.equal(found.subCategory, spec.subCategory);
    assert.equal(found.brand, spec.brand);
    assert.ok(!/Beautiful|<font|<a\s/i.test(found.description), `Unclean HTML/store text on ${spec.slug}`);
    if (spec.hasImg) {
      assert.ok(found.imageUrl?.startsWith('https://'), `Missing live image on ${spec.slug}`);
    } else {
      assert.equal(found.imageUrl, undefined, `Should not include 404 imageUrl on ${spec.slug}`);
    }
    if (spec.variants) {
      assert.equal(found.variants.length, spec.variants);
    }
  }

  for (const singleDeptBrand of ["L'Oréal Professionnel", "L'Oréal Paris", 'John Frieda']) {
    const matches = filterProducts(PRODUCTS, { category: 'all', brand: singleDeptBrand });
    assert.ok(matches.length >= 1);
    assert.ok(matches.every((p) => p.category === 'hair'), `${singleDeptBrand} should map exclusively to Hair`);
  }
});

test('all 40 new products across Olaplex, Neutrogena, and Matrix Professional import cleanly with live images', () => {
  const olaplexHair = filterProducts(PRODUCTS, { category: 'hair', brand: 'OLAPLEX' });
  assert.equal(olaplexHair.length, 5);
  assert.ok(olaplexHair.every((p) => Boolean(p.imageUrl?.startsWith('https://'))));

  const neutrogenaAll = filterProducts(PRODUCTS, { category: 'all', brand: 'Neutrogena' });
  assert.equal(neutrogenaAll.length, 27);
  assert.equal(filterProducts(PRODUCTS, { category: 'skin', brand: 'Neutrogena' }).length, 25);
  assert.equal(filterProducts(PRODUCTS, { category: 'bath-body', brand: 'Neutrogena' }).length, 2);
  assert.ok(neutrogenaAll.every((p) => Boolean(p.imageUrl?.startsWith('https://'))));

  const matrixAll = filterProducts(PRODUCTS, { category: 'all', brand: 'Matrix Professional' });
  assert.equal(matrixAll.length, 28);
  assert.ok(matrixAll.every((p) => p.category === 'hair'));
  assert.equal(matrixAll.filter((p) => p.subCategory === 'Colour & Beard').length, 9);
  assert.ok(matrixAll.every((p) => Boolean(p.imageUrl?.startsWith('https://'))));
  const soColorTubes = matrixAll.filter((p) => p.slug.startsWith('matrix-socolor-'));
  assert.equal(soColorTubes.length, 6);
  assert.ok(soColorTubes.every((p) => Boolean(p.variants[0]?.swatchHex)));
});

test('social media links expose exact Facebook, Instagram, WhatsApp, and Pinterest links', async () => {
  const {
    buildWhatsAppUrl,
    FACEBOOK_URL,
    getSocialLinks,
    INSTAGRAM_URL,
    PINTEREST_URL,
    STORE_MAILTO_URL,
  } = await import('./socialLinks');

  const links = getSocialLinks();
  assert.equal(links.length, 4);
  assert.equal(links[0].id, 'facebook');
  assert.equal(links[0].href, FACEBOOK_URL);
  assert.equal(
    links[0].href,
    'https://www.facebook.com/share/1LpRc86hPZ/?mibextid=wwXIfr'
  );
  assert.equal(links[1].id, 'instagram');
  assert.equal(links[1].href, INSTAGRAM_URL);
  assert.equal(
    links[1].href,
    'https://www.instagram.com/kcrossindai.store?avpt=MTNuZm5rbXJxcnFrMw%3D%3D&utm_source=qr'
  );
  assert.equal(links[2].id, 'whatsapp');
  assert.ok(links[2].href.startsWith('https://wa.me/'));
  assert.equal(links[3].id, 'pinterest');
  assert.equal(links[3].href, PINTEREST_URL);
  assert.equal(
    links[3].href,
    'https://in.pinterest.com/kcross_india_store/_profile/'
  );
  assert.equal(STORE_MAILTO_URL, 'mailto:kcross.net@gmail.com');

  assert.ok(buildWhatsAppUrl('91 98201 12345').startsWith('https://wa.me/919820112345'));
  assert.equal(
    buildWhatsAppUrl('https://wa.me/message/TESTCODE123'),
    'https://wa.me/message/TESTCODE123'
  );
});

test('all 7 departments have mapped image assets on disk', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { CATEGORIES } = await import('../data/catalog');
  const source = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/departmentImages.ts'), 'utf-8');
  const importRegex = /from\s+['"]\.\.\/assets\/images\/([^'"]+\.jpg)['"]/g;
  const importedFiles: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = importRegex.exec(source)) !== null) {
    importedFiles.push(match[1]);
  }

  assert.equal(CATEGORIES.length, 7);
  assert.equal(importedFiles.length, 7);
  for (const cat of CATEGORIES) {
    assert.ok(
      source.includes(cat.id.includes('-') ? `'${cat.id}':` : `${cat.id}:`),
      `Missing department image mapping for ${cat.id}`
    );
  }
  for (const file of importedFiles) {
    assert.ok(
      fs.existsSync(path.resolve(process.cwd(), 'src/assets/images', file)),
      `Missing department image file ${file}`
    );
  }
});

test('formatOrderDate and resolveOrderItemsWithCatalog resolve cloud summaries and product thumbnails', async () => {
  const { formatOrderDate, resolveOrderItemsWithCatalog } = await import('./storeLogic');

  assert.match(formatOrderDate('2026-11-11T14:20:00Z'), /11 Nov 2026/);
  assert.equal(formatOrderDate(''), 'Date unavailable');

  // Enriches existing items that lack imageUrl from PRODUCTS
  const enrichedSeeded = resolveOrderItemsWithCatalog(SEEDED_ORDERS[0].items, PRODUCTS);
  assert.equal(enrichedSeeded.length, 2);
  assert.ok(enrichedSeeded[0].imageUrl?.startsWith('http') || enrichedSeeded[0].imageUrl?.startsWith('/'));

  // Reconstructs line items + thumbnails from legacy cloud itemsSummary string
  const reconstructed = resolveOrderItemsWithCatalog(
    [],
    PRODUCTS,
    'OLAPLEX No. 4 Bond Maintenance Shampoo (250 ml Standard) × 2; Davidoff Cool Water Eau de Toilette (200 ml) × 1',
    3
  );
  assert.equal(reconstructed.length, 2);
  assert.equal(reconstructed[0].brand, 'OLAPLEX');
  assert.equal(reconstructed[0].quantity, 2);
  assert.ok(reconstructed[0].imageUrl);
  assert.equal(reconstructed[1].brand, 'Davidoff');
  assert.equal(reconstructed[1].visualForm, 'perfume');
});

test('all 65 new products + Aveeno enrichments across OGX, Aveeno, 4711, Revlon, Marc Anthony, and Mothercare import cleanly', () => {
  const ogxItems = filterProducts(PRODUCTS, { category: 'all', brand: 'OGX' });
  assert.equal(ogxItems.length, 15);
  assert.ok(ogxItems.every((p) => p.category === 'hair' && p.subCategory === 'Shampoo & Bond Care'));
  assert.ok(ogxItems.every((p) => Boolean(p.imageUrl?.startsWith('https://'))));

  const aveenoBatchHandles = [
    'a0004-01-01-200ml',
    'a0004-02-01-354ml',
    'a0004-02-02-71ml',
    'a0004-02-02-354ml',
    'a0004-03-01-354ml',
    'a0004-03-02-71ml',
    'a0004-03-02-354ml',
    'a0004-04-01-354ml',
    'a0004-04-02-354ml',
  ];
  for (const slug of aveenoBatchHandles) {
    const item = PRODUCTS.find((p) => p.slug === slug);
    assert.ok(item, `Missing Aveeno CSV item ${slug}`);
    assert.equal(item.brand, 'Aveeno');
    assert.equal(item.category, 'skin');
    assert.ok(item.imageUrl?.startsWith('https://'), `Missing live imageUrl on ${slug}`);
  }

  const items4711 = filterProducts(PRODUCTS, { category: 'all', brand: '4711' });
  assert.equal(items4711.length, 9);
  assert.equal(filterProducts(PRODUCTS, { category: 'fragrance', brand: '4711' }).length, 8);
  assert.equal(filterProducts(PRODUCTS, { category: 'bath-body', brand: '4711' }).length, 1);
  assert.ok(items4711.every((p) => Boolean(p.imageUrl?.startsWith('https://'))));
  assert.ok(items4711.every((p) => !/Beautiful/i.test(p.description)));

  const revlonItems = filterProducts(PRODUCTS, { category: 'hair', brand: 'Revlon' });
  assert.equal(revlonItems.length, 16);
  assert.ok(revlonItems.every((p) => p.subCategory === 'Colour & Beard'));
  assert.ok(revlonItems.every((p) => Boolean(p.variants[0]?.swatchHex)));
  assert.ok(revlonItems.every((p) => Boolean(p.imageUrl?.startsWith('https://'))));

  const marcItems = filterProducts(PRODUCTS, { category: 'hair', brand: 'Marc Anthony' });
  assert.equal(marcItems.length, 17);
  assert.ok(PRODUCTS.find((p) => p.slug === 'm0008-01-01')?.imageUrl?.includes('images-static.nykaa.com'));
  assert.ok(PRODUCTS.find((p) => p.slug === 'm0008-01-02')?.imageUrl?.includes('images-static.nykaa.com'));
  assert.equal(PRODUCTS.find((p) => p.slug === 'm0008-02-01')?.imageUrl, undefined);
  assert.equal(PRODUCTS.find((p) => p.slug === 'm0008-02-02')?.imageUrl, undefined);
  assert.equal(
    PRODUCTS.find((p) => p.slug === 'm0008-01-04')?.name,
    'Strictly Curls Curl Envy Cream (177 ml)'
  );

  const mcItems = filterProducts(PRODUCTS, { category: 'mom-baby', brand: 'Mothercare' });
  assert.equal(mcItems.length, 9);
  assert.ok(!mcItems.some((p) => p.imageUrl?.includes('netmeds.com')));
});

test('all 96 products across Matrix Biolage/Opti.Care, Schwarzkopf Igora Royal, Luxliss Professional, and Mirabelle import cleanly', () => {
  const matrixCare = filterProducts(PRODUCTS, { category: 'hair', brand: 'Matrix Professional' }).filter(
    (p) => p.slug.startsWith('matrix_biolage_') || p.slug.startsWith('matrix_opti_care_')
  );
  assert.equal(matrixCare.length, 19);
  assert.ok(matrixCare.every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))));
  assert.equal(matrixCare.filter((p) => p.subCategory === 'Shampoo & Bond Care').length, 12);
  assert.equal(matrixCare.filter((p) => p.subCategory === 'Masks & Treatments').length, 5);
  assert.equal(matrixCare.filter((p) => p.subCategory === 'Styling').length, 2);

  const igoraItems = filterProducts(PRODUCTS, { category: 'hair', brand: 'Schwarzkopf Professional' }).filter((p) =>
    p.slug.startsWith('s0001_0002_')
  );
  assert.equal(igoraItems.length, 51);
  assert.ok(igoraItems.every((p) => p.subCategory === 'Colour & Beard'));
  assert.ok(igoraItems.every((p) => Boolean(p.variants[0]?.swatchHex)));
  assert.ok(igoraItems.every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))));

  const luxlissItems = filterProducts(PRODUCTS, { category: 'hair', brand: 'Luxliss Professional' });
  assert.equal(luxlissItems.length, 2);
  assert.ok(luxlissItems.every((p) => p.subCategory === 'Shampoo & Bond Care'));
  assert.ok(luxlissItems.every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))));
  assert.equal(PRODUCTS.find((p) => p.slug === 'luxliss-keratin-con-200ml')?.variants[0]?.label, '200 ml');

  const mirabelleItems = filterProducts(PRODUCTS, { category: 'skin', brand: 'Mirabelle' });
  assert.equal(mirabelleItems.length, 24);
  assert.ok(mirabelleItems.every((p) => p.subCategory === 'Serums & Essence'));
  assert.ok(mirabelleItems.every((p) => Boolean(p.imageUrl?.startsWith('https://media.beautiful.in/'))));
  assert.ok(mirabelleItems.every((p) => !/Beautiful|mybeautiful|<[^>]+>|\uFFFD/i.test(p.description)));
});

test('canPlaceOrder blocks checkout and orders without an authenticated customer session', () => {
  const checking = canPlaceOrder({ authReady: false, isAuthenticated: false, itemCount: 2 });
  assert.equal(checking.allowed, false);
  assert.ok(checking.reason?.includes('session'));

  const loggedOut = canPlaceOrder({ authReady: true, isAuthenticated: false, itemCount: 2 });
  assert.equal(loggedOut.allowed, false);
  assert.ok(loggedOut.reason?.toLowerCase().includes('sign in'));

  const emptyBag = canPlaceOrder({ authReady: true, isAuthenticated: true, itemCount: 0 });
  assert.equal(emptyBag.allowed, false);
  assert.ok(emptyBag.reason?.toLowerCase().includes('empty'));

  const loggedIn = canPlaceOrder({ authReady: true, isAuthenticated: true, itemCount: 1 });
  assert.equal(loggedIn.allowed, true);
  assert.equal(loggedIn.reason, null);
});

test('validatePaymentDetails, card formatting, order timeline, and automated status email payloads work cleanly', async () => {
  const {
    buildOrderStatusEmailPayload,
    detectCardNetwork,
    formatCardExpiryDisplay,
    formatCardNumberDisplay,
    formatMaskedPaymentLabel,
    generatePaymentReference,
    getNextOrderStatus,
    getOrderStageLabel,
    getOrderTimeline,
    validatePaymentDetails,
  } = await import('./storeLogic');

  assert.equal(detectCardNetwork('4111222233334444'), 'Visa');
  assert.equal(detectCardNetwork('5211222233334444'), 'Mastercard');
  assert.equal(detectCardNetwork('6074222233334444'), 'RuPay');
  assert.equal(formatCardNumberDisplay('4111222233334444'), '4111 2222 3333 4444');
  assert.equal(formatCardExpiryDisplay('0829'), '08/29');

  const badUpi = validatePaymentDetails({ method: 'UPI', upiMode: 'vpa', upiId: 'invalid-upi' });
  assert.ok(badUpi.upiId);
  const goodUpi = validatePaymentDetails({ method: 'UPI', upiMode: 'vpa', upiId: 'ananya@okicici' });
  assert.deepEqual(goodUpi, {});

  const badCard = validatePaymentDetails(
    { method: 'Card', cardHolder: 'A', cardNumber: '123', cardExpiry: '01/20', cardCvv: '1' },
    new Date('2026-11-28T00:00:00Z')
  );
  assert.ok(badCard.cardHolder && badCard.cardNumber && badCard.cardExpiry && badCard.cardCvv);

  const goodCard = validatePaymentDetails(
    {
      method: 'Card',
      cardHolder: 'Ananya Deshmukh',
      cardNumber: '4111 2222 3333 4444',
      cardExpiry: '08/29',
      cardCvv: '123',
    },
    new Date('2026-11-28T00:00:00Z')
  );
  assert.deepEqual(goodCard, {});
  assert.equal(
    formatMaskedPaymentLabel({
      method: 'Card',
      cardNumber: '4111 2222 3333 4444',
    }),
    'Visa •••• 4444'
  );
  assert.match(generatePaymentReference('UPI'), /^UPI-\d{6}$/);

  const badCod = validatePaymentDetails({ method: 'COD', codConfirmed: false });
  assert.ok(badCod.codConfirmed);
  assert.deepEqual(validatePaymentDetails({ method: 'COD', codConfirmed: true }), {});

  assert.equal(getOrderStageLabel('Confirmed'), 'Placed');
  assert.equal(getOrderStageLabel('Packed'), 'Processing');
  assert.equal(getOrderStageLabel('In Transit'), 'Shipped');
  assert.equal(getOrderStageLabel('Delivered'), 'Delivered');
  assert.equal(getNextOrderStatus('Confirmed'), 'Packed');
  assert.equal(getNextOrderStatus('Packed'), 'In Transit');
  assert.equal(getNextOrderStatus('In Transit'), 'Delivered');
  assert.equal(getNextOrderStatus('Delivered'), null);

  const transitTimeline = getOrderTimeline(SEEDED_ORDERS[0]);
  assert.equal(transitTimeline.length, 4);
  assert.deepEqual(
    transitTimeline.map((s) => `${s.stage}:${s.state}`),
    ['Placed:completed', 'Processing:completed', 'Shipped:current', 'Delivered:upcoming']
  );

  const emailPayload = buildOrderStatusEmailPayload(SEEDED_ORDERS[0], 'In Transit');
  assert.equal(emailPayload.stage, 'Shipped');
  assert.equal(emailPayload.recipientEmail, 'ananya.d@example.in');
  assert.ok(emailPayload.subject.includes('LK-204518') && emailPayload.subject.includes('Shipped'));
});

test('Razorpay order request builder, INR paise subunit math, and response validator work cleanly', async () => {
  const {
    buildRazorpayOrderRequest,
    formatRazorpaySubunitsToINR,
    isValidRazorpayOrderResponse,
    toRazorpaySubunits,
  } = await import('./storeLogic');

  assert.equal(toRazorpaySubunits(500), 50000);
  assert.equal(toRazorpaySubunits(4550), 455000);
  assert.equal(toRazorpaySubunits(0), 0);
  assert.equal(formatRazorpaySubunitsToINR(50000), '₹500');

  const reqPayload = buildRazorpayOrderRequest({
    receipt: 'order_rcptid_11',
    amountInRupees: 500,
    customerName: 'Ananya Deshmukh',
    email: 'ananya.d@example.in',
    method: 'UPI',
    couponCode: 'GLOW15',
  });
  assert.equal(reqPayload.amount, 50000);
  assert.equal(reqPayload.currency, 'INR');
  assert.equal(reqPayload.receipt, 'order_rcptid_11');
  assert.equal(reqPayload.notes.method, 'UPI');
  assert.equal(reqPayload.notes.coupon, 'GLOW15');

  const validSample = {
    amount: 5000,
    amount_due: 5000,
    amount_paid: 0,
    attempts: 0,
    created_at: 1756455561,
    currency: 'INR',
    entity: 'order',
    id: 'order_RB58MiP5SPFYyM',
    notes: { key1: 'value3', key2: 'value2' },
    offer_id: null,
    receipt: 'receipt#1',
    status: 'created',
  };
  assert.equal(isValidRazorpayOrderResponse(validSample), true);
  assert.equal(isValidRazorpayOrderResponse({ id: 'invalid_123', entity: 'order' }), false);
});

test('buildUpiPaymentUri generates valid NPCI UPI deep links & scannable QR data URLs, and validateCheckoutForm handles optional phoneNumber', async () => {
  const { buildUpiAppDeepLinks, buildUpiPaymentUri, DEFAULT_MERCHANT_UPI_VPA } = await import(
    './storeLogic'
  );
  const QRCode = (await import('qrcode')).default;

  assert.equal(DEFAULT_MERCHANT_UPI_VPA, 'kcross.net@axl');

  const uri = buildUpiPaymentUri({
    payeeVpa: DEFAULT_MERCHANT_UPI_VPA,
    payeeName: 'kcross india store',
    amountInRupees: 1499,
    transactionNote: 'Order LK-901234',
    transactionRef: 'order_RB58MiP5SPFYyM',
  });

  assert.ok(uri.startsWith('upi://pay?'));
  assert.ok(uri.includes('pa=kcross.net%40axl'));
  assert.ok(uri.includes('pn=kcross%20india%20store'));
  assert.ok(uri.includes('am=1499.00'));
  assert.ok(uri.includes('cu=INR'));
  assert.ok(uri.includes('tr=order_RB58MiP5SPFYyM'));
  assert.ok(!uri.includes('+'), 'UPI deep link must encode spaces as %20 instead of +');

  const appLinks = buildUpiAppDeepLinks(uri);
  assert.ok(appLinks);
  assert.equal(appLinks.all, uri);
  assert.ok(appLinks.gpay.startsWith('tez://upi/pay?pa=kcross.net%40axl'));
  assert.ok(appLinks.paytm.startsWith('paytmmp://pay?pa=kcross.net%40axl'));
  assert.ok(appLinks.bhim.startsWith('upi://pay?pa=kcross.net%40axl'));
  assert.ok(appLinks.gpay.includes('am=1499.00'));
  assert.ok(appLinks.paytm.includes('am=1499.00'));
  assert.equal(buildUpiAppDeepLinks(''), null);
  assert.equal(buildUpiAppDeepLinks('https://example.com'), null);

  assert.throws(() =>
    buildUpiPaymentUri({
      payeeVpa: 'not-a-valid-vpa',
      payeeName: 'kcross india store',
      amountInRupees: 500,
    })
  );

  const qrPngDataUrl = await QRCode.toDataURL(uri, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'H',
  });
  assert.ok(qrPngDataUrl.startsWith('data:image/png;base64,'));

  const badPhone = validateCheckoutForm({
    customerName: 'Priya Nair',
    email: 'priya@example.in',
    phoneNumber: '123',
    address: '14 Marine Drive, Churchgate',
    city: 'Mumbai',
    pinCode: '400020',
    paymentMethod: 'UPI',
  });
  assert.ok(badPhone.phoneNumber);

  const goodPhone = validateCheckoutForm({
    customerName: 'Priya Nair',
    email: 'priya@example.in',
    phoneNumber: '9876543210',
    address: '14 Marine Drive, Churchgate',
    city: 'Mumbai',
    pinCode: '400020',
    paymentMethod: 'UPI',
  });
  assert.deepEqual(goodPhone, {});
});

test('19-digit card formatting, Amex/RuPay detection, UPI handle suggestions, merchant name sanitization, and >=₹1 UPI guard work cleanly', async () => {
  const {
    buildUpiHandleSuggestion,
    buildUpiPaymentUri,
    detectCardNetwork,
    formatCardNumberDisplay,
    sanitizeMerchantUpiName,
    validatePaymentDetails,
  } = await import('./storeLogic');

  // 19-digit RuPay / Maestro card is not truncated at 16 digits
  assert.equal(
    formatCardNumberDisplay('6528111122223333444'),
    '6528 1111 2222 3333 444'
  );
  assert.equal(detectCardNetwork('6528111122223333444'), 'RuPay');
  assert.equal(detectCardNetwork('378282246310005'), 'Amex');

  const rupay19 = validatePaymentDetails(
    {
      method: 'Card',
      cardHolder: 'Meera Nair',
      cardNumber: '6528 1111 2222 3333 444',
      cardExpiry: '08/29',
      cardCvv: '123',
    },
    new Date('2026-11-28T00:00:00Z')
  );
  assert.deepEqual(rupay19, {});

  const repeatedDigits = validatePaymentDetails(
    {
      method: 'Card',
      cardHolder: 'Meera Nair',
      cardNumber: '0000 0000 0000 0000',
      cardExpiry: '08/29',
      cardCvv: '123',
    },
    new Date('2026-11-28T00:00:00Z')
  );
  assert.ok(repeatedDigits.cardNumber);

  // UPI handle chip helper handles empty/short/invalid prefixes cleanly
  assert.equal(buildUpiHandleSuggestion('', '@okicici'), 'customer@okicici');
  assert.equal(buildUpiHandleSuggestion('a', '@okicici'), 'customer@okicici');
  assert.equal(buildUpiHandleSuggestion('!!!', '@ybl'), 'customer@ybl');
  assert.equal(buildUpiHandleSuggestion('priya@paytm', '@oksbi'), 'priya@oksbi');

  // Leaked secret tokens never appear in merchantName or QR URI
  assert.equal(sanitizeMerchantUpiName('Kl0yFKXXUrFGC5'), 'kcross india store');
  assert.equal(sanitizeMerchantUpiName('rzp_test_AbC123'), 'kcross india store');
  assert.equal(sanitizeMerchantUpiName('kcross india store'), 'kcross india store');

  assert.throws(() =>
    buildUpiPaymentUri({
      payeeVpa: 'kcrossindia@icici',
      payeeName: 'Kl0yFKXXUrFGC5',
      amountInRupees: 0,
    })
  );
});

test('all 32 retained Davidoff fragrance products from CSV import cleanly into Fragrance with auto-department selection', () => {
  const davidoffAll = filterProducts(PRODUCTS, { category: 'all', brand: 'Davidoff' });
  assert.equal(davidoffAll.length, 32); // Amber Blend EDP (bf-600) removed; 32 retained
  assert.ok(davidoffAll.every((p) => p.category === 'fragrance'));
  assert.ok(davidoffAll.every((p) => p.brand === 'Davidoff'));
  assert.ok(davidoffAll.every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))));
  assert.ok(
    davidoffAll.every(
      (p) => !/Fragkart|Goldkrest|lrb\.fragkart|<[^>]+>|Pros\s*:|\uFFFD/i.test(p.description)
    )
  );
  assert.ok(davidoffAll.every((p) => p.mrp === null || p.mrp > p.price));

  const davidoffGiftSets = filterProducts(PRODUCTS, {
    category: 'fragrance',
    subCategory: 'Gift Sets',
    brand: 'Davidoff',
  });
  assert.equal(davidoffGiftSets.length, 2);

  const davidoffDeos = filterProducts(PRODUCTS, {
    category: 'fragrance',
    subCategory: 'Deodorant',
    brand: 'Davidoff',
  });
  assert.equal(davidoffDeos.length, 2);

  const davidoffEdp = filterProducts(PRODUCTS, {
    category: 'fragrance',
    subCategory: 'Eau de Parfum',
    brand: 'Davidoff',
  });
  assert.equal(davidoffEdp.length, 9);

  const davidoffEdt = filterProducts(PRODUCTS, {
    category: 'fragrance',
    subCategory: 'Eau de Toilette',
    brand: 'Davidoff',
  });
  assert.equal(davidoffEdt.length, 19);

  for (const slug of [
    'the-brilliant-game',
    'cool-water-for-men-edt-set-of-3-gift-set',
    'cool-elixir-parfum-intense',
    'cool-water-for-men-deodorant',
    'cool-water-oceanic-edition-women-edt',
    'cool-water-wave-for-woman',
    'cool-water-for-men-deodorant-stick',
    'cool-water-exclusive-travel-edition-combo-pack',
    'champion',
  ]) {
    assert.ok(
      PRODUCTS.some((p) => p.slug === slug && p.category === 'fragrance'),
      `Missing Davidoff CSV item: ${slug}`
    );
  }
});

test('buildOrderPdfBytes produces a valid PDF 1.4 invoice with exact xref offsets and multi-page pagination', async () => {
  const {
    buildOrderPdfBytes,
    formatPdfINR,
    getOrderPdfFilename,
    sanitizePdfText,
  } = await import('./orderPdf');

  assert.equal(getOrderPdfFilename('lk-204518'), 'kcross-order-LK-204518.pdf');
  assert.equal(getOrderPdfFilename('bf/998877'), 'kcross-order-BF-998877.pdf');
  assert.equal(formatPdfINR(4550), 'Rs. 4,550');
  assert.equal(
    sanitizePdfText("L'Oréal Crème · ₹1,299 — Edition (New)"),
    "L'Oreal Creme - Rs. 1,299 - Edition (New)"
  );

  const sampleOrder = SEEDED_ORDERS[0];
  const pdfBytes = buildOrderPdfBytes(sampleOrder, PRODUCTS);
  const pdfText = new TextDecoder('latin1').decode(pdfBytes);

  assert.ok(pdfText.startsWith('%PDF-1.4\n'));
  assert.ok(pdfText.includes('%%EOF'));
  assert.ok(pdfText.includes('TAX INVOICE'));
  assert.ok(pdfText.includes('ORIGINAL FOR RECIPIENT'));
  assert.ok(pdfText.includes(`Invoice No: INV-${sampleOrder.orderNumber}`));
  assert.ok(pdfText.includes(`Order #${sampleOrder.orderNumber}`));
  assert.ok(pdfText.includes('BILL TO & SHIP TO'));
  assert.ok(pdfText.includes('ITEMIZED PARTICULARS'));
  assert.ok(pdfText.includes('DECLARATION & TAX SUMMARY'));
  assert.ok(
    pdfText.includes(
      sampleOrder.paymentMethod === 'COD' ? 'PAYABLE ON DELIVERY' : 'INVOICE TOTAL'
    )
  );
  assert.ok(pdfText.includes(sampleOrder.customerName));
  assert.ok(pdfText.includes(sampleOrder.city));
  assert.ok(pdfText.includes(sampleOrder.pinCode));
  assert.ok(pdfText.includes(formatPdfINR(sampleOrder.total)));
  assert.ok(pdfText.includes('/Type /Catalog /Pages 2 0 R'));

  // Verify startxref points directly to "xref\n"
  const startxrefMatch = pdfText.match(/startxref\n(\d+)\n%%EOF/);
  assert.ok(startxrefMatch);
  const xrefOffset = Number(startxrefMatch[1]);
  assert.equal(pdfText.slice(xrefOffset, xrefOffset + 5), 'xref\n');

  // Verify multi-page generation for large orders (18 items -> 2 pages)
  const largeOrder = {
    ...sampleOrder,
    orderNumber: 'BF-889900',
    items: Array.from({ length: 18 }, (_, i) => ({
      ...sampleOrder.items[0],
      key: `item-${i}`,
      name: `Studio Serum Item (${i + 1})`,
      quantity: 1,
      price: 500,
    })),
    subtotal: 9000,
    couponCode: 'GLOW15',
    couponDiscount: 1350,
    shippingFee: 0,
    total: 7650,
  };
  const largeBytes = buildOrderPdfBytes(largeOrder, PRODUCTS);
  const largeText = new TextDecoder('latin1').decode(largeBytes);
  assert.ok(largeText.includes('Page 1 of 2'));
  assert.ok(largeText.includes('Page 2 of 2'));
  assert.ok(largeText.includes('Invoice No: INV-BF-889900'));
  assert.ok(largeText.includes('Discount \\(GLOW15\\)'));
});

test('Gmail MIME order message builder, header sanitization, Base64URL encoding, and PDF attachment payload work cleanly', async () => {
  const {
    buildOrderGmailTemplate,
    buildRawGmailMimeMessage,
    formatRfc2047Subject,
    sanitizeEmailHeaderValue,
    validateGmailComposeInput,
  } = await import('./gmailMime');
  const { buildOrderPdfBytes } = await import('./orderPdf');

  // Header injection attempts are stripped
  assert.equal(
    sanitizeEmailHeaderValue("orders@kcrossindia.store\r\nBcc: attacker@evil.com"),
    'orders@kcrossindia.store Bcc: attacker@evil.com'
  );
  assert.equal(formatRfc2047Subject('Plain ASCII Subject'), 'Plain ASCII Subject');
  assert.ok(formatRfc2047Subject('Order #LK-204518 — ₹4,550').startsWith('=?UTF-8?B?'));

  const sampleOrder = SEEDED_ORDERS[0];
  const tpl = buildOrderGmailTemplate(sampleOrder, {
    fromEmail: 'sales@kcrossindia.store',
    replyToEmail: 'kcross.net@gmail.com',
    catalog: PRODUCTS,
  });
  assert.equal(tpl.fromEmail, 'sales@kcrossindia.store');
  assert.equal(tpl.replyToEmail, 'kcross.net@gmail.com');
  assert.equal(tpl.toEmail, sampleOrder.email);
  assert.ok(tpl.subject.includes(sampleOrder.orderNumber));
  assert.ok(tpl.bodyText.includes('kcross india store'));
  assert.ok(tpl.bodyText.includes(sampleOrder.customerName));
  assert.equal(tpl.suggestedFilename, 'kcross-order-LK-204518.pdf');

  // Validation catches malformed email addresses and missing fields
  const badCompose = validateGmailComposeInput({
    fromEmail: 'not-an-email',
    replyToEmail: 'also-bad',
    toEmail: '',
    subject: '',
    bodyText: '',
  });
  assert.ok(badCompose.fromEmail);
  assert.ok(badCompose.replyToEmail);
  assert.ok(badCompose.toEmail);
  assert.ok(badCompose.subject);
  assert.ok(badCompose.bodyText);

  assert.deepEqual(validateGmailComposeInput(tpl), {});

  // Plain RFC 2822 MIME message Base64URL round-trip
  const plainMime = buildRawGmailMimeMessage(tpl);
  assert.ok(!/[+/=]/.test(plainMime.rawBase64Url), 'Base64URL must omit +, /, and = padding');
  const decodedPlainMime = Buffer.from(
    plainMime.rawBase64Url.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  ).toString('utf8');
  assert.ok(decodedPlainMime.includes('From: sales@kcrossindia.store\r\n'));
  assert.ok(decodedPlainMime.includes('Reply-To: kcross.net@gmail.com\r\n'));
  assert.ok(decodedPlainMime.includes(`To: ${sampleOrder.email}\r\n`));
  assert.ok(decodedPlainMime.includes('Content-Type: text/plain; charset="UTF-8"'));

  // Multipart/mixed MIME with generated Order PDF attachment
  const pdfBytes = buildOrderPdfBytes(sampleOrder, PRODUCTS);
  const attachedMime = buildRawGmailMimeMessage({
    ...tpl,
    attachment: {
      filename: tpl.suggestedFilename,
      contentType: 'application/pdf',
      bytes: pdfBytes,
    },
  });
  assert.equal(attachedMime.attachmentSizeBytes, pdfBytes.byteLength);
  const decodedAttachedMime = Buffer.from(
    attachedMime.rawBase64Url.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  ).toString('utf8');
  assert.ok(decodedAttachedMime.includes('Content-Type: multipart/mixed; boundary="'));
  assert.ok(
    decodedAttachedMime.includes('Content-Disposition: attachment; filename="kcross-order-LK-204518.pdf"')
  );

  // Extract attachment base64 segment and confirm PDF magic header decodes cleanly
  const pdfSectionMarker = 'Content-Disposition: attachment; filename="kcross-order-LK-204518.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\n';
  const startIdx = decodedAttachedMime.indexOf(pdfSectionMarker);
  assert.ok(startIdx > 0);
  const afterMarker = decodedAttachedMime.slice(startIdx + pdfSectionMarker.length);
  const nextBoundaryIdx = afterMarker.indexOf('\r\n\r\n--kcross_mime_');
  assert.ok(nextBoundaryIdx > 0);
  const pdfB64 = afterMarker.slice(0, nextBoundaryIdx).replace(/\r\n/g, '');
  const roundTrippedPdf = Buffer.from(pdfB64, 'base64').toString('latin1');
  assert.ok(roundTrippedPdf.startsWith('%PDF-1.4\n'));
  assert.ok(roundTrippedPdf.includes('%%EOF'));
});

test('all 69 luxury fragrance products from Jovoy_Paris CSV import cleanly into Fragrance with auto-department brand selection', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');

  const expectedBrandCounts: Record<string, number> = {
    Dunhill: 4,
    Fendi: 3,
    'J.U.S Parfums': 1,
    'Jovoy Paris': 8,
    Nasomatto: 2,
    Sisley: 2,
    'Tom Ford': 45,
    'Van Cleef & Arpels': 1,
    'Yves Saint Laurent': 3,
  };

  const jovoyYslSlugs = new Set([
    'nu-eau-de-parfum-vintage',
    'in-love-again',
    'body-kouros-vintage',
  ]);

  let importedTotal = 0;
  for (const [brandName, expectedCount] of Object.entries(expectedBrandCounts)) {
    const allBrandMatches = filterProducts(PRODUCTS, { category: 'all', brand: brandName });
    const matches =
      brandName === 'Yves Saint Laurent'
        ? allBrandMatches.filter((p) => jovoyYslSlugs.has(p.slug))
        : brandName === 'Nasomatto'
          ? allBrandMatches.filter((p) => Number(p.id.replace('bf-', '')) <= 676)
          : allBrandMatches;
    assert.equal(matches.length, expectedCount, `Unexpected count for ${brandName}`);
    assert.ok(
      allBrandMatches.every((p) => p.category === 'fragrance'),
      `${brandName} products should all resolve strictly to fragrance department`
    );
    assert.ok(
      matches.every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))),
      `${brandName} products must have valid HTTPS CDN images`
    );
    assert.ok(
      matches.every(
        (p) =>
          !/Fragkart|Goldkrest|lrb\.|<[^>]+>|Pros\s*:|MRP\s*Rs|\uFFFD/i.test(p.description)
      ),
      `${brandName} descriptions must be free of HTML/boilerplate`
    );
    assert.ok(
      matches.every((p) => p.mrp === null || p.mrp > p.price),
      `${brandName} MRP must exceed price`
    );

    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing logo registry entry for ${brandName}`);
    importedTotal += matches.length;
  }

  assert.equal(importedTotal, 69);

  for (const slug of [
    'indian-sandalwood',
    'fan-di-fendi-leather-essence-edp-vintage',
    'springpop-parfum',
    'incident-diplomatique-edp',
    'black-afgano-extrait-de-parfum',
    'izia-edp',
    'fucking-fabulous-all-over-body-spray',
    'ombre-leather-all-over-body-spray',
    'lost-cherry',
    'oud-wood',
    'midnight-in-paris-pour-homme-vintage',
    'nu-eau-de-parfum-vintage',
  ]) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'fragrance');
    assert.ok(product, `Missing Jovoy_Paris CSV product: ${slug}`);
  }
});

test('all 98 luxury fragrance & home scent products from Diptyque CSV import cleanly into Fragrance with auto-department brand selection', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');

  const expectedBrandTotals: Record<string, number> = {
    'Acqua di Parma': 12,
    Amouage: 10, // 11 overlapping replaced by Tira/Sephora Amouage import
    Aramis: 6,
    Casamorati: 2,
    Creed: 3, // 3 CSV products (Aventus Millésime removed)
    Dior: 8, // 2 overlapping replaced by Sephora Dior import
    Diptyque: 25,
    'Estee Lauder': 10,
    'Mont Blanc': 19, // 2 Diptyque CSV + 17 retained Issey Miyake CSV
    'Serge Lutens': 6,
  };

  let combinedTotal = 0;
  for (const [brandName, expectedCount] of Object.entries(expectedBrandTotals)) {
    const allBrandMatches = filterProducts(PRODUCTS, { category: 'all', brand: brandName });
    const matches = allBrandMatches.filter((p) => Number(p.id.replace('bf-', '')) <= 1000);
    assert.equal(matches.length, expectedCount, `Unexpected count for ${brandName}`);
    assert.ok(
      allBrandMatches.every((p) => p.category === 'fragrance'),
      `${brandName} products should all resolve strictly to fragrance department for auto-selection`
    );
    assert.ok(
      matches
        .filter((p) => Number(p.id.replace('bf-', '')) >= 677)
        .every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))),
      `${brandName} CSV-imported products must have valid HTTPS CDN images`
    );
    assert.ok(
      matches.every(
        (p) =>
          !/Fragkart|Goldkrest|lrb\.|<[^>]+>|Pros\s*:|Cons\s*:|MRP\s*Rs|\uFFFD/i.test(p.description)
      ),
      `${brandName} descriptions must be free of HTML/boilerplate`
    );
    assert.ok(
      matches.every((p) => p.mrp === null || p.mrp > p.price),
      `${brandName} MRP must exceed price`
    );
    assert.ok(
      matches.every((p) =>
        p.keyIngredients.every((n) => !/\b(?:top|middle|heart|base)\s+notes?\b/i.test(n))
      ),
      `${brandName} keyIngredients should contain clean fragrance notes only`
    );

    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing logo registry entry for ${brandName}`);
    combinedTotal += matches.length;
  }

  assert.equal(combinedTotal, 101); // 84 retained Diptyque CSV + 17 retained Mont Blanc CSV

  const homeFragranceItems = filterProducts(PRODUCTS, {
    category: 'fragrance',
    subCategory: 'Home Fragrance',
  });
  assert.equal(homeFragranceItems.length, 11); // 9 candles + 2 room sprays/home perfumes

  for (const slug of [
    'vetiver-glacier-frozen-santal-edp',
    'baies-berries-classic-candle',
    'tam-dao-edp',
    'philosykos-eau-de-parfum',
    'ambre-amber-room-spray',
    'at-home-the-scottish-house-home-perfume',
    'luce-di-rosa-hand-and-body-wash',
    'blu-mediterraneo-chinotto-di-liguria-edt',
    'royal-oud',
    'sakura',
    'miniature-collection-discovery-set-lyric-jubilation-xxv-reflection-gold-dia-silver-for-man-vintage',
    'perfume-calligraphy-saffron-edp',
    'tender-light',
    'lira',
    'italica',
  ]) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'fragrance');
    assert.ok(product, `Missing Diptyque CSV product: ${slug}`);
  }
});

test('all 103 retained fragrance products from Issey Miyake CSV import cleanly into Fragrance without removed miniatures/vials', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');

  const csvImported = PRODUCTS.filter((p) => {
    const numId = Number(p.id.replace('bf-', ''));
    return numId >= 775 && numId <= 890;
  });
  assert.equal(csvImported.length, 79); // 5 Moschino + 19 Paco Rabanne replaced by Sephora/Tira imports
  assert.ok(csvImported.every((p) => p.category === 'fragrance'));

  const expectedBrandTotals: Record<string, number> = {
    'Geoffrey Beene': 1,
    'Issey Miyake': 38,
    'Mont Blanc': 19, // 2 existing + 17 retained CSV
    'Paco Rabanne': 6, // retained historical Fragrance items
    Prada: 9, // 2 existing + 7 CSV
    Valentino: 8,
    'Viktor & Rolf': 2,
  };

  let combinedTotal = 0;
  for (const [brandName, expectedCount] of Object.entries(expectedBrandTotals)) {
    const matches = filterProducts(PRODUCTS, { category: 'all', brand: brandName }).filter(
      (p) => Number(p.id.replace('bf-', '')) <= 890
    );
    assert.equal(matches.length, expectedCount, `Unexpected count for ${brandName}`);
    assert.ok(
      matches.every((p) => p.category === 'fragrance'),
      `${brandName} products should all resolve strictly to fragrance department for auto-selection`
    );
    assert.ok(
      matches
        .filter((p) => {
          const numId = Number(p.id.replace('bf-', ''));
          return numId >= 775 && numId <= 890;
        })
        .every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))),
      `${brandName} CSV-imported products must have valid HTTPS CDN images`
    );
    assert.ok(
      matches.every(
        (p) =>
          !/Fragkart|Goldkrest|lrb\.|<[^>]+>|Pros\s*:|Cons\s*:|MRP\s*Rs|\uFFFD/i.test(p.description)
      ),
      `${brandName} descriptions must be free of HTML/boilerplate`
    );
    assert.ok(
      matches.every((p) => p.mrp === null || p.mrp > p.price),
      `${brandName} MRP must exceed price`
    );
    assert.ok(
      matches.every((p) =>
        p.keyIngredients.every((n) => !/\b(?:top|mid|midd|middle|heart|base)\s*notes?\b/i.test(n))
      ),
      `${brandName} keyIngredients should contain clean fragrance notes only`
    );

    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing logo registry entry for ${brandName}`);
    combinedTotal += matches.length;
  }

  assert.equal(combinedTotal, 83);

  for (const removedSlug of [
    'cheap-chic-light-clouds-1-5ml-vial',
    'pleats-please-leau-10ml-miniature',
    'signature-4-5ml-miniature',
    'legend-spirit-4-5ml-miniature',
    'legend-night-4-5ml-miniature',
    'legend-4-5ml-miniature',
    'explorer-4-5ml-miniature',
    'cheap-chic-i-love-love-4-9ml-miniature',
    'emblem-4-5ml-miniature',
    'emblem-1-2ml-vial',
    'forever-for-men-1-6ml-vial',
    'lady-million-5ml-miniature',
    '1-million-lucky-1-5ml-vial',
  ]) {
    assert.equal(
      PRODUCTS.find((p) => p.slug === removedSlug),
      undefined,
      `Removed miniature/vial should not remain in catalog: ${removedSlug}`
    );
  }

  for (const slug of [
    'grey-flannel-edt',
    'le-sel-dissey-edp',
    'leau-dissey-pour-homme-deodorant-stick',
    'le-sel-d-issey-edt-set-of-3-gift-set-b',
    'luna-rossa-ocean-le-parfum',
    'amber-pour-homme-intense-edp-vintage',
    'explorer-extreme-parfum',
    'signature-for-women-edp',
    'valentino-uomo-born-in-roma-intense-edp',
    'voce-viva',
    'spicebomb-extreme-pour-homme',
  ]) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'fragrance');
    assert.ok(product, `Missing Issey Miyake CSV product: ${slug}`);
  }
});

test('all 81 luxury fragrance products from Giorgio Armani CSV import cleanly into Fragrance with auto-department brand selection', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const csvImported = PRODUCTS.filter((p) => {
    const numId = Number(p.id.replace('bf-', ''));
    return numId >= 891 && numId <= 971;
  });
  assert.equal(csvImported.length, 80); // bf-965 Polo Red Rush Vial removed
  assert.ok(csvImported.every((p) => p.category === 'fragrance'));

  const expectedBrandTotals: Record<string, number> = {
    'Giorgio Armani': 43, // 43 CSV (duplicate placeholder bf-15 removed)
    Iceberg: 1,
    'John Varvatos': 8, // 3 pre-existing + 5 CSV (duplicate bf-30 removed)
    'Kenneth Cole': 5,
    'Ralph Lauren': 26,
  };

  let combinedTotal = 0;
  for (const [brandName, expectedCount] of Object.entries(expectedBrandTotals)) {
    const matches = filterProducts(PRODUCTS, { category: 'all', brand: brandName });
    assert.equal(matches.length, expectedCount, `Unexpected count for ${brandName}`);
    assert.ok(
      matches.every((p) => p.category === 'fragrance'),
      `${brandName} products should all resolve strictly to fragrance department for auto-selection`
    );
    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, brandName),
      'fragrance',
      `${brandName} should auto-select fragrance department`
    );
    assert.ok(
      matches
        .filter((p) => Number(p.id.replace('bf-', '')) >= 891)
        .every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))),
      `${brandName} CSV-imported products must have valid HTTPS CDN images`
    );
    assert.ok(
      matches.every(
        (p) =>
          !/Fragkart|Goldkrest|Scentoholic|lrb\.|<[^>]+>|Pros\s*:|Cons\s*:|MRP\s*Rs|\uFFFD|Ã¡|Â/i.test(
            p.description
          )
      ),
      `${brandName} descriptions must be free of HTML/boilerplate/encoding artifacts`
    );
    assert.ok(
      matches.every((p) => p.mrp === null || p.mrp > p.price),
      `${brandName} MRP must exceed price`
    );
    assert.ok(
      matches.every((p) =>
        p.keyIngredients.every((n) => !/\b(?:top|mid|midd|middle|heart|base)\s*notes?\b/i.test(n))
      ),
      `${brandName} keyIngredients should contain clean fragrance notes only`
    );

    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing logo registry entry for ${brandName}`);
    combinedTotal += matches.length;
  }

  assert.equal(combinedTotal, 83); // 80 retained CSV items + 3 pre-existing John Varvatos (bf-15 & bf-30 deduplicated)

  // Unique slugs and IDs across the entire catalog
  const slugSet = new Set(PRODUCTS.map((p) => p.slug));
  const idSet = new Set(PRODUCTS.map((p) => p.id));
  assert.equal(slugSet.size, PRODUCTS.length);
  assert.equal(idSet.size, PRODUCTS.length);

  for (const slug of [
    'stronger-with-you-powerfully-edp',
    'acqua-di-gio-absolu-set-of-3-edp-gift-set',
    'si-passione',
    'my-way',
    'iceberg-twice-nero-for-him-edt',
    'star-u-s-a-edt',
    'artisan-blu-edt',
    'reaction-edt',
    'black-bold-edp',
    'polo-red-edt',
    'ralphs-club-elixir-parfum',
    'polo-blue-parfum',
    'polo-deep-blue-parfum',
  ]) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'fragrance');
    assert.ok(product, `Missing Giorgio Armani CSV product: ${slug}`);
  }
});

test('all 88 luxury fragrance products from Azzaro CSV import cleanly into Fragrance with auto-department brand selection', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const csvImported = PRODUCTS.filter((p) => {
    const numId = Number(p.id.replace('bf-', ''));
    return numId >= 972 && numId <= 1059;
  });
  assert.equal(csvImported.length, 82); // 88 minus 6 requested vials/miniatures
  assert.ok(csvImported.every((p) => p.category === 'fragrance'));

  const expectedBrandTotals: Record<string, number> = {
    Azzaro: 21, // 4 pre-existing + 17 CSV (5 duplicates & 4 vials removed)
    'Calvin Klein': 52, // bf-121 (CK Be 200 ml) & bf-123 (CK One 200 ml) removed
    Cartier: 13, // 15 minus 2 requested miniature/vial
    Chloe: 1,
  };

  let combinedTotal = 0;
  for (const [brandName, expectedCount] of Object.entries(expectedBrandTotals)) {
    const matches = filterProducts(PRODUCTS, { category: 'all', brand: brandName });
    assert.equal(matches.length, expectedCount, `Unexpected count for ${brandName}`);
    assert.ok(
      matches.every((p) => p.category === 'fragrance'),
      `${brandName} products should all resolve strictly to fragrance department for auto-selection`
    );
    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, brandName),
      'fragrance',
      `${brandName} should auto-select fragrance department`
    );
    assert.ok(
      matches
        .filter((p) => Number(p.id.replace('bf-', '')) >= 972)
        .every((p) => Boolean(p.imageUrl?.startsWith('https://cdn.shopify.com/'))),
      `${brandName} CSV-imported products must have valid HTTPS CDN images`
    );
    assert.ok(
      matches.every(
        (p) =>
          !/Fragkart|Goldkrest|Scentoholic|lrb\.|<[^>]+>|Pros\s*:|Cons\s*:|MRP\s*Rs|\uFFFD|Ã¡|Â/i.test(
            p.description
          )
      ),
      `${brandName} descriptions must be free of HTML/boilerplate/encoding artifacts`
    );
    assert.ok(
      matches.every((p) => p.mrp === null || p.mrp > p.price),
      `${brandName} MRP must exceed price`
    );
    assert.ok(
      matches.every((p) =>
        p.keyIngredients.every((n) => !/\b(?:top|mid|midd|middle|heart|base)\s*notes?\b/i.test(n))
      ),
      `${brandName} keyIngredients should contain clean fragrance notes only`
    );

    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing logo registry entry for ${brandName}`);
    combinedTotal += matches.length;
  }

  assert.equal(combinedTotal, 87); // 21 Azzaro + 52 Calvin Klein + 13 Cartier + 1 Chloe

  // Explicitly removed products & deduplicated entries must not exist
  for (const removedSlug of [
    'declaration-3-5ml-miniature',
    'declaration-dun-soir-1-5ml-vial',
    'giorgio-armani-acqua-di-gio-edp',
    'chrome-1-2ml-vial',
    'wanted-by-night-1-2ml-vial',
    'azzaro-pour-elle-extreme-1-5ml-vial',
    'the-most-wanted-edt-intense-1-2ml-vial',
    'azzaro-the-most-wanted-edp-intense',
    'john-varvatos-artisan-blu-edt-for-men-125ml',
    'paco-rabanne-xs-edt-for-men-100ml',
    'burberry-london-for-men-eau-de-toilette-100ml',
    'calvin-klein-euphoria-for-men-eau-de-toilette-100-ml',
    'calvin-klein-ck-be-eau-de-toilette-for-men-100-ml',
    'calvin-klein-ck-one-for-men-women-eau-de-toilette-100-ml',
    'calvin-klein-eternity-aqua-for-men-eau-de-toilette-100-ml',
    'azzaro-pour-homme-eau-de-toilette-for-men-100ml',
    'azzaro-pour-homme-night-time-eau-de-toilette-for-men-100ml',
    'azzaro-wanted-by-night-eau-de-parfum-for-men-100-ml',
    'azzaro-chrome-eau-de-toilette-for-men-100-ml',
    'cool-water-for-men-edt',
  ]) {
    assert.equal(
      PRODUCTS.some((p) => p.slug === removedSlug),
      false,
      `Removed/duplicate product still present: ${removedSlug}`
    );
  }

  // Unique slugs and IDs across the entire catalog
  const slugSet = new Set(PRODUCTS.map((p) => p.slug));
  const idSet = new Set(PRODUCTS.map((p) => p.id));
  assert.equal(slugSet.size, PRODUCTS.length);
  assert.equal(idSet.size, PRODUCTS.length);

  for (const [slug, expectedSubCategory] of [
    ['decibel-edt', 'Eau de Toilette'],
    ['the-most-wanted-parfum', 'Eau de Parfum'],
    ['azzaro-pour-homme-deostick', 'Deodorant'],
    ['ck-one-deodorant', 'Deodorant'],
    ['ck-one-edt-set-of-4-gift-set', 'Gift Sets'],
    ['pasha-de-cartier-parfum', 'Eau de Parfum'],
    ['declaration-eau-de-toilette', 'Eau de Toilette'],
    ['pasha-de-cartier-edition-noire-edt', 'Eau de Toilette'],
    ['love-story-edp', 'Eau de Parfum'],
  ]) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'fragrance');
    assert.ok(product, `Missing Azzaro CSV product: ${slug}`);
    assert.equal(product.subCategory, expectedSubCategory, `Unexpected subCategory on ${slug}`);
  }
});

test('all 55 Boucheron and Hermes products from Hermes_a8453bcb.csv import cleanly under Fragrance and auto-select Fragrance', async () => {
  const { BRANDS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const expectedByBrand = {
    Boucheron: 5,
    Hermes: 50,
  };

  let combinedTotal = 0;
  for (const [brandName, expectedCount] of Object.entries(expectedByBrand)) {
    const matches = filterProducts(PRODUCTS, { category: 'all', brand: brandName });
    assert.equal(matches.length, expectedCount, `Unexpected count for ${brandName}`);
    assert.ok(matches.every((p) => p.category === 'fragrance'), `${brandName} must live strictly in Fragrance`);
    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, brandName),
      'fragrance',
      `${brandName} must auto-select Fragrance department`
    );
    assert.ok(
      matches.every((p) => Boolean(p.imageUrl?.startsWith('https://'))),
      `${brandName} items must have valid HTTPS image URLs`
    );
    assert.ok(
      matches.every((p) => !/\b(?:Pros|Cons|Fragkart|Goldkrest|Scentoholic|MRP|Country of Origin|Marketed By|Customer Care)\b|<[^>]+>|&amp;|lrb\./i.test(p.description)),
      `${brandName} descriptions must be free of HTML, retailer text, and Pros/Cons copy`
    );
    assert.ok(
      matches.every((p) => p.mrp === null || p.mrp > p.price),
      `${brandName} MRP must exceed price`
    );
    assert.ok(
      matches.every(
        (p) =>
          p.keyIngredients.length >= 2 &&
          p.keyIngredients.every((n) => !/^(?:-|\s)|^\s*are\s|\b(?:top|mid|midd|middle|heart|base)\s*notes?\b/i.test(n))
      ),
      `${brandName} keyIngredients should contain clean fragrance notes only`
    );

    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing logo registry entry for ${brandName}`);
    combinedTotal += matches.length;
  }

  assert.equal(combinedTotal, 55);

  const sampleChecks: Array<[string, string]> = [
    ['quatre-pour-homme-edt', 'Eau de Toilette'],
    ['boucheron-eau-de-parfum', 'Eau de Parfum'],
    ['terre-d-hermes-edp-intense', 'Eau de Parfum'],
    ['24-faubourg-deodorant', 'Deodorant'],
    ['terre-dhermes-for-man-deodorant', 'Deodorant'],
    ['terre-dhermes-after-shave-lotion', 'Eau de Cologne'],
    ['eau-de-citron-noir', 'Eau de Cologne'],
    ['terre-dhermes-set-of-3-parfum-gift-set-b', 'Gift Sets'],
    ['twilly-dhermes-eau-ginger-gift-set-edp-85ml-bl-80ml', 'Gift Sets'],
    ['un-jardin-sur-le-nil', 'Eau de Toilette'],
  ];

  for (const [slug, expectedSubCategory] of sampleChecks) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'fragrance');
    assert.ok(product, `Missing imported Hermes/Boucheron CSV product: ${slug}`);
    assert.equal(product.subCategory, expectedSubCategory, `Unexpected subCategory on ${slug}`);
  }
});

test('all 60 net-new Versace and Yves Saint Laurent products from Versace_d34766c3.csv import cleanly into Fragrance without duplicates', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(
    PRODUCTS.some((p) => p.slug === 'versace-bright-crystal-edt' || p.id === 'bf-16'),
    false,
    'Legacy duplicate bf-16 versace-bright-crystal-edt must be removed in favor of bright-crystal'
  );

  const expectedTotals = {
    Versace: 31,
    'Yves Saint Laurent': 32,
  };

  for (const [brandName, expectedCount] of Object.entries(expectedTotals)) {
    const matches = filterProducts(PRODUCTS, { category: 'all', brand: brandName });
    assert.equal(matches.length, expectedCount, `Unexpected count for ${brandName}`);
    assert.ok(matches.every((p) => p.category === 'fragrance'), `${brandName} must live strictly in Fragrance`);
    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, brandName),
      'fragrance',
      `${brandName} must auto-select Fragrance department`
    );
    assert.ok(
      matches.every((p) => Boolean(p.imageUrl?.startsWith('https://'))),
      `${brandName} items must have valid HTTPS image URLs`
    );
    assert.ok(
      matches.every((p) => !/\b(?:Pros|Cons|Fragkart|Goldkrest|Scentoholic|MRP|Country of Origin|Marketed By|Customer Care)\b|<[^>]+>|&amp;|lrb\.|\bros Energy\b|\bMidd\s+Midd\b/i.test(p.description)),
      `${brandName} descriptions must be free of HTML, typos, retailer text, and Pros/Cons copy`
    );
    assert.ok(
      matches.every((p) => p.mrp === null || p.mrp > p.price),
      `${brandName} MRP must exceed price`
    );
    assert.ok(
      matches.every(
        (p) =>
          p.keyIngredients.length >= 3 &&
          p.keyIngredients.every((n) => !/^(?:-|\s)|^\s*are\s|\b(?:top|mid|midd|middle|heart|base)\s*notes?\b/i.test(n))
      ),
      `${brandName} keyIngredients should contain clean fragrance notes only`
    );

    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing logo registry entry for ${brandName}`);
  }

  const slugSet = new Set(PRODUCTS.map((p) => p.slug));
  assert.equal(slugSet.size, PRODUCTS.length, 'Catalog slugs must remain unique');

  const sampleChecks: Array<[string, string]> = [
    ['eros-najim-pour-homme-parfum', 'Eau de Parfum'],
    ['eros-flame-edp-set-of-3-gift-set', 'Gift Sets'],
    ['hugo-man-edt-set-of-3-gift-set-1', 'Gift Sets'],
    ['libre-set-of-2-edp-gift-set', 'Gift Sets'],
    ['bright-crystal', 'Eau de Toilette'],
    ['y-iced-cologne-edt-intense', 'Eau de Toilette'],
    ['libre-eau-de-parfum', 'Eau de Parfum'],
    ['versace-pour-homme-edt', 'Eau de Toilette'],
    ['yves-saint-laurent-pour-homme', 'Eau de Toilette'],
  ];

  for (const [slug, expectedSubCategory] of sampleChecks) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'fragrance');
    assert.ok(product, `Missing imported Versace/YSL CSV product: ${slug}`);
    assert.equal(product.subCategory, expectedSubCategory, `Unexpected subCategory on ${slug}`);
  }
});

test('Ikonic Me Ultralight 2000 Hair Dryer imports cleanly into Appliances and auto-selects Appliances department', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const brandRecord = BRANDS.find((b) => b.name === 'Ikonic Me');
  assert.ok(brandRecord, 'Missing BRANDS record for Ikonic Me');
  assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], 'Missing logo registry entry for ikonic-me');
  assert.equal(
    resolveBrandAutoDepartment(PRODUCTS, 'Ikonic Me'),
    'appliances',
    'Ikonic Me must auto-select Appliances department'
  );

  const appliancesProducts = filterProducts(PRODUCTS, { category: 'appliances' });
  assert.equal(appliancesProducts.length, 94);

  const dryer = PRODUCTS.find(
    (p) => p.slug === 'ikonic-me-ultralight-2000-hair-dryer-orange'
  );
  assert.ok(dryer, 'Missing Ikonic Me Ultralight 2000 Hair Dryer product');
  assert.equal(dryer.category, 'appliances');
  assert.equal(dryer.subCategory, 'Hair Styling Tools');
  assert.equal(dryer.brand, 'Ikonic Me');
  assert.equal(dryer.price, 1845);
  assert.equal(dryer.mrp, 2300);
  assert.ok(dryer.imageUrl?.startsWith('https://media.beautiful.in/'));
  assert.ok((dryer.galleryImages?.length ?? 0) >= 5);
});

test('all 45 Ikonic Professional appliances import cleanly into Appliances and auto-select Appliances department', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const brandRecord = BRANDS.find((b) => b.name === 'Ikonic Professional');
  assert.ok(brandRecord, 'Missing BRANDS record for Ikonic Professional');
  assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], 'Missing logo registry entry for ikonic-professional');
  assert.equal(
    resolveBrandAutoDepartment(PRODUCTS, 'Ikonic Professional'),
    'appliances',
    'Ikonic Professional must auto-select Appliances department'
  );

  const matches = filterProducts(PRODUCTS, { category: 'all', brand: 'Ikonic Professional' });
  assert.equal(matches.length, 45);
  assert.ok(matches.every((p) => p.category === 'appliances'), 'All Ikonic Professional products must belong to Appliances');
  assert.ok(matches.every((p) => Boolean(p.imageUrl?.startsWith('https://media.beautiful.in/'))));
  assert.ok(
    matches.every(
      (p) => !/View\s+All\s+Ikonic|products\s+at\s+Beautiful|\[Warranty|<[^>]+>|&amp;/i.test(p.description)
    ),
    'Ikonic Professional descriptions must be clean and free of storefront boilerplate'
  );
  assert.ok(matches.every((p) => p.mrp === null || p.mrp >= p.price), 'MRP must not be below price');
  assert.ok(matches.every((p) => p.keyIngredients.length >= 3), 'Every appliance must list key specs');

  const sampleChecks: Array<[string, string]> = [
    ['ikonic-professional-hair-straightener-glam-black', 'Hair Styling Tools'],
    ['ikonic-professional-hair-dryer-blaze-black', 'Hair Styling Tools'],
    ['ikonic-professional-crimper-s9-hair-styler-black-crew', 'Hair Styling Tools'],
    ['ikonic-professional-curling-tong-ct-19-black', 'Hair Styling Tools'],
    ['ikonic-pro-2800-hair-dryer-black', 'Hair Styling Tools'],
    ['ikonic-pro-cut-hair-clipper-black-silver', 'Grooming & Trimmers'],
    ['ikonic-professional-beard-and-body-trimmer-grey-black', 'Grooming & Trimmers'],
  ];

  for (const [slug, expectedSubCategory] of sampleChecks) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'appliances');
    assert.ok(product, `Missing Ikonic Professional product: ${slug}`);
    assert.equal(product.subCategory, expectedSubCategory, `Unexpected subCategory on ${slug}`);
  }
});

test('all 13 explicitly requested fragrance products are removed while remaining brand items stay intact', async () => {
  const { BRANDS } = await import('../data/catalog');

  const removedNames = [
    'Aventus Millésime Eau de Parfum',
    'Paco Rabanne Ultraviolet Man EDT',
    'Armaf Legasi Eau De Parfum For Women',
    'Armaf Legasi Eau De Parfum For Men',
    'Armaf The Warrior Eau De Toilette For Men',
    'Armaf Tag Him Pour Homme EDT for Men',
    'Armaf Radical Eau De Parfum For Women',
    'Armaf Odyssey Homme Black EDP For Men',
    'Armaf High Street Eau De Parfum for Women',
    'Armaf Derby Club House Blue Eau De Toilette',
    'Armaf Niche Bucephalus-XI EDP for Men',
    'Pleasures Summer Bouquet EDP (Vintage) (100 ml)',
    'Polo Red Rush EDT Vial 1.2 ml',
  ];

  const removedSlugs = [
    'creed-aventus-millesime-edp',
    'paco-rabanne-ultraviolet-man-edt-100ml',
    'armaf-legasi-eau-de-parfum-for-women-100ml',
    'armaf-legasi-eau-de-parfum-for-men-100ml',
    'armaf-the-warrior-eau-de-toilette-for-men-100ml',
    'armaf-tag-him-pour-homme-eau-de-toilette-for-men-100ml',
    'armaf-radical-eau-de-parfum-for-women-100ml',
    'armaf-odyssey-homme-black-eau-de-parfum-for-men-100ml',
    'armaf-high-street-eau-de-parfum-for-women-100ml',
    'armaf-derby-club-house-blue-eau-de-toilette-100ml',
    'armaf-niche-bucephalus-xi-eau-de-parfum-for-men-100ml',
    'pleasures-summer-bouquet-edp-vintage',
    'polo-red-rush-1-2ml-vial',
  ];

  for (const name of removedNames) {
    assert.equal(
      PRODUCTS.some((p) => p.name.toLowerCase() === name.toLowerCase()),
      false,
      `Removed product name still present: ${name}`
    );
  }

  for (const slug of removedSlugs) {
    assert.equal(
      PRODUCTS.some((p) => p.slug === slug),
      false,
      `Removed product slug still present: ${slug}`
    );
  }

  // Full-size Polo Red Rush EDT (75 ml) must stay in the catalog
  const fullSizePoloRedRush = PRODUCTS.find((p) => p.slug === 'polo-red-rush-edt');
  assert.ok(fullSizePoloRedRush, 'Full-size Polo Red Rush EDT (75 ml) must remain intact');

  // Remaining brand counts and registered brand entries stay accurate
  assert.equal(filterProducts(PRODUCTS, { category: 'all', brand: 'Creed' }).length, 3);
  assert.equal(filterProducts(PRODUCTS, { category: 'all', brand: 'Paco Rabanne' }).length, 6);
  assert.equal(filterProducts(PRODUCTS, { category: 'all', brand: 'Armaf' }).length, 12);
  assert.equal(filterProducts(PRODUCTS, { category: 'all', brand: 'Estee Lauder' }).length, 10);
  assert.equal(filterProducts(PRODUCTS, { category: 'all', brand: 'Ralph Lauren' }).length, 26);
  for (const brandName of ['Creed', 'Paco Rabanne', 'Armaf', 'Estee Lauder', 'Ralph Lauren']) {
    assert.ok(BRANDS.some((b) => b.name === brandName), `Missing BRANDS entry for ${brandName}`);
  }
});

test('per-user order and booking isolation prevents cross-account and logged-out data leaks', async () => {
  const {
    getUserScopedStorageKey,
    LEGACY_SHARED_USER_STORAGE_KEYS,
    selectUserOnlyBookings,
    selectUserOnlyOrders,
  } = await import('./storeLogic');

  assert.deepEqual(LEGACY_SHARED_USER_STORAGE_KEYS, ['bf_orders', 'bf_order_meta', 'bf_bookings']);
  assert.equal(getUserScopedStorageKey('bf_orders', null), null);
  assert.equal(getUserScopedStorageKey('bf_orders', '   '), null);
  assert.equal(getUserScopedStorageKey('bf_orders', 'uid-alpha'), 'bf_orders::uid-alpha');

  const baseOrder = SEEDED_ORDERS[0];
  const orderUserA = {
    ...baseOrder,
    uid: 'user-a',
    orderNumber: 'BF-100001',
    placedAt: '2026-12-01T10:00:00Z',
    customerName: 'User Alpha',
    email: 'alpha@example.in',
  };
  const orderUserALocalNewer = {
    ...baseOrder,
    uid: 'user-a',
    orderNumber: 'BF-100003',
    placedAt: '2026-12-02T11:00:00Z',
    customerName: 'User Alpha',
    email: 'alpha@example.in',
  };
  const orderUserB = {
    ...baseOrder,
    uid: 'user-b',
    orderNumber: 'BF-100002',
    placedAt: '2026-12-03T12:00:00Z',
    customerName: 'User Beta',
    email: 'beta@example.in',
  };
  const legacyOrderWithoutUid = {
    ...baseOrder,
    uid: undefined,
    orderNumber: 'LK-204518',
  };

  // Logged-out or unresolved auth state must never surface any orders
  assert.deepEqual(
    selectUserOnlyOrders({
      authReady: false,
      authUserUid: 'user-a',
      cloudOrders: [orderUserA],
      localOrders: [orderUserALocalNewer],
    }),
    []
  );
  assert.deepEqual(
    selectUserOnlyOrders({
      authReady: true,
      authUserUid: null,
      cloudOrders: [orderUserA],
      localOrders: [orderUserB, legacyOrderWithoutUid],
    }),
    []
  );

  // User A sees strictly User A orders (excluding User B and legacy UID-less seeded orders), sorted newest first with overrides applied
  const userAVisible = selectUserOnlyOrders({
    authReady: true,
    authUserUid: 'user-a',
    cloudOrders: [orderUserA, orderUserB],
    localOrders: [orderUserALocalNewer, orderUserB, legacyOrderWithoutUid],
    orderOverrides: {
      'BF-100001': { status: 'Delivered' },
      'BF-100002': { status: 'Delivered' },
    },
  });
  assert.equal(userAVisible.length, 2);
  assert.deepEqual(
    userAVisible.map((o) => o.orderNumber),
    ['BF-100003', 'BF-100001']
  );
  assert.equal(userAVisible[1].status, 'Delivered');

  // User B sees strictly User B orders and never User A orders
  const userBVisible = selectUserOnlyOrders({
    authReady: true,
    authUserUid: 'user-b',
    cloudOrders: [orderUserA, orderUserB],
    localOrders: [orderUserALocalNewer, legacyOrderWithoutUid],
  });
  assert.equal(userBVisible.length, 1);
  assert.equal(userBVisible[0].orderNumber, 'BF-100002');

  // lookupOrder with authUserUid rejects logged-out queries, UID mismatches, and UID-less records
  const mixedPool = [orderUserA, orderUserB, legacyOrderWithoutUid];
  assert.equal(lookupOrder(mixedPool, 'BF-100001', null), null);
  assert.equal(lookupOrder(mixedPool, 'BF-100001', 'user-b'), null);
  assert.equal(lookupOrder(mixedPool, 'LK-204518', 'user-a'), null);
  assert.equal(lookupOrder(mixedPool, 'bf-100001', 'user-a')?.customerName, 'User Alpha');

  // Bookings isolation follows the same strict uid rule
  const bookingA = {
    id: 'APT-10001',
    uid: 'user-a',
    serviceId: 'srv-1',
    serviceName: 'Skin Diagnostics',
    storeId: 'store-bom',
    storeName: 'Bandra Flagship',
    date: '2026-12-10',
    timeSlot: '11:00 AM',
    customerName: 'User Alpha',
    email: 'alpha@example.in',
    phoneNumber: '+919876543210',
    notes: '',
    status: 'Confirmed' as const,
    createdAt: '2026-12-01T10:00:00Z',
  };
  const bookingB = { ...bookingA, id: 'APT-10002', uid: 'user-b', customerName: 'User Beta' };
  const bookingNoUid = { ...bookingA, id: 'APT-10003', uid: undefined };

  assert.deepEqual(
    selectUserOnlyBookings({
      authReady: true,
      authUserUid: null,
      cloudBookings: [bookingA],
      localBookings: [bookingB],
    }),
    []
  );
  const bookingsForB = selectUserOnlyBookings({
    authReady: true,
    authUserUid: 'user-b',
    cloudBookings: [bookingA, bookingB],
    localBookings: [bookingNoUid],
  });
  assert.equal(bookingsForB.length, 1);
  assert.equal(bookingsForB[0].id, 'APT-10002');
});

test('all 37 Alan Truman appliances import cleanly into Appliances and auto-select Appliances department', async () => {
  const { BRANDS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const brandRecord = BRANDS.find((b) => b.name === 'Alan Truman');
  assert.ok(brandRecord, 'Missing BRANDS record for Alan Truman');
  assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], 'Missing logo registry entry for alan-truman');
  assert.equal(
    resolveBrandAutoDepartment(PRODUCTS, 'Alan Truman'),
    'appliances',
    'Alan Truman must auto-select Appliances department'
  );

  const matches = filterProducts(PRODUCTS, { category: 'all', brand: 'Alan Truman' });
  assert.equal(matches.length, 37);
  assert.ok(matches.every((p) => p.category === 'appliances'), 'All Alan Truman products must belong to Appliances');
  assert.ok(matches.every((p) => Boolean(p.imageUrl?.startsWith('https://media.beautiful.in/'))));
  assert.ok(
    matches.every(
      (p) => !/#html-body|<style|<[^>]+>|&lt;|View\s+All\s+Alan|Beautiful/i.test(p.description)
    ),
    'Alan Truman descriptions must be clean and free of HTML/CSS/boilerplate'
  );
  assert.ok(matches.every((p) => p.mrp === null || p.mrp > p.price), 'MRP must exceed price');
  assert.ok(matches.every((p) => p.keyIngredients.length >= 3), 'Every appliance must list key specs');

  const sampleChecks: Array<[string, string]> = [
    ['alan-truman-volumo-hair-styler-45-mm', 'Hair Styling Tools'],
    ['alan-truman-the-blow-brush-oh-so-gold', 'Hair Styling Tools'],
    ['alan-truman-force-7799-1800w-super-powerful-ac-motor-hair-dryer-with-large-diffuser-jade-green', 'Hair Styling Tools'],
    ['alan-truman-airflow-curl-n-straight', 'Hair Styling Tools'],
    ['alan-truman-the-waver-all-gold', 'Hair Styling Tools'],
    ['alan-truman-no-more-split-ends-automatic-split-end-trimmer', 'Grooming & Trimmers'],
    ['alan-truman-nt-100-nose-trimmer', 'Grooming & Trimmers'],
  ];

  for (const [slug, expectedSubCategory] of sampleChecks) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'appliances');
    assert.ok(product, `Missing Alan Truman product: ${slug}`);
    assert.equal(product.subCategory, expectedSubCategory, `Unexpected subCategory on ${slug}`);
  }
});

test("all 149 L'Oréal Professionnel Hair products import cleanly without HTML boilerplate or duplicates", async () => {
  const { BRANDS, CATEGORIES } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const brandRecord = BRANDS.find((b) => b.name === "L'Oréal Professionnel");
  assert.ok(brandRecord, "Missing BRANDS record for L'Oréal Professionnel");
  assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], 'Missing logo registry entry for loreal-professionnel');
  assert.equal(
    resolveBrandAutoDepartment(PRODUCTS, "L'Oréal Professionnel"),
    'hair',
    "L'Oréal Professionnel must auto-select Hair department"
  );

  const hairCategory = CATEGORIES.find((c) => c.id === 'hair');
  assert.ok(hairCategory);
  const allowedSubs = new Set(hairCategory.subCategories);

  const matches = filterProducts(PRODUCTS, { category: 'all', brand: "L'Oréal Professionnel" });
  assert.equal(matches.length, 149);
  assert.ok(matches.every((p) => p.category === 'hair'), "All L'Oréal Professionnel products must belong to Hair");
  assert.ok(matches.every((p) => allowedSubs.has(p.subCategory)), "Unexpected Hair subCategory on L'Oréal Professionnel");
  assert.ok(
    matches.every(
      (p) => !/#html-body|<style|<[^>]+>|&lt;|Beautiful\.in|Country of Manufacturer|View All/i.test(p.description)
    ),
    "L'Oréal Professionnel descriptions must be clean and free of HTML/CSS/boilerplate"
  );
  assert.ok(matches.every((p) => p.price > 0 && (p.mrp === null || p.mrp > p.price)), 'MRP must exceed price when set');
  assert.ok(matches.every((p) => !p.imageUrl || p.imageUrl.startsWith('https://media.beautiful.in/')));

  const sampleChecks: Array<[string, string, number?]> = [
    ['loreal-professionnel-vitamino-color-duo', 'Shampoo & Bond Care'],
    ['l-oreal-professionnel-tecni-art-flex-blowdry-150ml', 'Styling'],
    ['l-oreal-professionnel-absolut-repair-molecular-shampoo-300-ml', 'Shampoo & Bond Care'],
    ['l-oreal-professionnel-curl-expression-intense-moisturizing-and-hydrating-mask-250ml', 'Masks & Treatments'],
    ['l-oreal-professionnel-scalp-advanced-anti-gras-oiliness-2-in-1-clay-250-ml', 'Masks & Treatments'],
    ['loreal-professionnel-inoa-natural-basic-hair-color', 'Colour & Beard', 10],
    ['loreal-professionnel-majirel-cool-cover-ash-hair-color', 'Colour & Beard', 7],
    ['lor_pro-inoa-dev-20vol-1000ml', 'Colour & Beard'],
  ];

  for (const [slug, expectedSub, minVariants] of sampleChecks) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'hair');
    assert.ok(product, `Missing L'Oréal Professionnel product: ${slug}`);
    assert.equal(product.subCategory, expectedSub, `Unexpected subCategory on ${slug}`);
    if (minVariants) {
      assert.ok(product.variants.length >= minVariants, `Expected ${minVariants}+ shades on ${slug}`);
    }
  }
});

test('all 83 Wella Professionals Hair products import cleanly without HTML boilerplate or duplicates', async () => {
  const { BRANDS, CATEGORIES } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const brandRecord = BRANDS.find((b) => b.name === 'Wella Professionals');
  assert.ok(brandRecord, 'Missing BRANDS record for Wella Professionals');
  assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], 'Missing logo registry entry for wella-professionals');
  assert.equal(
    resolveBrandAutoDepartment(PRODUCTS, 'Wella Professionals'),
    'hair',
    'Wella Professionals must auto-select Hair department'
  );

  const hairCategory = CATEGORIES.find((c) => c.id === 'hair');
  assert.ok(hairCategory);
  const allowedSubs = new Set(hairCategory.subCategories);

  const matches = filterProducts(PRODUCTS, { category: 'all', brand: 'Wella Professionals' });
  assert.equal(matches.length, 83);
  assert.ok(matches.every((p) => p.category === 'hair'), 'All Wella Professionals products must belong to Hair');
  assert.ok(matches.every((p) => allowedSubs.has(p.subCategory)), 'Unexpected Hair subCategory on Wella Professionals');
  assert.ok(
    matches.every(
      (p) =>
        !/^[\s.•:\-–]/.test(p.description) &&
        !/#html-body|<style|<[^>]+>|&lt;|Beautiful\.in|COVID|WELEDA|Allergy Alert/i.test(p.description)
    ),
    'Wella Professionals descriptions must be clean and free of HTML/CSS/boilerplate'
  );
  assert.ok(matches.every((p) => p.price > 0 && (p.mrp === null || p.mrp > p.price)), 'MRP must exceed price when set');
  assert.ok(
    matches.every(
      (p) => Boolean(p.imageUrl?.startsWith('https://media.beautiful.in/') || p.imageUrl?.startsWith('https://cdn.shopify.com/'))
    )
  );

  const sampleChecks: Array<[string, string]> = [
    ['wella-professionals-ultimate-smooth-shampoo-for-unisex-1000ml', 'Shampoo & Bond Care'],
    ['wella-professionals-untime-repair-miracle-hair-oil-95ml', 'Masks & Treatments'],
    ['wella-professional-ultimate-smooth-miracle-oil-hair-serum-100-ml', 'Styling'],
    ['wella-professionals-invigo-nutri-enrich-deep-nourishing-mask-150-ml', 'Masks & Treatments'],
    ['wella-professionals-elements-renewing-shampoo-250-ml', 'Shampoo & Bond Care'],
    ['wella-professionals-colormotion-structure-mask-150-ml', 'Masks & Treatments'],
    ['wella-professionals-eimi-dry-me-dry-shampoo-180-ml', 'Styling'],
    ['welloxon-perfect-6-20-volume-developer-wella-professionals-1000-ml', 'Colour & Beard'],
    ['wella-professionals-koleston-special-blonde-12-22-special-blonde-matte-intensive-hair-color-60g', 'Colour & Beard'],
    ['wella-blondorplex-powder-lightener-9-400g', 'Colour & Beard'],
    ['wella_pro-multi_blonde', 'Colour & Beard'],
  ];

  for (const [slug, expectedSub] of sampleChecks) {
    const product = PRODUCTS.find((p) => p.slug === slug && p.category === 'hair');
    assert.ok(product, `Missing Wella Professionals product: ${slug}`);
    assert.equal(product.subCategory, expectedSub, `Unexpected subCategory on ${slug}`);
  }
});

test('all 100 net-new Mom & Baby products import cleanly without HTML boilerplate, duplicates, or adult noise and auto-select Mom & Baby', async () => {
  const { BRANDS, CATEGORIES } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  const momBabyCat = CATEGORIES.find((c) => c.id === 'mom-baby');
  assert.ok(momBabyCat);
  const allowedSubs = new Set(momBabyCat.subCategories);

  const importedItems = PRODUCTS.filter((p) => {
    const numId = Number(p.id.replace('bf-', ''));
    return numId >= 1483 && numId <= 1582 && p.id !== 'bf-1503' && p.id !== 'bf-1523';
  });
  assert.equal(importedItems.length, 98);
  assert.ok(importedItems.every((p) => p.category === 'mom-baby'));
  assert.ok(importedItems.every((p) => allowedSubs.has(p.subCategory)));
  assert.ok(
    importedItems.every((p) => Boolean(p.imageUrl?.startsWith('https://media.beautiful.in/')))
  );
  assert.ok(
    importedItems.every((p) => p.price > 0 && (p.mrp === null || p.mrp > p.price)),
    'Every imported Mom & Baby product must have positive price and valid MRP'
  );
  assert.ok(
    importedItems.every(
      (p) =>
        !/#html-body|<style|<[^>]+>|&lt;|&amp;|Beautiful\.in|About this|Highlights\.|Disnep|Shimmer and Shine|Seamed|Flouride|hydrolized|\uFFFD|Õ/i.test(
          `${p.name} ${p.description}`
        )
    ),
    'Mom & Baby titles and descriptions must be clean and free of HTML/boilerplate/typos'
  );

  const autoDeptBrands: Record<string, number> = {
    'SebaMed Baby': 25,
    'Suave Kids': 22,
    "Johnson's Baby": 7,
    Mamaearth: 7,
    Mustela: 3,
    Sudocrem: 3,
    Pigeon: 3,
    'Banana Boat': 2,
    "Palmer's": 2,
    Desitin: 1,
    Nivea: 1,
    Vaseline: 1,
    'Aveeno Baby': 26,
    'Cetaphil Baby': 14,
    Chicco: 29,
    'Dove Baby': 9,
    Mothercare: 9,
  };

  for (const [brandName, expectedCount] of Object.entries(autoDeptBrands)) {
    const matches = filterProducts(PRODUCTS, { category: 'all', brand: brandName });
    assert.equal(matches.length, expectedCount, `Unexpected catalog count for ${brandName}`);
    assert.ok(matches.every((p) => p.category === 'mom-baby'));
    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, brandName),
      'mom-baby',
      `${brandName} must auto-select mom-baby department`
    );
    const brandRecord = BRANDS.find((b) => b.name === brandName);
    assert.ok(brandRecord, `Missing BRANDS record for ${brandName}`);
    assert.ok(
      BRAND_LOGO_REGISTRY[brandRecord.id],
      `Missing BRAND_LOGO_REGISTRY entry for ${brandName}`
    );
  }

  // Unique slugs and IDs across the entire catalog
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, PRODUCTS.length);

  // Spot check key items across subcategories
  const sampleChecks: Array<[string, string]> = [
    ['sebamed-baby-wash-extra-soft-200-ml', 'Baby Wash'],
    ['sebamed-baby-lotion-400-ml', 'Baby Lotions'],
    ['sebamed-baby-rash-cream-100-ml', 'Gentle Care'],
    ['suave-kids-disnep-encanto-3in1-magical-berry-828-ml', 'Baby Wash'],
    ['suave-kids-berry-awesome-detangler-spray-295-ml', 'Gentle Care'],
    ['sudocrem-antiseptic-healing-cream-125-g', 'Gentle Care'],
    ['mustela-hydra-baby-facial-cream-40ml', 'Baby Lotions'],
    ['palmer-s-cocoa-butter-formula-with-vitamin-e-tummy-butter-for-stretch-marks-125g', 'Baby Lotions'],
    ['cerave-baby-healing-ointment-85-g', 'Gentle Care'],
    ['mothercare-all-we-know-baby-top-to-toe-wash-300ml', 'Baby Wash'],
  ];
  for (const [slug, expectedSub] of sampleChecks) {
    const item = PRODUCTS.find((p) => p.slug === slug && p.category === 'mom-baby');
    assert.ok(item, `Missing Mom & Baby item ${slug}`);
    assert.equal(item.subCategory, expectedSub, `Unexpected subCategory on ${slug}`);
  }
});

test('all 19 Tigi Bed Head Hair products exist with clean metadata and auto-select Hair department', async () => {
  const { BRANDS, CATEGORIES, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  const hairCat = CATEGORIES.find((c) => c.id === 'hair');
  assert.ok(hairCat);
  const allowedSubs = new Set(hairCat.subCategories);

  const tigiItems = PRODUCTS.filter((p) => p.brand === 'Tigi Bed Head');
  assert.equal(tigiItems.length, 19);
  assert.ok(tigiItems.every((p) => p.category === 'hair'));
  assert.ok(tigiItems.every((p) => allowedSubs.has(p.subCategory)));
  assert.ok(
    tigiItems.every((p) => Boolean(p.imageUrl?.startsWith('https://media.beautiful.in/')))
  );
  assert.ok(
    tigiItems.every((p) => p.price > 0 && (p.mrp === null || p.mrp > p.price)),
    'Every Tigi Bed Head product must have positive price and valid MRP'
  );
  assert.ok(
    tigiItems.every((p) => p.variants.length > 0 && p.variants.every((v) => 'mrp' in v))
  );
  assert.ok(
    tigiItems.every(
      (p) =>
        !/#html-body|<style|<[^>]+>|&rsquo;|&ldquo;|&rdquo;|&amp;|&trade;|Resur Rection|Re Covery|Master piece|Pomegrante Extrate|mini Shampoo is 600 ml|Palm Kernal|volumious|Seal Salt/i.test(
          `${p.name} ${p.description}`
        )
    ),
    'Tigi Bed Head names and descriptions must be clean and free of HTML or source typos'
  );

  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Tigi Bed Head'), 'hair');
  const brandFiltered = filterProducts(PRODUCTS, { category: 'hair', brand: 'Tigi Bed Head' });
  assert.equal(brandFiltered.length, 19);

  const brandRecord = BRANDS.find((b) => b.name === 'Tigi Bed Head');
  assert.ok(brandRecord, 'Missing BRANDS record for Tigi Bed Head');
  assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], 'Missing BRAND_LOGO_REGISTRY entry for tigi-bed-head');

  const sampleChecks: Array<[string, string]> = [
    ['tigi-bed-head-hard-head-spray', 'Styling'],
    ['tigi-bed-head-manipulator-matte-hair-wax-paste-with-strong-hold-for-men-57-g', 'Styling'],
    ['tigi-bed-head-salty-not-sorry-epic-texturizing-salt-spray-100-ml', 'Styling'],
    ['tigi-bed-head-queen-for-a-day-thickening-hair-spray-311-ml', 'Styling'],
    ['tigi-bed-head-master-piece-extra-strong-hold-hair-spray-340-ml', 'Styling'],
    ['tigi-bed-head-colour-goddess-oil-infused-shampoo-400-ml', 'Shampoo & Bond Care'],
    ['tigi-bed-head-gimme-grip-texturizing-conditioning-jelly-600-ml', 'Shampoo & Bond Care'],
    ['tigi-bed-head-resur-rection-super-repair-shampoo-600-ml', 'Shampoo & Bond Care'],
    ['tigi-bed-head-down-n-dirty-clarifying-detox-shampoo-600-ml', 'Shampoo & Bond Care'],
  ];
  for (const [slug, expectedSub] of sampleChecks) {
    const item = PRODUCTS.find((p) => p.slug === slug && p.category === 'hair');
    assert.ok(item, `Missing Tigi Bed Head item ${slug}`);
    assert.equal(item.subCategory, expectedSub);
  }
});

test('groupBrandsAlphabetically and getBrandIndexKey organize all 108 brands cleanly into # and A-Z sections', async () => {
  const { BRANDS, PRODUCTS } = await import('../data/catalog');
  const {
    BRAND_INDEX_KEYS,
    filterDirectoryBrands,
    getBrandIndexKey,
    groupBrandsAlphabetically,
  } = await import('./storeLogic');

  assert.equal(BRAND_INDEX_KEYS[0], '#');
  assert.equal(BRAND_INDEX_KEYS.length, 27);
  assert.equal(getBrandIndexKey('4711'), '#');
  assert.equal(getBrandIndexKey("L'Oréal Professionnel"), 'L');
  assert.equal(getBrandIndexKey('Alan Truman'), 'A');
  assert.equal(getBrandIndexKey('Yves Saint Laurent'), 'Y');

  const groups = groupBrandsAlphabetically(BRANDS);
  assert.equal(groups[0].key, '#');
  assert.deepEqual(
    groups[0].brands.map((b) => b.name),
    ['4711']
  );

  const totalGrouped = groups.reduce((sum, g) => sum + g.brands.length, 0);
  assert.equal(totalGrouped, BRANDS.length);

  const lGroup = groups.find((g) => g.key === 'L');
  assert.ok(lGroup);
  assert.ok(lGroup.brands.some((b) => b.name === "L'Oréal Professionnel"));
  assert.ok(lGroup.brands.some((b) => b.name === 'La Roche-Posay'));

  const hairBrands = filterDirectoryBrands(BRANDS, PRODUCTS, {
    department: 'hair',
    query: 'tigi',
  });
  assert.equal(hairBrands.length, 1);
  assert.equal(hairBrands[0].name, 'Tigi Bed Head');
});

test('all 68 net-new CeraVe products (79 total) import cleanly across Makeup, Skin, Bath & Body, and Mom & Baby', async () => {
  const { BRANDS, CATEGORIES, CERAVE_IMPORT_PRODUCTS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(CERAVE_IMPORT_PRODUCTS.length, 68);
  const allCerave = PRODUCTS.filter((p) => p.brand === 'CeraVe');
  assert.equal(allCerave.length, 79);

  const allowedDepts = new Set(['makeup', 'skin', 'bath-body', 'mom-baby']);
  const catSubMap = new Map(CATEGORIES.map((c) => [c.id, new Set(c.subCategories)]));

  for (const item of allCerave) {
    assert.ok(allowedDepts.has(item.category), `Unexpected CeraVe department ${item.category} on ${item.slug}`);
    assert.ok(catSubMap.get(item.category)?.has(item.subCategory), `Invalid subCategory ${item.subCategory} on ${item.slug}`);
    assert.ok(item.imageUrl?.startsWith('https://'), `Missing live imageUrl on ${item.slug}`);
    assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
    assert.ok(item.variants.length > 0 && item.variants.every((v) => 'mrp' in v));
    assert.ok(
      !/#html-body|<style|<[^>]+>|&lt;|&gt;|&amp;|&rsquo;|Fragrancee|skins's/i.test(
        `${item.name} ${item.description}`
      ),
      `Unclean text or HTML artifact on ${item.slug}: ${item.name}`
    );
  }

  // Enriched bf-112 and newly imported items
  assert.ok(CERAVE_IMPORT_PRODUCTS.every((p) => Boolean(p.imageUrl?.startsWith('https://media.beautiful.in/'))));
  assert.ok(PRODUCTS.find((p) => p.id === 'bf-112')?.imageUrl?.startsWith('https://media.beautiful.in/'));

  // Auto-selection behavior across multi-department CeraVe catalog
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'CeraVe'), 'all');
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'CeraVe', 'skin'), 'skin');
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'CeraVe', 'bath-body'), 'bath-body');
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'CeraVe', 'mom-baby'), 'mom-baby');
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'CeraVe', 'makeup'), 'makeup');
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'CeraVe', 'hair'), 'all');

  assert.equal(filterProducts(PRODUCTS, { category: 'all', brand: 'CeraVe' }).length, 79);
  assert.equal(filterProducts(PRODUCTS, { category: 'skin', brand: 'CeraVe' }).length, 67);
  assert.equal(filterProducts(PRODUCTS, { category: 'bath-body', brand: 'CeraVe' }).length, 6);
  assert.equal(filterProducts(PRODUCTS, { category: 'mom-baby', brand: 'CeraVe' }).length, 4);
  assert.equal(filterProducts(PRODUCTS, { category: 'makeup', brand: 'CeraVe' }).length, 2);

  for (const dept of ['skin', 'bath-body', 'mom-baby', 'makeup'] as const) {
    const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: dept, query: 'cerave' });
    assert.equal(dirMatches.length, 1, `CeraVe should appear in Brands directory filter for ${dept}`);
    assert.equal(dirMatches[0].name, 'CeraVe');
  }

  const brandRecord = BRANDS.find((b) => b.name === 'CeraVe');
  assert.ok(brandRecord && BRAND_LOGO_REGISTRY[brandRecord.id]);

  const sampleChecks: Array<[string, string, string]> = [
    ['cerave-invisible-protection-technology-dermatologist', 'skin', 'Sun Care'],
    ['cerave-hydrating-facial-toner-200ml', 'skin', 'Toners'],
    ['resurfacing-retinol-serum-with-ceramides-niacinamide-30ml', 'skin', 'Serums & Essence'],
    ['cerave-acne-control-face-cleanser-473ml', 'skin', 'Cleansers'],
    ['cerave-hydrating-body-wash-296ml', 'bath-body', 'Body Wash'],
    ['cerave-therapeutic-hand-cream-85g', 'bath-body', 'Body Lotions'],
    ['cerave-baby-moisturizing-cream-226g', 'mom-baby', 'Baby Lotions'],
    ['cerave-healing-ointment-85-g', 'mom-baby', 'Gentle Care'],
    ['cerave-hydrating-cream-to-foam-cleanser-removes-makeup-87ml', 'makeup', 'Face'],
  ];
  for (const [slug, cat, sub] of sampleChecks) {
    const found = PRODUCTS.find((p) => p.slug === slug);
    assert.ok(found, `Missing sample CeraVe product ${slug}`);
    assert.equal(found.category, cat);
    assert.equal(found.subCategory, sub);
  }
});

test('all 4 Sally Hansen Airbrush Legs products import cleanly into Makeup and auto-select Makeup', async () => {
  const { BRANDS, CATEGORIES, PRODUCTS, SALLY_HANSEN_PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(SALLY_HANSEN_PRODUCTS.length, 4);
  const sallyItems = PRODUCTS.filter((p) => p.brand === 'Sally Hansen');
  assert.equal(sallyItems.length, 4);

  const makeupCat = CATEGORIES.find((c) => c.id === 'makeup');
  assert.ok(makeupCat);
  const allowedSubs = new Set(makeupCat.subCategories);

  for (const item of sallyItems) {
    assert.equal(item.category, 'makeup');
    assert.ok(allowedSubs.has(item.subCategory));
    assert.ok(item.imageUrl?.startsWith('https://media.beautiful.in/'));
    assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price));
    assert.ok(item.variants.length > 0 && Boolean(item.variants[0]?.swatchHex));
    assert.ok(!/<[^>]+>|<!--|&amp;|&nbsp;/i.test(`${item.name} ${item.description}`));
  }

  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Sally Hansen'), 'makeup');
  assert.equal(filterProducts(PRODUCTS, { category: 'makeup', brand: 'Sally Hansen' }).length, 4);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'makeup', query: 'sally' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Sally Hansen');
  assert.equal(BRAND_LOGO_REGISTRY['sally-hansen']?.logoUrl, '/assets/brand-logos/sally-hansen.png');
});

test('selectCuratedEditProducts auto-sets 6 diverse photogenic products for Weekly Deals, Must-Haves, and Luxury Edit', async () => {
  const { PRODUCTS } = await import('../data/catalog');
  const { isPhotogenicCuratedCandidate, selectCuratedEditProducts } = await import('./storeLogic');

  const sampleDate = new Date('2026-12-05T10:00:00Z');

  for (const tab of ['deals', 'bestsellers', 'luxury'] as const) {
    const picked = selectCuratedEditProducts(PRODUCTS, tab, { limit: 6, date: sampleDate });
    assert.equal(picked.length, 6, `${tab} must return 6 auto-curated products`);

    const uniqueBrands = new Set(picked.map((p) => p.brand.toLowerCase()));
    assert.equal(uniqueBrands.size, 6, `${tab} should feature 6 distinct brands`);

    const uniqueCategories = new Set(picked.map((p) => p.category));
    assert.ok(uniqueCategories.size >= 4, `${tab} should span at least 4 departments (got ${uniqueCategories.size})`);

    for (const p of picked) {
      assert.ok(isPhotogenicCuratedCandidate(p), `${tab} selected non-photogenic item ${p.id}`);
      assert.ok(Boolean(p.imageUrl), `${tab} item ${p.id} must have an imageUrl`);
      assert.notEqual(p.id, 'bf-21', 'Should exclude oat-chart infographic product bf-21');
      if (tab === 'deals') {
        assert.ok(p.mrp && p.mrp > p.price, `Weekly deal ${p.id} must have active discount`);
      }
      if (tab === 'luxury') {
        assert.ok(p.tag === 'Luxury' || p.price >= 3000, `Luxury edit ${p.id} must be prestige tier`);
      }
    }

    // Shuffle / rotation produces a refreshed lineup while maintaining constraints
    const shuffled = selectCuratedEditProducts(PRODUCTS, tab, {
      limit: 6,
      date: sampleDate,
      rotationOffset: 1,
    });
    assert.equal(shuffled.length, 6);
    assert.notDeepEqual(
      shuffled.map((p) => p.id),
      picked.map((p) => p.id),
      `Shuffling ${tab} should rotate auto-selected products`
    );
  }
});

test('linked /api/orders/notify webhook validation, trusted origins, and payload formatting block unsafe targets', async () => {
  const {
    DEFAULT_LINKED_ORDER_NOTIFY_URL,
    buildRemoteOrderNotifyBody,
    isSafeHttpsWebhookUrl,
    isTrustedNotificationOrigin,
  } = await import('./storeLogic');

  assert.equal(
    DEFAULT_LINKED_ORDER_NOTIFY_URL,
    'https://ais-dev-m74s7pmzbjtzijkkao2zb3-175090436975.asia-east1.run.app/api/orders/notify'
  );
  assert.equal(isSafeHttpsWebhookUrl(DEFAULT_LINKED_ORDER_NOTIFY_URL), true);

  // Reject unsafe protocols, credentials, loopback, and private/metadata IPs
  assert.equal(
    isSafeHttpsWebhookUrl(
      'http://ais-dev-m74s7pmzbjtzijkkao2zb3-175090436975.asia-east1.run.app/api/orders/notify'
    ),
    false
  );
  assert.equal(isSafeHttpsWebhookUrl('https://localhost:3000/api/orders/notify'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://127.0.0.1/api/orders/notify'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://10.0.0.5/api/orders/notify'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://192.168.1.10/api/orders/notify'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://172.16.0.4/api/orders/notify'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://user:pass@example.com/api/orders/notify'), false);

  // Scoped origin allowlist checks
  assert.equal(isTrustedNotificationOrigin('http://localhost:3000'), true);
  assert.equal(isTrustedNotificationOrigin('https://kcrossindia.store'), true);
  assert.equal(
    isTrustedNotificationOrigin(
      'https://ais-dev-m74s7pmzbjtzijkkao2zb3-175090436975.asia-east1.run.app'
    ),
    true
  );
  assert.equal(isTrustedNotificationOrigin('https://evil-phishing.example.com'), false);

  const remoteBody = buildRemoteOrderNotifyBody({
    order: SEEDED_ORDERS[0],
    notificationId: 'NTF-LK-204518-TEST',
    sentAt: '2026-12-07T08:00:00.000Z',
    targetStatus: 'In Transit',
  });
  assert.equal(remoteBody.notificationId, 'NTF-LK-204518-TEST');
  assert.equal(remoteBody.orderNumber, 'LK-204518');
  assert.equal(remoteBody.stage, 'Shipped');
  assert.equal(remoteBody.status, 'In Transit');
  assert.equal(remoteBody.recipientEmail, 'ananya.d@example.in');
  assert.equal(remoteBody.customerName, SEEDED_ORDERS[0].customerName);
  assert.equal(remoteBody.total, SEEDED_ORDERS[0].total);
  assert.equal(remoteBody.paymentMethod, SEEDED_ORDERS[0].paymentMethod);
  assert.ok(remoteBody.itemsSummary.length > 0);
  assert.ok(remoteBody.text.includes('LK-204518'));
  assert.equal(remoteBody.sentAt, '2026-12-07T08:00:00.000Z');

  const {
    collectOrderNotifyTargets,
    DEFAULT_WORKERS_ORDER_NOTIFY_URL,
    sanitizeStoreSyncBackup,
  } = await import('./storeLogic');
  const merged = collectOrderNotifyTargets(
    `https://kcross-india-store.kcross-net.workers.dev/, ${DEFAULT_LINKED_ORDER_NOTIFY_URL}, https://localhost:9999/bad`
  );
  assert.deepEqual(merged, [
    DEFAULT_WORKERS_ORDER_NOTIFY_URL,
    DEFAULT_LINKED_ORDER_NOTIFY_URL,
    'https://kcross-india-store.kcross-net.workers.dev/',
  ]);

  // Verify Workers origin is also trusted
  assert.equal(
    isTrustedNotificationOrigin('https://kcross-india-store.kcross-net.workers.dev'),
    true
  );

  // Verify backup JSON parser strips raw apiKey and rejects unsafe URLs
  const sanitized = sanitizeStoreSyncBackup({
    products: [],
    priceLogs: [],
    inventoryMovements: [],
    customers: [],
    orders: [],
    connection: {
      storeName: 'kcross india store',
      tagline: 'India Beauty Commerce',
      domain: 'https://kcross-india-store.kcross-net.workers.dev',
      backupBackendUrl: 'http://127.0.0.1:8080/unsafe',
      currency: 'INR',
      apiKey: 'sample_placeholder_token_not_returned',
      webhookUrl: 'https://kcross-india-store.kcross-net.workers.dev/api/orders/notify',
      webhookEnabled: true,
      autoSyncStorefront: true,
      lastSyncAt: '2026-12-07T08:28:23.299Z',
      syncStatus: 'connected',
    },
    webhookLogs: [
      {
        id: 'wh_96272744',
        event: 'backup.restored',
        payloadSummary: 'Restored backup snapshot (0 products, 0 orders, 0 customers)',
        status: 'delivered',
        statusCode: 200,
        createdAt: '2026-12-07T08:28:23.299Z',
      },
    ],
  });
  assert.ok(sanitized);
  assert.equal(sanitized.connection.storeName, 'kcross india store');
  assert.equal(sanitized.connection.domain, 'https://kcross-india-store.kcross-net.workers.dev');
  assert.equal(sanitized.connection.webhookUrl, DEFAULT_WORKERS_ORDER_NOTIFY_URL);
  assert.equal(sanitized.connection.backupBackendUrl, '');
  assert.equal(sanitized.connection.apiKeyConfigured, true);
  assert.equal('apiKey' in sanitized.connection, false);
  assert.equal(sanitized.connection.syncStatus, 'connected');
  assert.equal(sanitized.webhookLogs.length, 1);
  assert.equal(sanitized.webhookLogs[0].event, 'backup.restored');

  assert.equal(sanitizeStoreSyncBackup({ products: [] }), null);
});

test('buildCommerceBackendOrderPayload maps orders cleanly to shopifying commerce backend contract', async () => {
  const {
    buildCommerceBackendOrderPayload,
    DEFAULT_COMMERCE_BACKEND_ORDERS_URL,
    isSafeHttpsWebhookUrl,
    isTrustedNotificationOrigin,
  } = await import('./storeLogic');

  assert.equal(
    DEFAULT_COMMERCE_BACKEND_ORDERS_URL,
    'https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders'
  );
  assert.equal(isSafeHttpsWebhookUrl(DEFAULT_COMMERCE_BACKEND_ORDERS_URL), true);
  assert.equal(
    isTrustedNotificationOrigin('https://shopifying-commerce-backend.kcross-net.workers.dev'),
    true
  );

  const payload = buildCommerceBackendOrderPayload(SEEDED_ORDERS[0], 'cust_uid_123');
  assert.equal(payload.user_id, 'cust_uid_123');
  assert.equal(payload.orderNumber, SEEDED_ORDERS[0].orderNumber);
  assert.equal(payload.total, SEEDED_ORDERS[0].total);
  assert.equal(payload.status, 'new');
  assert.equal(payload.currency, 'INR');
  assert.equal(payload.items.length, SEEDED_ORDERS[0].items.length);
  assert.equal(payload.items[0].sku, SEEDED_ORDERS[0].items[0].productId);
  assert.equal(payload.shippingAddress.pinCode, SEEDED_ORDERS[0].pinCode);
});

test('extractGeminiPromptText and buildBeautyAdvisorPrompt handle prompt and REST contents shapes cleanly', async () => {
  const {
    buildBeautyAdvisorPrompt,
    extractGeminiPromptText,
    GEMINI_ACTIVE_TEXT_MODEL,
  } = await import('./storeLogic');

  assert.equal(GEMINI_ACTIVE_TEXT_MODEL, 'gemini-4-hydrogen');
  assert.equal(extractGeminiPromptText({ prompt: '  Explain how AI works in a few words  ' }), 'Explain how AI works in a few words');
  assert.equal(
    extractGeminiPromptText({
      contents: [{ parts: [{ text: 'Morning or night routine?' }] }],
    }),
    'Morning or night routine?'
  );
  assert.equal(extractGeminiPromptText({ contents: [] }), '');
  assert.equal(extractGeminiPromptText(null), '');

  const built = buildBeautyAdvisorPrompt('Can I layer this with vitamin C?', {
    brand: 'CeraVe',
    name: 'Moisturising Cream',
    subCategory: 'Moisturizers',
    keyIngredients: ['Ceramides NP', 'Hyaluronic Acid'],
    howToUse: 'Apply liberally to face and body.',
  });
  assert.ok(built.prompt.includes('CeraVe Moisturising Cream'));
  assert.ok(built.prompt.includes('Ceramides NP, Hyaluronic Acid'));
  assert.ok(built.prompt.includes('Can I layer this with vitamin C?'));
  assert.ok(built.systemInstruction.includes('kcross india store'));
});

test('normalizeCommerceBackendOrdersUrl appends /api/orders to base worker URL and rejects unsafe URLs', async () => {
  const { normalizeCommerceBackendOrdersUrl } = await import('./storeLogic');

  assert.equal(
    normalizeCommerceBackendOrdersUrl('https://shopifying-commerce-backend.kcross-net.workers.dev'),
    'https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders'
  );
  assert.equal(
    normalizeCommerceBackendOrdersUrl('https://shopifying-commerce-backend.kcross-net.workers.dev/'),
    'https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders'
  );
  assert.equal(
    normalizeCommerceBackendOrdersUrl('https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders'),
    'https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders'
  );
  assert.equal(
    normalizeCommerceBackendOrdersUrl(''),
    'https://shopifying-commerce-backend.kcross-net.workers.dev/api/orders'
  );
  assert.equal(normalizeCommerceBackendOrdersUrl('http://localhost:3000'), null);
});

test('resolveFirebaseConfig ignores placeholder/mismatched Secrets overrides and keeps provisioned applet database', async () => {
  const { mapEnvToRawFirebaseConfig, resolveFirebaseConfig } = await import('./firebaseConfig');

  const envMapped = mapEnvToRawFirebaseConfig({
    VITE_FIREBASE_API_KEY: '0',
    VITE_FIREBASE_AUTH_DOMAIN: '0',
    VITE_FIREBASE_APP_ID: '118196566563466857443',
    VITE_FIREBASE_MEASUREMENT_ID: 'https://accounts.google.com/o/oauth2/auth',
    VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'kcross-india-store',
  });

  const resolved = resolveFirebaseConfig(envMapped, {
    projectId: 'kcross-6b395',
    appId: '1:91177090203:web:b892b837dcb9b9953c1a3e',
    apiKey: 'AIzaSyBYozlmHRX1BM3WGh8tIyc50XGj0cJ_pyU',
    authDomain: 'kcross-6b395.firebaseapp.com',
    storageBucket: 'kcross-6b395.firebasestorage.app',
    messagingSenderId: '91177090203',
    measurementId: 'G-6MBL1ZWHLP',
    firestoreDatabaseId: 'ai-studio-testdb-00000000-0000-0000-0000-000000000000',
  });

  assert.equal(resolved.projectId, 'kcross-6b395');
  assert.equal(resolved.apiKey, 'AIzaSyBYozlmHRX1BM3WGh8tIyc50XGj0cJ_pyU');
  assert.equal(resolved.authDomain, 'kcross-6b395.firebaseapp.com');
  assert.equal(resolved.appId, '1:91177090203:web:b892b837dcb9b9953c1a3e');
  assert.equal(resolved.measurementId, 'G-6MBL1ZWHLP');
  assert.equal(
    resolved.firestoreDatabaseId,
    'ai-studio-testdb-00000000-0000-0000-0000-000000000000'
  );
});

test('sanitizeConfiguredApiKey rejects AI Studio and template placeholders and validateBookingForm accepts international E.164 numbers', async () => {
  const { sanitizeConfiguredApiKey, validateBookingForm } = await import('./storeLogic');

  assert.equal(sanitizeConfiguredApiKey(undefined), '');
  assert.equal(sanitizeConfiguredApiKey(''), '');
  assert.equal(sanitizeConfiguredApiKey('0'), '');
  assert.equal(sanitizeConfiguredApiKey('null'), '');
  assert.equal(sanitizeConfiguredApiKey('undefined'), '');
  assert.equal(sanitizeConfiguredApiKey('MY_GEMINI_API_KEY'), '');
  assert.equal(sanitizeConfiguredApiKey('YOUR_API_KEY'), '');
  assert.equal(sanitizeConfiguredApiKey('REPLACE_WITH_KEY'), '');
  assert.equal(sanitizeConfiguredApiKey('__AISTUDIO_GEMINI_API_KEY__'), '');
  assert.equal(sanitizeConfiguredApiKey('valid-sample-key-12345'), 'valid-sample-key-12345');

  const today = getLocalIsoDate(0);
  const intlBooking = validateBookingForm(
    {
      serviceId: 'srv-1',
      storeId: 'store-bom',
      date: today,
      timeSlot: '11:00 AM',
      customerName: 'Maya Lin',
      email: 'maya@example.com',
      phoneNumber: '+14155552671',
    },
    today
  );
  assert.deepEqual(intlBooking, {});
});

test('all 29 Biotop Professional Hair products import cleanly and auto-select Hair department', async () => {
  const { BIOTOP_PRODUCTS, BRANDS, CATEGORIES, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(BIOTOP_PRODUCTS.length, 29);
  const biotopItems = PRODUCTS.filter((p) => p.brand === 'Biotop Professional');
  assert.equal(biotopItems.length, 29);

  const hairCat = CATEGORIES.find((c) => c.id === 'hair');
  assert.ok(hairCat);
  const allowedSubs = new Set(hairCat.subCategories);

  for (const item of biotopItems) {
    assert.equal(item.category, 'hair');
    assert.ok(allowedSubs.has(item.subCategory), `Invalid Hair subCategory ${item.subCategory} on ${item.slug}`);
    assert.ok(item.imageUrl?.startsWith('https://media.beautiful.in/'), `Missing live CDN image on ${item.slug}`);
    assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
    assert.ok(item.variants.length > 0 && item.variants.every((v) => 'mrp' in v));
    assert.ok(
      !/#html-body|<style|<[^>]+>|&lt;|&gt;|&amp;|&rsquo;|&bull;/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean text or HTML entity detected on ${item.slug}`
    );
  }

  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Biotop Professional'), 'hair');
  assert.equal(filterProducts(PRODUCTS, { category: 'hair', brand: 'Biotop Professional' }).length, 29);
  assert.equal(filterProducts(PRODUCTS, { category: 'hair', subCategory: 'Styling', brand: 'Biotop Professional' }).length, 2);
  assert.equal(filterProducts(PRODUCTS, { category: 'hair', subCategory: 'Masks & Treatments', brand: 'Biotop Professional' }).length, 7);
  assert.equal(filterProducts(PRODUCTS, { category: 'hair', subCategory: 'Shampoo & Bond Care', brand: 'Biotop Professional' }).length, 20);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'hair', query: 'biotop' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Biotop Professional');
  assert.equal(BRAND_LOGO_REGISTRY['biotop-professional']?.logoUrl, '/assets/brand-logos/biotop-professional.svg');
});

test('all 14 net-new Jimmy Choo Fragrance products import cleanly and auto-select Fragrance department', async () => {
  const { BRANDS, CATEGORIES, JIMMY_CHOO_IMPORT_PRODUCTS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(JIMMY_CHOO_IMPORT_PRODUCTS.length, 14);
  const jcItems = PRODUCTS.filter((p) => p.brand === 'Jimmy Choo');
  assert.equal(jcItems.length, 17);

  const fragranceCat = CATEGORIES.find((c) => c.id === 'fragrance');
  assert.ok(fragranceCat);
  const allowedSubs = new Set(fragranceCat.subCategories);

  const uniqueSlugs = new Set(jcItems.map((p) => p.slug));
  assert.equal(uniqueSlugs.size, 17);

  for (const item of jcItems) {
    assert.equal(item.category, 'fragrance');
    assert.ok(
      allowedSubs.has(item.subCategory),
      `Invalid Fragrance subCategory ${item.subCategory} on ${item.slug}`
    );
    assert.ok(
      item.imageUrl?.startsWith('https://'),
      `Missing live HTTPS image on ${item.slug}`
    );
    assert.ok(
      item.price > 0 && (item.mrp === null || item.mrp > item.price),
      `Invalid price/mrp on ${item.slug}`
    );
    assert.ok(item.variants.length > 0 && item.variants.every((v) => 'mrp' in v));
    assert.ok(
      !/MRP Rs\.|Goldkrest|BACCAROSE|lrb\.fragkart|miniature Perfume does not come with sprayer|body spray for women|<[^>]+>|&nbsp;|&amp;/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean boilerplate or HTML entity detected on ${item.slug}`
    );
  }

  const manIce = jcItems.find((p) => p.id === 'bf-38');
  assert.equal(manIce?.variants.length, 2);
  const manIntense = jcItems.find((p) => p.id === 'bf-1704');
  assert.equal(manIntense?.variants.length, 2);

  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Jimmy Choo'), 'fragrance');
  assert.equal(filterProducts(PRODUCTS, { category: 'fragrance', brand: 'Jimmy Choo' }).length, 17);
  assert.equal(
    filterProducts(PRODUCTS, { category: 'fragrance', subCategory: 'Eau de Parfum', brand: 'Jimmy Choo' }).length,
    9
  );
  assert.equal(
    filterProducts(PRODUCTS, { category: 'fragrance', subCategory: 'Eau de Toilette', brand: 'Jimmy Choo' }).length,
    8
  );

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'fragrance', query: 'jimmy' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Jimmy Choo');
  assert.equal(BRAND_LOGO_REGISTRY['jimmy-choo']?.logoUrl, '/assets/brand-logos/jimmy-choo.svg');
});

test('all 63 net-new Sugar Cosmetics Makeup products (64 total) import cleanly and auto-select Makeup department', async () => {
  const { BRANDS, CATEGORIES, PRODUCTS, SUGAR_COSMETICS_PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(SUGAR_COSMETICS_PRODUCTS.length, 63);
  const sugarItems = PRODUCTS.filter((p) => p.brand === 'Sugar Cosmetics');
  assert.equal(sugarItems.length, 64);

  const makeupCat = CATEGORIES.find((c) => c.id === 'makeup');
  assert.ok(makeupCat);
  const allowedSubs = new Set(makeupCat.subCategories);

  const uniqueSlugs = new Set(sugarItems.map((p) => p.slug));
  assert.equal(uniqueSlugs.size, 64);

  for (const item of sugarItems) {
    assert.equal(item.category, 'makeup');
    assert.ok(
      allowedSubs.has(item.subCategory),
      `Invalid Makeup subCategory ${item.subCategory} on ${item.slug}`
    );
    assert.ok(
      item.imageUrl?.startsWith('https://media.beautiful.in/'),
      `Missing live Beautiful.in image on ${item.slug}`
    );
    assert.ok(
      item.price > 0 && (item.mrp === null || item.mrp > item.price),
      `Invalid price/mrp on ${item.slug}`
    );
    assert.ok(item.variants.length > 0 && item.variants.every((v) => 'mrp' in v));
    assert.ok(
      !/PrivacyPrivacy|Word to Clean|<[^>]+>|&nbsp;|&amp;|&gt;|&lt;/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean text or HTML entity detected on ${item.slug}`
    );
  }

  const lipCrayon = sugarItems.find((p) => p.id === 'bf-19');
  assert.ok(lipCrayon && lipCrayon.variants.length === 22);

  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Sugar Cosmetics'), 'makeup');
  assert.equal(filterProducts(PRODUCTS, { category: 'makeup', brand: 'Sugar Cosmetics' }).length, 64);
  assert.equal(filterProducts(PRODUCTS, { category: 'makeup', subCategory: 'Face', brand: 'Sugar Cosmetics' }).length, 33);
  assert.equal(filterProducts(PRODUCTS, { category: 'makeup', subCategory: 'Eyes', brand: 'Sugar Cosmetics' }).length, 17);
  assert.equal(filterProducts(PRODUCTS, { category: 'makeup', subCategory: 'Lips', brand: 'Sugar Cosmetics' }).length, 14);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'makeup', query: 'sugar' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Sugar Cosmetics');
  assert.equal(BRAND_LOGO_REGISTRY['sugar-cosmetics']?.logoUrl, '/assets/brand-logos/sugar-cosmetics.png');
});

test('all 27 Lattafa Fragrance products import cleanly and auto-select Fragrance department', async () => {
  const { BRANDS, CATEGORIES, LATTAFA_PRODUCTS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(LATTAFA_PRODUCTS.length, 27);
  const lattafaItems = PRODUCTS.filter((p) => p.brand === 'Lattafa');
  assert.equal(lattafaItems.length, 27);

  const fragranceCat = CATEGORIES.find((c) => c.id === 'fragrance');
  assert.ok(fragranceCat);
  const allowedSubs = new Set(fragranceCat.subCategories);

  const uniqueSlugs = new Set(lattafaItems.map((p) => p.slug));
  assert.equal(uniqueSlugs.size, 27);

  for (const item of lattafaItems) {
    assert.equal(item.category, 'fragrance');
    assert.equal(item.subCategory, 'Eau de Parfum');
    assert.ok(allowedSubs.has(item.subCategory));
    assert.ok(item.imageUrl?.startsWith('https://cdn.shopify.com/'), `Missing live Shopify image on ${item.slug}`);
    assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
    assert.ok(item.variants.length === 1 && 'mrp' in item.variants[0]);
    assert.ok(
      !/MRP Rs\.|Goldkrest|Sharaya|Marketed By|lrb\.fragkart|<[^>]+>|&nbsp;|&amp;/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean boilerplate or HTML entity detected on ${item.slug}`
    );
  }

  const hayaati = lattafaItems.find((p) => p.slug === 'hayaati-edp');
  assert.equal(hayaati?.mrp, null);

  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Lattafa'), 'fragrance');
  assert.equal(filterProducts(PRODUCTS, { category: 'fragrance', brand: 'Lattafa' }).length, 27);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'fragrance', query: 'lattafa' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Lattafa');
  assert.equal(BRAND_LOGO_REGISTRY['lattafa']?.logoUrl, '/assets/brand-logos/lattafa.svg');
});

test('all 9 French Avenue Fragrance products import cleanly and auto-select Fragrance department', async () => {
  const { BRANDS, CATEGORIES, FRENCH_AVENUE_PRODUCTS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(FRENCH_AVENUE_PRODUCTS.length, 9);
  const faItems = PRODUCTS.filter((p) => p.brand === 'French Avenue');
  assert.equal(faItems.length, 9);

  const fragranceCat = CATEGORIES.find((c) => c.id === 'fragrance');
  assert.ok(fragranceCat);
  const allowedSubs = new Set(fragranceCat.subCategories);

  const uniqueSlugs = new Set(faItems.map((p) => p.slug));
  assert.equal(uniqueSlugs.size, 9);

  for (const item of faItems) {
    assert.equal(item.category, 'fragrance');
    assert.equal(item.subCategory, 'Eau de Parfum');
    assert.ok(allowedSubs.has(item.subCategory));
    assert.ok(item.imageUrl?.startsWith('https://cdn.shopify.com/'), `Missing live Shopify image on ${item.slug}`);
    assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
    assert.ok(item.variants.length === 1 && 'mrp' in item.variants[0]);
    assert.ok(
      !/MRP Rs\.|Goldkrest|Sharaya|Marketed By|lrb\.fragkart|<[^>]+>|&nbsp;|&amp;/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean boilerplate or HTML entity detected on ${item.slug}`
    );
  }

  const liquidBrun = faItems.find((p) => p.slug === 'liquid-brun-edp');
  assert.equal(liquidBrun?.price, 3349);
  assert.equal(liquidBrun?.mrp, 4399);

  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'French Avenue'), 'fragrance');
  assert.equal(filterProducts(PRODUCTS, { category: 'fragrance', brand: 'French Avenue' }).length, 9);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'fragrance', query: 'french avenue' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'French Avenue');
  assert.equal(BRAND_LOGO_REGISTRY['french-avenue']?.logoUrl, '/assets/brand-logos/french-avenue.svg');
});

test('customer account order history summarizes totals, sorts latest to all past orders, filters safely, and builds reorder items', async () => {
  const {
    buildReorderItems,
    filterCustomerOrderHistory,
    getOrderTotalItemQuantity,
    summarizeCustomerOrders,
  } = await import('./storeLogic');
  const { buildOrderPdfBytes } = await import('./orderPdf');

  const firstProduct = PRODUCTS[0];
  const secondProduct = PRODUCTS[1];

  const oldestOrder = {
    ...SEEDED_ORDERS[0],
    uid: 'cust-1',
    orderNumber: 'BF-200001',
    placedAt: '2026-10-05T09:30:00.000Z',
    status: 'Delivered' as const,
    city: 'Mumbai',
    pinCode: '400050',
    paymentMethod: 'UPI' as const,
    paymentLabel: 'UPI (priya@okicici)',
    items: [
      {
        key: `${firstProduct.id}::${firstProduct.variants[0].label}`,
        productId: firstProduct.id,
        brand: firstProduct.brand,
        name: firstProduct.name,
        variantLabel: firstProduct.variants[0].label,
        price: firstProduct.variants[0].price,
        mrp: firstProduct.variants[0].mrp,
        quantity: 2,
        visualForm: firstProduct.visualForm,
        surfaceTone: firstProduct.surfaceTone,
        accentTone: firstProduct.accentTone,
      },
    ],
    total: 2499,
  };

  const middleOrder = {
    ...SEEDED_ORDERS[0],
    uid: 'cust-1',
    orderNumber: 'BF-200002',
    placedAt: '2026-11-12T14:15:00.000Z',
    status: 'Packed' as const,
    city: 'Bengaluru',
    pinCode: '560038',
    paymentMethod: 'Card' as const,
    paymentLabel: 'Visa •••• 4242',
    items: [
      {
        key: `${secondProduct.id}::${secondProduct.variants[0].label}`,
        productId: secondProduct.id,
        brand: secondProduct.brand,
        name: secondProduct.name,
        variantLabel: secondProduct.variants[0].label,
        price: secondProduct.variants[0].price,
        mrp: secondProduct.variants[0].mrp,
        quantity: 1,
        visualForm: secondProduct.visualForm,
        surfaceTone: secondProduct.surfaceTone,
        accentTone: secondProduct.accentTone,
      },
    ],
    total: 1850,
  };

  const latestOrder = {
    ...SEEDED_ORDERS[0],
    uid: 'cust-1',
    orderNumber: 'BF-200003',
    placedAt: '2026-12-09T18:45:00.000Z',
    status: 'In Transit' as const,
    city: 'Delhi',
    pinCode: '110003',
    paymentMethod: 'COD' as const,
    paymentLabel: 'Cash / UPI at Doorstep (COD)',
    items: [
      {
        key: `${firstProduct.id}::${firstProduct.variants[0].label}`,
        productId: firstProduct.id,
        brand: firstProduct.brand,
        name: firstProduct.name,
        variantLabel: firstProduct.variants[0].label,
        price: firstProduct.variants[0].price,
        mrp: firstProduct.variants[0].mrp,
        quantity: 1,
        visualForm: firstProduct.visualForm,
        surfaceTone: firstProduct.surfaceTone,
        accentTone: firstProduct.accentTone,
      },
      {
        key: `${secondProduct.id}::${secondProduct.variants[0].label}`,
        productId: secondProduct.id,
        brand: secondProduct.brand,
        name: secondProduct.name,
        variantLabel: secondProduct.variants[0].label,
        price: secondProduct.variants[0].price,
        mrp: secondProduct.variants[0].mrp,
        quantity: 3,
        visualForm: secondProduct.visualForm,
        surfaceTone: secondProduct.surfaceTone,
        accentTone: secondProduct.accentTone,
      },
    ],
    total: 4100,
  };

  const otherCustomerOrder = {
    ...SEEDED_ORDERS[0],
    uid: 'cust-other',
    orderNumber: 'BF-999999',
    placedAt: '2026-12-10T10:00:00.000Z',
    status: 'Delivered' as const,
    total: 9999,
  };

  const combinedPool = [oldestOrder, otherCustomerOrder, latestOrder, middleOrder];

  // Fail-closed when unauthenticated or uid empty
  const emptySummary = summarizeCustomerOrders(combinedPool, null);
  assert.equal(emptySummary.totalOrders, 0);
  assert.equal(emptySummary.totalSpent, 0);
  assert.equal(emptySummary.latestOrder, null);
  assert.deepEqual(filterCustomerOrderHistory(combinedPool, { authUserUid: '' }), []);

  // Signed-in customer receives exact aggregate totals and chronological latest-first history
  const summary = summarizeCustomerOrders(combinedPool, 'cust-1');
  assert.equal(summary.totalOrders, 3);
  assert.equal(summary.activeOrders, 2);
  assert.equal(summary.deliveredOrders, 1);
  assert.equal(summary.totalSpent, 2499 + 1850 + 4100);
  assert.equal(summary.latestOrder?.orderNumber, 'BF-200003');

  const allSorted = filterCustomerOrderHistory(combinedPool, {
    authUserUid: 'cust-1',
    filter: 'all',
    catalog: PRODUCTS,
  });
  assert.deepEqual(
    allSorted.map((o) => o.orderNumber),
    ['BF-200003', 'BF-200002', 'BF-200001']
  );

  // Filter by status tabs
  const activeOnly = filterCustomerOrderHistory(combinedPool, {
    authUserUid: 'cust-1',
    filter: 'active',
  });
  assert.deepEqual(
    activeOnly.map((o) => o.orderNumber),
    ['BF-200003', 'BF-200002']
  );

  const deliveredOnly = filterCustomerOrderHistory(combinedPool, {
    authUserUid: 'cust-1',
    filter: 'delivered',
  });
  assert.deepEqual(
    deliveredOnly.map((o) => o.orderNumber),
    ['BF-200001']
  );

  // Search by order number, city, payment mode, or product name
  assert.equal(
    filterCustomerOrderHistory(combinedPool, {
      authUserUid: 'cust-1',
      query: 'bengaluru',
      catalog: PRODUCTS,
    })[0]?.orderNumber,
    'BF-200002'
  );
  assert.equal(
    filterCustomerOrderHistory(combinedPool, {
      authUserUid: 'cust-1',
      query: 'bf-200001',
      catalog: PRODUCTS,
    })[0]?.orderNumber,
    'BF-200001'
  );
  assert.equal(
    filterCustomerOrderHistory(combinedPool, {
      authUserUid: 'cust-1',
      query: secondProduct.name.toLowerCase(),
      catalog: PRODUCTS,
    }).length,
    2
  );

  assert.equal(getOrderTotalItemQuantity(latestOrder), 4);

  const reorder = buildReorderItems(latestOrder, PRODUCTS);
  assert.equal(reorder.length, 2);
  assert.equal(reorder[0].productId, firstProduct.id);
  assert.equal(reorder[1].quantity, 3);

  // PDF invoice builds cleanly for historical orders too
  const pdf = new TextDecoder('latin1').decode(buildOrderPdfBytes(oldestOrder, PRODUCTS));
  assert.ok(pdf.includes('INV-BF-200001'));
});

test('all 53 Kérastase Hair products (shampoos, oils & serums, styling, conditioners & masks; 65 variants) import cleanly with 5% off MRP and auto-select Hair department', async () => {
  const { BRANDS, CATEGORIES, KERASTASE_PRODUCTS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(KERASTASE_PRODUCTS.length, 53);
  const kerastaseItems = PRODUCTS.filter((p) => p.brand === 'Kérastase');
  assert.equal(kerastaseItems.length, 53);

  // Check global catalog uniqueness (IDs and slugs)
  assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);

  const hairCat = CATEGORIES.find((c) => c.id === 'hair');
  assert.ok(hairCat);
  const allowedSubs = new Set(hairCat.subCategories);

  const totalVariants = kerastaseItems.reduce((sum, item) => sum + item.variants.length, 0);
  assert.equal(totalVariants, 65);

  for (const item of kerastaseItems) {
    assert.equal(item.category, 'hair');
    assert.ok(allowedSubs.has(item.subCategory), `Unexpected Hair subCategory ${item.subCategory} on ${item.slug}`);
    assert.ok(
      item.imageUrl?.startsWith('https://www.kerastase.in/dw/image/'),
      `Missing Kérastase HTTPS CDN image on ${item.slug}`
    );
    assert.ok(item.galleryImages && item.galleryImages.length >= 1);
    assert.ok(item.mrp !== null && item.mrp > item.price, `Expected 5% off MRP on ${item.slug}`);
    assert.equal(item.price, Math.round(item.mrp * 0.95), `Exact 5% discount mismatch on ${item.slug}`);

    for (const v of item.variants) {
      assert.ok(v.mrp !== null && v.mrp > v.price, `Expected 5% off variant MRP on ${item.slug} ${v.label}`);
      assert.equal(v.price, Math.round(v.mrp * 0.95), `Exact 5% variant discount mismatch on ${item.slug} ${v.label}`);
    }

    assert.ok(item.keyIngredients.length >= 3);
    assert.ok(
      !/<[^>]+>|&nbsp;|&amp;|&gt;|&lt;|Country Of Origin|Manufacturer Name/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean markup or boilerplate detected on ${item.slug}`
    );
  }

  // Verify flagship refillable shampoo + oil-in-serum multi-variants & 5% off MRP
  const premiere = kerastaseItems.find((p) => p.slug === 'kerastase-premiere-decalcifying-repairing-shampoo');
  assert.ok(premiere);
  assert.equal(premiere.mrp, 3400);
  assert.equal(premiere.price, 3230);
  assert.equal(premiere.variants.length, 3);
  assert.deepEqual(
    premiere.variants.map((v) => [v.label, v.mrp, v.price]),
    [
      ['250 ml Bottle', 3400, 3230],
      ['500 ml Refillable Bottle', 5700, 5415],
      ['500 ml Refill Pouch', 5200, 4940],
    ]
  );

  const elixir = kerastaseItems.find((p) => p.slug === 'kerastase-elixir-ultime-hair-oil-in-serum');
  assert.ok(elixir);
  assert.equal(elixir.category, 'hair');
  assert.equal(elixir.subCategory, 'Masks & Treatments');
  assert.equal(elixir.mrp, 5900);
  assert.equal(elixir.price, 5605);
  assert.deepEqual(
    elixir.variants.map((v) => [v.label, v.mrp, v.price]),
    [
      ['75 ml Refillable Bottle', 5900, 5605],
      ['75 ml Refill Bottle', 4500, 4275],
      ['30 ml Bottle', 2700, 2565],
    ]
  );

  // Verify subcategory distribution across Hair (22 Shampoos, 24 Oils/Serums/Masks/Conditioners, 7 Styling)
  assert.equal(
    filterProducts(PRODUCTS, { category: 'hair', subCategory: 'Shampoo & Bond Care', brand: 'Kérastase' }).length,
    22
  );
  assert.equal(
    filterProducts(PRODUCTS, { category: 'hair', subCategory: 'Masks & Treatments', brand: 'Kérastase' }).length,
    24
  );
  assert.equal(
    filterProducts(PRODUCTS, { category: 'hair', subCategory: 'Styling', brand: 'Kérastase' }).length,
    7
  );

  // Auto-select Hair department & accent-insensitive search
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Kérastase'), 'hair');
  assert.equal(filterProducts(PRODUCTS, { category: 'all', query: 'kerastase' }).length, 53);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'hair', query: 'kerastase' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Kérastase');
  assert.equal(BRAND_LOGO_REGISTRY['kerastase']?.logoUrl, '/assets/brand-logos/kerastase.svg');
});

test('credit / debit card is marked temporarily unavailable and 10-digit mobile numbers validate cleanly', async () => {
  const {
    CARD_PAYMENT_TEMPORARILY_UNAVAILABLE,
    isPaymentMethodAvailable,
    resolveAvailablePaymentMethod,
    validatePhoneNumberInput,
    normalizePhoneNumberWithCountry,
  } = await import('./storeLogic');

  assert.equal(CARD_PAYMENT_TEMPORARILY_UNAVAILABLE, true);
  assert.equal(isPaymentMethodAvailable('Card'), false);
  assert.equal(isPaymentMethodAvailable('UPI'), true);
  assert.equal(isPaymentMethodAvailable('COD'), true);
  assert.equal(resolveAvailablePaymentMethod('Card'), 'UPI');
  assert.equal(resolveAvailablePaymentMethod(undefined), 'UPI');
  assert.equal(resolveAvailablePaymentMethod('UPI'), 'UPI');
  assert.equal(resolveAvailablePaymentMethod('COD'), 'COD');

  assert.equal(validatePhoneNumberInput('78765 43210', '+91'), null);
  assert.equal(normalizePhoneNumberWithCountry('78765 43210', '+91'), '+917876543210');
});

test('mobile phone sign-in is available and selectable alongside email', async () => {
  const {
    MOBILE_SIGNIN_TEMPORARILY_UNAVAILABLE,
    isAuthMethodAvailable,
    resolveAvailableAuthMethod,
  } = await import('./storeLogic');

  assert.equal(MOBILE_SIGNIN_TEMPORARILY_UNAVAILABLE, false);
  assert.equal(isAuthMethodAvailable('mobile'), true);
  assert.equal(isAuthMethodAvailable('email'), true);
  assert.equal(resolveAvailableAuthMethod('mobile'), 'mobile');
  assert.equal(resolveAvailableAuthMethod(undefined), 'email');
  assert.equal(resolveAvailableAuthMethod('email'), 'email');
});

test('all 11 Wahl Appliances products import cleanly into Appliances and auto-select Appliances department', async () => {
  const { BRANDS, CATEGORIES, PRODUCTS, WAHL_PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(WAHL_PRODUCTS.length, 11);
  const wahlItems = PRODUCTS.filter((p) => p.brand === 'Wahl');
  assert.equal(wahlItems.length, 11);

  const appliancesCat = CATEGORIES.find((c) => c.id === 'appliances');
  assert.ok(appliancesCat);
  const allowedSubs = new Set(appliancesCat.subCategories);

  const uniqueSlugs = new Set(PRODUCTS.map((p) => p.slug));
  const uniqueIds = new Set(PRODUCTS.map((p) => p.id));
  assert.equal(uniqueSlugs.size, PRODUCTS.length);
  assert.equal(uniqueIds.size, PRODUCTS.length);

  for (const item of wahlItems) {
    assert.equal(item.category, 'appliances');
    assert.ok(
      allowedSubs.has(item.subCategory),
      `Invalid Appliances subCategory ${item.subCategory} on ${item.slug}`
    );
    assert.ok(
      item.imageUrl?.startsWith('https://media.beautiful.in/'),
      `Missing live Beautiful.in image on ${item.slug}`
    );
    assert.ok(
      item.price > 0 && item.mrp !== null && item.mrp > item.price,
      `Invalid price/mrp on ${item.slug}`
    );
    assert.ok(item.variants.length > 0 && item.variants.every((v) => v.price === item.price));
    assert.ok(
      !/<[^>]+>|&nbsp;|&amp;|&gt;|&lt;/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean text or HTML entity detected on ${item.slug}`
    );
  }

  assert.equal(
    filterProducts(PRODUCTS, { category: 'appliances', subCategory: 'Grooming & Trimmers', brand: 'Wahl' }).length,
    10
  );
  assert.equal(
    filterProducts(PRODUCTS, { category: 'appliances', subCategory: 'Hair Styling Tools', brand: 'Wahl' }).length,
    1
  );

  // Auto-select Appliances department & directory match
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Wahl'), 'appliances');
  assert.equal(filterProducts(PRODUCTS, { category: 'all', query: 'wahl' }).length, 11);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'appliances', query: 'wahl' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Wahl');
  assert.equal(BRAND_LOGO_REGISTRY['wahl']?.logoUrl, '/assets/brand-logos/wahl.svg');
});

test('all 92 net-new Schwarzkopf Professional Hair products (143 total without removed Flexwax) import cleanly and auto-select Hair department', async () => {
  const { BRANDS, CATEGORIES, PRODUCTS, SCHWARZKOPF_PRO_IMPORT_PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(SCHWARZKOPF_PRO_IMPORT_PRODUCTS.length, 92);
  const allSp = PRODUCTS.filter((p) => p.brand === 'Schwarzkopf Professional');
  assert.equal(allSp.length, 143); // 51 Igora + 92 imported (Flexwax bf-14 removed)

  const hairCat = CATEGORIES.find((c) => c.id === 'hair');
  assert.ok(hairCat);
  const allowedSubs = new Set(hairCat.subCategories);

  assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);

  for (const item of SCHWARZKOPF_PRO_IMPORT_PRODUCTS) {
    assert.equal(item.category, 'hair');
    assert.ok(allowedSubs.has(item.subCategory), `Invalid Hair subCategory ${item.subCategory} on ${item.slug}`);
    assert.ok(
      item.imageUrl?.startsWith('https://media.beautiful.in/') && !item.imageUrl.includes('placeholder'),
      `Missing valid image on ${item.slug}`
    );
    assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
    assert.ok(item.variants.length >= 1);
    assert.ok(item.keyIngredients.length >= 3);
    assert.ok(
      !/#html-body|<style|<[^>]+>|&nbsp;|&amp;|&gt;|&lt;|Beautiful\.in|Country of|Disclaimer:|About this item|Packed with a host|Scwarzkopf|\+\+|\uFFFD|â€™/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean copy or HTML detected on ${item.slug}`
    );
  }

  // Verify subCategory distribution across imported Schwarzkopf Professional items
  assert.equal(SCHWARZKOPF_PRO_IMPORT_PRODUCTS.filter((p) => p.subCategory === 'Shampoo & Bond Care').length, 33);
  assert.equal(SCHWARZKOPF_PRO_IMPORT_PRODUCTS.filter((p) => p.subCategory === 'Styling').length, 25);
  assert.equal(SCHWARZKOPF_PRO_IMPORT_PRODUCTS.filter((p) => p.subCategory === 'Masks & Treatments').length, 17);
  assert.equal(SCHWARZKOPF_PRO_IMPORT_PRODUCTS.filter((p) => p.subCategory === 'Colour & Beard').length, 17);

  // Check multi-shade Igora configurable families and key Bonacure/OSiS+ imports
  const zeroAmm = allSp.find((p) => p.slug === 'schwarzkopf-professional-igora-zero-amm-naturals');
  assert.ok(zeroAmm);
  assert.equal(zeroAmm.variants.length, 3);

  const naturalsCore = allSp.find((p) => p.slug === 'schwarzkopf-professional-igora-royal-naturals-core');
  assert.ok(naturalsCore);
  assert.equal(naturalsCore.variants.length, 7);

  const goodbyeYellow = allSp.find(
    (p) => p.slug === 'schwarzkopf-professional-goodbye-yellow-neutralizing-shampoo-ph-4-5-300-ml'
  );
  assert.ok(goodbyeYellow);
  assert.equal(goodbyeYellow.price, 850);
  assert.equal(goodbyeYellow.mrp, 1000);

  // Auto-select Hair department & directory entry
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Schwarzkopf Professional'), 'hair');
  assert.equal(filterProducts(PRODUCTS, { category: 'hair', brand: 'Schwarzkopf Professional' }).length, 143);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'hair', query: 'schwarzkopf' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Schwarzkopf Professional');
  assert.equal(BRAND_LOGO_REGISTRY['schwarzkopf']?.logoUrl, '/assets/brand-logos/schwarzkopf.png');
});

test('all 10 net-new Prada Fragrance products (19 total) import cleanly and auto-select Fragrance department', async () => {
  const { BRANDS, CATEGORIES, PRADA_IMPORT_PRODUCTS, PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(PRADA_IMPORT_PRODUCTS.length, 10);
  const allPrada = PRODUCTS.filter((p) => p.brand === 'Prada');
  assert.equal(allPrada.length, 19); // 9 existing + 10 net-new Beautiful.in items

  const fragCat = CATEGORIES.find((c) => c.id === 'fragrance');
  assert.ok(fragCat);
  const allowedSubs = new Set(fragCat.subCategories);

  for (const item of PRADA_IMPORT_PRODUCTS) {
    assert.equal(item.category, 'fragrance');
    assert.ok(allowedSubs.has(item.subCategory), `Invalid Fragrance subCategory ${item.subCategory} on ${item.slug}`);
    assert.ok(
      item.imageUrl?.startsWith('https://media.beautiful.in/') && !item.imageUrl.includes('placeholder'),
      `Missing valid image on ${item.slug}`
    );
    assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
    assert.ok(item.variants.length === 1);
    assert.ok(item.keyIngredients.length >= 3);
    assert.ok(
      !/#html-body|<style|<[^>]+>|&nbsp;|&amp;|&gt;|&lt;|Beautiful\.in|\uFFFD|â€™/i.test(
        `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
      ),
      `Unclean copy or HTML detected on ${item.slug}`
    );
  }

  const paradoxe = allPrada.find((p) => p.slug === 'prada-paradoxe-eau-de-parfum-90-ml');
  assert.ok(paradoxe);
  assert.equal(paradoxe.subCategory, 'Eau de Parfum');
  assert.equal(paradoxe.price, 12210);
  assert.equal(paradoxe.mrp, 13800);

  const lhommeIntense = allPrada.find((p) => p.slug === 'prada-l-homme-intense-eau-de-parfum-for-men-100ml');
  assert.ok(lhommeIntense);
  assert.equal(lhommeIntense.subCategory, 'Eau de Parfum');
  assert.equal(lhommeIntense.price, 9500);

  const amberIntense = allPrada.find((p) => p.slug === 'prada-amber-pour-homme-intense-100ml');
  assert.ok(amberIntense);
  assert.equal(amberIntense.mrp, 7495);
  assert.equal(amberIntense.price, Math.round(7495 * 0.9));
  assert.equal(amberIntense.variants[0]?.mrp, 7495);
  assert.equal(amberIntense.variants[0]?.price, 6746);
  assert.equal(amberIntense.tag, 'Weekly Deal');

  const lunaRossa150 = allPrada.find((p) => p.slug === 'prada-luna-rossa-eau-de-toilette-spray-for-men-150ml');
  assert.ok(lunaRossa150);
  assert.equal(lunaRossa150.mrp, 9995);
  assert.equal(lunaRossa150.price, Math.round(9995 * 0.9));
  assert.equal(lunaRossa150.variants[0]?.mrp, 9995);
  assert.equal(lunaRossa150.variants[0]?.price, 8996);
  assert.equal(lunaRossa150.tag, 'Weekly Deal');

  // Auto-select Fragrance department & directory entry
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Prada'), 'fragrance');
  assert.equal(filterProducts(PRODUCTS, { category: 'fragrance', brand: 'Prada' }).length, 19);

  const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: 'fragrance', query: 'prada' });
  assert.equal(dirMatches.length, 1);
  assert.equal(dirMatches[0].name, 'Prada');
  assert.equal(BRAND_LOGO_REGISTRY['prada']?.logoUrl, '/assets/brand-logos/prada.svg');
});

test('COSRX, Keune, Lumé, and Beaver are completely removed while Mirabelle, La Roche-Posay, Moroccanoil, and Cantu import cleanly and auto-select Skin and Hair', async () => {
  const {
    BRANDS,
    CANTU_IMPORT_PRODUCTS,
    CATEGORIES,
    LA_ROCHE_POSAY_IMPORT_PRODUCTS,
    MOROCCANOIL_PRODUCTS,
    PRODUCTS,
  } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  // Removed brands must not exist in BRANDS, BRAND_LOGO_REGISTRY, or PRODUCTS
  for (const [id, name] of [
    ['cosrx', 'COSRX'],
    ['keune', 'Keune'],
    ['lume', 'Lumé'],
    ['beaver', 'Beaver'],
  ]) {
    assert.equal(BRANDS.some((b) => b.id === id || b.name === name), false, `Removed brand still in BRANDS: ${name}`);
    assert.equal(BRAND_LOGO_REGISTRY[id], undefined, `Removed brand still in BRAND_LOGO_REGISTRY: ${id}`);
    assert.equal(
      PRODUCTS.some((p) => p.brand.toLowerCase() === name.toLowerCase()),
      false,
      `Removed brand still has products: ${name}`
    );
  }

  assert.equal(LA_ROCHE_POSAY_IMPORT_PRODUCTS.length, 51);
  assert.equal(MOROCCANOIL_PRODUCTS.length, 42);
  assert.equal(CANTU_IMPORT_PRODUCTS.length, 34);

  const skinCat = CATEGORIES.find((c) => c.id === 'skin');
  const hairCat = CATEGORIES.find((c) => c.id === 'hair');
  assert.ok(skinCat && hairCat);
  const skinSubs = new Set(skinCat.subCategories);
  const hairSubs = new Set(hairCat.subCategories);

  const brandSpecs = [
    { name: 'Mirabelle', id: 'mirabelle', dept: 'skin' as const, count: 24, subs: skinSubs, logoExt: '.webp' },
    { name: 'La Roche-Posay', id: 'la-roche-posay', dept: 'skin' as const, count: 52, subs: skinSubs, logoExt: '.svg' },
    { name: 'Moroccanoil', id: 'moroccanoil', dept: 'hair' as const, count: 42, subs: hairSubs, logoExt: '.svg' },
    { name: 'Cantu', id: 'cantu', dept: 'hair' as const, count: 35, subs: hairSubs, logoExt: '.png' },
  ];

  for (const spec of brandSpecs) {
    const items = PRODUCTS.filter((p) => p.brand === spec.name);
    assert.equal(items.length, spec.count, `Unexpected count for ${spec.name}`);
    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, spec.name),
      spec.dept,
      `${spec.name} must auto-select ${spec.dept}`
    );
    assert.equal(filterProducts(PRODUCTS, { category: spec.dept, brand: spec.name }).length, spec.count);

    for (const item of items) {
      assert.equal(item.category, spec.dept);
      assert.ok(spec.subs.has(item.subCategory), `Invalid ${spec.dept} subCategory ${item.subCategory} on ${item.slug}`);
      assert.ok(
        item.imageUrl?.startsWith('https://media.beautiful.in/') && !item.imageUrl.includes('placeholder'),
        `Missing valid imageUrl on ${item.slug}`
      );
      assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
      assert.ok(
        !/#html-body|<style|<[^>]+>|&nbsp;|&amp;|&gt;|&lt;|Beautiful\.in|About this item|Country of Origin|\uFFFD|â€™|we\?ve|Why It Works:\./i.test(
          `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
        ),
        `Unclean copy or HTML artifact on ${item.slug}`
      );
    }

    const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, {
      department: spec.dept,
      query: spec.name.split(' ')[0],
    });
    assert.ok(dirMatches.some((b) => b.name === spec.name));
    assert.ok(BRAND_LOGO_REGISTRY[spec.id]?.logoUrl.endsWith(spec.logoExt));
  }
});

test('The Ordinary imports cleanly under Skin and NARS, Tarte, Natasha Denona, Fenty Beauty, and Too Faced import cleanly under Makeup with auto-selected departments', async () => {
  const {
    BRANDS,
    CATEGORIES,
    FENTY_BEAUTY_PRODUCTS,
    NARS_PRODUCTS,
    NATASHA_DENONA_PRODUCTS,
    PRODUCTS,
    TARTE_PRODUCTS,
    THE_ORDINARY_IMPORT_PRODUCTS,
    TOO_FACED_PRODUCTS,
  } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(THE_ORDINARY_IMPORT_PRODUCTS.length, 27);
  assert.equal(NARS_PRODUCTS.length, 37);
  assert.equal(TARTE_PRODUCTS.length, 17);
  assert.equal(NATASHA_DENONA_PRODUCTS.length, 5);
  assert.equal(FENTY_BEAUTY_PRODUCTS.length, 22);
  assert.equal(TOO_FACED_PRODUCTS.length, 24);

  const skinCat = CATEGORIES.find((c) => c.id === 'skin');
  const makeupCat = CATEGORIES.find((c) => c.id === 'makeup');
  assert.ok(skinCat && makeupCat);
  const skinSubs = new Set(skinCat.subCategories);
  const makeupSubs = new Set(makeupCat.subCategories);

  const specs = [
    { name: 'The Ordinary', id: 'the-ordinary', dept: 'skin' as const, count: 29, subs: skinSubs },
    { name: 'NARS', id: 'nars', dept: 'makeup' as const, count: 37, subs: makeupSubs },
    { name: 'Tarte', id: 'tarte', dept: 'makeup' as const, count: 17, subs: makeupSubs },
    { name: 'Natasha Denona', id: 'natasha-denona', dept: 'makeup' as const, count: 5, subs: makeupSubs },
    { name: 'Fenty Beauty', id: 'fenty-beauty', dept: 'makeup' as const, count: 22, subs: makeupSubs },
    { name: 'Too Faced', id: 'too-faced', dept: 'makeup' as const, count: 24, subs: makeupSubs },
  ];

  for (const spec of specs) {
    assert.ok(BRANDS.some((b) => b.id === spec.id && b.name === spec.name), `Missing BRANDS entry for ${spec.name}`);
    assert.ok(BRAND_LOGO_REGISTRY[spec.id]?.logoUrl.endsWith('.svg'), `Missing .svg logo for ${spec.name}`);

    const items = PRODUCTS.filter((p) => p.brand === spec.name);
    assert.equal(items.length, spec.count, `Unexpected product count for ${spec.name}`);
    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, spec.name),
      spec.dept,
      `${spec.name} must auto-select ${spec.dept}`
    );
    assert.equal(filterProducts(PRODUCTS, { category: spec.dept, brand: spec.name }).length, spec.count);

    for (const item of items) {
      assert.equal(item.category, spec.dept);
      assert.ok(spec.subs.has(item.subCategory), `Invalid ${spec.dept} subCategory "${item.subCategory}" on ${item.slug}`);
      assert.ok(
        item.imageUrl?.startsWith('https://media.beautiful.in/') && !item.imageUrl.includes('placeholder'),
        `Missing live imageUrl on ${item.slug}`
      );
      assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
      assert.ok(
        !/#html-body|<style|<[^>]+>|&nbsp;|&amp;|&gt;|&lt;|Beautiful\.in|About this item|Country of Origin|\uFFFD|â€™|we\?ve/i.test(
          `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
        ),
        `Unclean copy or HTML artifact on ${item.slug}`
      );
    }

    const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, {
      department: spec.dept,
      query: spec.name,
    });
    assert.ok(dirMatches.some((b) => b.name === spec.name), `${spec.name} not found in ${spec.dept} directory`);
  }
});

test('BBlunt & 9 named products are completely removed while Colorbar, Bigen, Cetaphil, Aveeno, Cetaphil Baby, Suave Kids, Dove Baby, and Chicco import and auto-select cleanly', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    AVEENO_IMPORT_PRODUCTS,
    BIGEN_IMPORT_PRODUCTS,
    BRANDS,
    CATEGORIES,
    CETAPHIL_BABY_IMPORT_PRODUCTS,
    CETAPHIL_IMPORT_PRODUCTS,
    CHICCO_IMPORT_PRODUCTS,
    COLORBAR_IMPORT_PRODUCTS,
    PRODUCTS,
    SEEDED_ORDERS,
    SUAVE_KIDS_IMPORT_PRODUCTS,
  } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { filterDirectoryBrands, filterProducts, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(COLORBAR_IMPORT_PRODUCTS.length, 98);
  assert.equal(BIGEN_IMPORT_PRODUCTS.length, 12);
  assert.equal(CETAPHIL_IMPORT_PRODUCTS.length, 26);
  assert.equal(AVEENO_IMPORT_PRODUCTS.length, 34);
  assert.equal(CETAPHIL_BABY_IMPORT_PRODUCTS.length, 1);
  assert.equal(SUAVE_KIDS_IMPORT_PRODUCTS.length, 10);
  assert.equal(CHICCO_IMPORT_PRODUCTS.length, 1);

  // 1. BBlunt & Bath & Body Works brand removals + asset file cleanup
  assert.equal(BRANDS.some((b) => b.id === 'bblunt' || b.name === 'BBlunt'), false);
  assert.equal(BRANDS.some((b) => b.id === 'bath-body-works' || b.name === 'Bath & Body Works'), false);
  assert.equal('bblunt' in BRAND_LOGO_REGISTRY, false);
  assert.equal('bath-body-works' in BRAND_LOGO_REGISTRY, false);
  assert.equal(fs.existsSync(path.join(process.cwd(), 'public', 'assets', 'brand-logos', 'bblunt.png')), false);
  assert.equal(PRODUCTS.some((p) => p.brand === 'BBlunt' || p.brand === 'Bath & Body Works'), false);

  // 2. All 9 named product removals
  for (const removedId of ['bf-14', 'bf-20', 'bf-98', 'bf-121', 'bf-123', 'bf-160', 'bf-162', 'bf-169', 'bf-600']) {
    assert.equal(PRODUCTS.some((p) => p.id === removedId), false, `Removed product ID still present: ${removedId}`);
  }
  for (const removedPhrase of [
    'OSiS+ Flexwax Ultra Strong Cream Wax',
    '212 Men NYC Eau De Toilette for Him (100 ml)',
    'Calming Comfort Bath (532 ml)',
    'Soothing Relief Creamy Wash (236 ml)',
    'Wash & Shampoo (354 ml)',
    'CK Be Eau De Toilette for Men (200 ml)',
    'CK One for Men & Women Eau De Toilette (200 ml)',
    'Amber Blend EDP (100 ml)',
    'Japanese Cherry Blossom Fine Fragrance Mist',
  ]) {
    assert.equal(
      PRODUCTS.some((p) => p.name.toLowerCase() === removedPhrase.toLowerCase()),
      false,
      `Removed product title still present: ${removedPhrase}`
    );
  }

  // 3. Department alignment, counts, copy quality, and directory auto-selection
  const specs = [
    { name: 'Colorbar', id: 'colorbar', dept: 'makeup' as const, count: 113 },
    { name: 'Bigen', id: 'bigen', dept: 'hair' as const, count: 18 },
    { name: 'Cetaphil', id: 'cetaphil', dept: 'skin' as const, count: 58 },
    { name: 'Aveeno', id: 'aveeno', dept: 'skin' as const, count: 47 },
    { name: 'Cetaphil Baby', id: 'cetaphil-baby', dept: 'mom-baby' as const, count: 14 },
    { name: 'Suave Kids', id: 'suave-kids', dept: 'mom-baby' as const, count: 22 },
    { name: 'Dove Baby', id: 'dove-baby', dept: 'mom-baby' as const, count: 9 },
    { name: 'Chicco', id: 'chicco', dept: 'mom-baby' as const, count: 29 },
  ];

  const catSubMap = new Map(CATEGORIES.map((c) => [c.id, new Set(c.subCategories)]));
  for (const spec of specs) {
    assert.ok(BRANDS.some((b) => b.id === spec.id && b.name === spec.name), `Missing BRANDS entry for ${spec.name}`);
    assert.ok(BRAND_LOGO_REGISTRY[spec.id], `Missing BRAND_LOGO_REGISTRY entry for ${spec.id}`);
    const items = PRODUCTS.filter((p) => p.brand === spec.name);
    assert.equal(items.length, spec.count, `Unexpected count for ${spec.name}`);
    assert.equal(resolveBrandAutoDepartment(PRODUCTS, spec.name), spec.dept, `${spec.name} must auto-select ${spec.dept}`);
    assert.equal(filterProducts(PRODUCTS, { category: spec.dept, brand: spec.name }).length, spec.count);

    for (const item of items) {
      assert.equal(item.category, spec.dept, `${item.slug} has wrong category ${item.category}`);
      assert.ok(catSubMap.get(spec.dept)?.has(item.subCategory), `Invalid subCategory "${item.subCategory}" on ${item.slug}`);
      assert.ok(item.price > 0 && (item.mrp === null || item.mrp > item.price), `Invalid price/mrp on ${item.slug}`);
      assert.ok(
        !/#html-body|<style|<[^>]+>|&nbsp;|&amp;|&gt;|&lt;|Beautiful\.in|New look pack|\bProffesional\b|\bNurishes\b|\blntensely\b|\bBalanaced\b|\bFirmin\b|\bDisnep\b|\bStraw Berry\b|\bMettalics\b|\uFFFD/i.test(
          `${item.name} ${item.subtitle} ${item.description} ${item.howToUse}`
        ),
        `Unclean copy/typo on ${item.slug}`
      );
    }

    const dirMatches = filterDirectoryBrands(BRANDS, PRODUCTS, { department: spec.dept, query: spec.name });
    assert.ok(dirMatches.some((b) => b.name === spec.name), `${spec.name} not found under ${spec.dept} directory`);
  }

  // Newly imported arrays must all carry valid HTTPS beautiful.in packshots
  for (const imp of [
    ...COLORBAR_IMPORT_PRODUCTS,
    ...BIGEN_IMPORT_PRODUCTS,
    ...CETAPHIL_IMPORT_PRODUCTS,
    ...AVEENO_IMPORT_PRODUCTS,
    ...CETAPHIL_BABY_IMPORT_PRODUCTS,
    ...SUAVE_KIDS_IMPORT_PRODUCTS,
    ...CHICCO_IMPORT_PRODUCTS,
  ]) {
    assert.ok(imp.imageUrl?.startsWith('https://media.beautiful.in/') && !imp.imageUrl.includes('placeholder'), `Bad image on ${imp.slug}`);
  }

  // Verify seeded order references remain intact
  const idSet = new Set(PRODUCTS.map((p) => p.id));
  assert.equal(idSet.size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);
  for (const order of SEEDED_ORDERS) {
    for (const line of order.items) {
      assert.ok(idSet.has(line.productId), `Seeded order references removed product: ${line.productId}`);
    }
  }
});

test('Charlotte Tilbury brand and Lashbond Building Serum, Spotlight Liquid Concealer, and High Cover Concealer are completely removed', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { BRANDS, PRODUCTS, SERVICES } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  for (const removedBrandId of ['charlotte-tilbury', 'pac-cosmetics', 'faces-canada']) {
    assert.equal(BRANDS.some((b) => b.id === removedBrandId), false, `Removed brand still in BRANDS: ${removedBrandId}`);
    assert.equal(removedBrandId in BRAND_LOGO_REGISTRY, false, `Removed brand still in logo registry: ${removedBrandId}`);
  }
  for (const removedBrandName of ['Charlotte Tilbury', 'PAC Cosmetics', 'Faces Canada']) {
    assert.equal(
      PRODUCTS.some((p) => p.brand.toLowerCase() === removedBrandName.toLowerCase()),
      false,
      `Removed brand product still in PRODUCTS: ${removedBrandName}`
    );
  }
  assert.equal(
    fs.existsSync(path.join(process.cwd(), 'public', 'assets', 'brand-logos', 'charlotte-tilbury.svg')),
    false
  );

  for (const removedId of ['bf-3', 'bf-4', 'bf-5', 'bf-18']) {
    assert.equal(PRODUCTS.some((p) => p.id === removedId), false, `Removed product ID still present: ${removedId}`);
  }
  for (const removedName of [
    'Lashbond Building Serum',
    'Spotlight Liquid Concealer',
    'High Cover Concealer',
    'Matte Revolution Pillow Talk',
  ]) {
    assert.equal(
      PRODUCTS.some((p) => p.name.toLowerCase() === removedName.toLowerCase()),
      false,
      `Removed product name still present: ${removedName}`
    );
  }

  // Every registered brand must retain at least 1 active product (no dead 0-product cards)
  assert.equal(
    BRANDS.filter((b) => !PRODUCTS.some((p) => p.brand.toLowerCase() === b.name.toLowerCase())).length,
    0
  );

  // Removing Lashbond Building Serum makes OLAPLEX exclusively Hair
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'OLAPLEX'), 'hair');
  assert.equal(
    SERVICES.some((s) => /Charlotte Tilbury|PAC Cosmetics|Faces Canada/i.test(s.summary)),
    false
  );
});

test('buildOrderDeliverySchedule and buildOrderGmailTemplate include complete order summary and IST delivery schedule across stages', async () => {
  const {
    buildOrderDeliverySchedule,
    buildOrderGmailTemplate,
    buildRawGmailMimeMessage,
  } = await import('./gmailMime');

  const sampleOrder = {
    ...SEEDED_ORDERS[0],
    placedAt: '2026-12-10T06:30:00.000Z',
    status: 'Confirmed' as const,
  };

  const placedSchedule = buildOrderDeliverySchedule(sampleOrder, 'Confirmed');
  assert.equal(placedSchedule.milestones.length, 4);
  assert.equal(placedSchedule.milestones[0].stage, 'Placed');
  assert.equal(placedSchedule.milestones[0].state, 'current');
  assert.equal(placedSchedule.milestones[1].state, 'upcoming');
  assert.equal(placedSchedule.milestones[3].state, 'upcoming');
  assert.ok(placedSchedule.dispatchCutoffLabel.includes('3:00 PM IST'));
  assert.ok(placedSchedule.estimatedDeliveryWindow.includes('10:00 AM'));

  const shippedSchedule = buildOrderDeliverySchedule(sampleOrder, 'In Transit');
  assert.equal(shippedSchedule.milestones[0].state, 'completed');
  assert.equal(shippedSchedule.milestones[1].state, 'completed');
  assert.equal(shippedSchedule.milestones[2].stage, 'Shipped');
  assert.equal(shippedSchedule.milestones[2].state, 'current');
  assert.equal(shippedSchedule.milestones[3].state, 'upcoming');

  const deliveredOrder = {
    ...sampleOrder,
    status: 'Delivered' as const,
    statusHistory: [
      {
        status: 'Delivered' as const,
        stage: 'Delivered' as const,
        timestamp: '2026-12-13T11:15:00.000Z',
        title: 'Delivered',
        description: 'Handed over at reception',
      },
    ],
  };
  const deliveredSchedule = buildOrderDeliverySchedule(deliveredOrder, 'Delivered');
  assert.equal(deliveredSchedule.milestones[3].state, 'completed');
  assert.ok(deliveredSchedule.estimatedDeliveryWindow.startsWith('Delivered on '));

  const tpl = buildOrderGmailTemplate(sampleOrder, {
    fromEmail: 'kcross.net@gmail.com',
    targetStatus: 'Confirmed',
    catalog: PRODUCTS,
  });
  assert.ok(tpl.subject.includes('Delivery Schedule'));
  assert.ok(tpl.bodyText.includes('Order Summary:'));
  assert.ok(tpl.bodyText.includes('Delivery Schedule:'));
  assert.ok(tpl.bodyText.includes('Estimated Delivery Window:'));
  assert.ok(tpl.bodyText.includes('Dispatch Schedule:'));
  assert.ok(tpl.bodyText.includes('[ACTIVE] Placed:'));
  assert.ok(tpl.bodyText.includes('[SCHEDULED] Delivered:'));
  assert.equal(tpl.schedule.milestones.length, 4);

  const mime = buildRawGmailMimeMessage(tpl);
  const decoded = Buffer.from(
    mime.rawBase64Url.replace(/-/g, '+').replace(/_/g, '/'),
    'base64'
  ).toString('utf8');
  assert.ok(decoded.includes('From: kcross.net@gmail.com\r\n'));
  assert.ok(decoded.includes(`To: ${sampleOrder.email}\r\n`));
});

test('all 13 requested Colorbar products have live HTTPS imageUrl and galleryImages fields', () => {
  const targetNames = [
    'Amino Skin Radiant Foundation (15 g)',
    'Aquafeel Foundation (30 ml)',
    'Full Cover Makeup Stick SPF 30',
    'Flawless Air Brush Finish Loose Powder (9 g)',
    'Arteffects Nail Lacquer — A Million Bucks 1277 (9 ml)',
    'Lux Nail Lacquer Collection (9 ml)',
    'Glossy Glitter & Crème Nail Enamel (9 ml)',
    'All-Matte Liquid Eyeliner (2.5 ml)',
    'Diva Crème Touch Lipstick (4.2 g)',
    'Cheekillusion Blush (4 g)',
    'Kiss Proof Lip Stain & Matte Lipstick (3 g)',
    'Born To Glow Lipcolor (2.5 g)',
    'Drama Blast Lipstick (3.5 g)',
  ];

  for (const name of targetNames) {
    const product = PRODUCTS.find((p) => p.brand === 'Colorbar' && p.name === name);
    assert.ok(product, `Missing Colorbar product: ${name}`);
    assert.ok(product.imageUrl && product.imageUrl.startsWith('https://'), `Missing HTTPS imageUrl on ${name}`);
    assert.ok(!product.imageUrl.includes('/0285/1763/0090/'), `Legacy dead CDN URL on ${name}`);
    assert.ok(
      Array.isArray(product.galleryImages) && product.galleryImages.length >= 2,
      `Missing galleryImages on ${name}`
    );
    assert.ok(
      product.galleryImages.every((url) => url.startsWith('https://')),
      `Non-HTTPS gallery image on ${name}`
    );
  }
});

test('all 310 net-new MDP India fragrance products across 8 luxury houses import cleanly into Fragrance with 30%-45% MRP discount and auto-department brand selection', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    BRANDS,
    MANCERA_IMPORT_PRODUCTS,
    MEMO_PARIS_IMPORT_PRODUCTS,
    MONTALE_PARIS_IMPORT_PRODUCTS,
    CASAMORATI_IMPORT_PRODUCTS,
    BVLGARI_IMPORT_PRODUCTS,
    NASOMATTO_IMPORT_PRODUCTS,
    PARFUMS_DE_MARLY_IMPORT_PRODUCTS,
    XERJOFF_IMPORT_PRODUCTS,
  } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY, getBrandLogoMeta } = await import('./brandLogos');
  const { getDiscountPercent, resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(MANCERA_IMPORT_PRODUCTS.length, 50);
  assert.equal(MEMO_PARIS_IMPORT_PRODUCTS.length, 51);
  assert.equal(MONTALE_PARIS_IMPORT_PRODUCTS.length, 72);
  assert.equal(CASAMORATI_IMPORT_PRODUCTS.length, 12);
  assert.equal(BVLGARI_IMPORT_PRODUCTS.length, 35);
  assert.equal(NASOMATTO_IMPORT_PRODUCTS.length, 10);
  assert.equal(PARFUMS_DE_MARLY_IMPORT_PRODUCTS.length, 36);
  assert.equal(XERJOFF_IMPORT_PRODUCTS.length, 44);

  const importedBatches = [
    { brand: 'Mancera', items: MANCERA_IMPORT_PRODUCTS },
    { brand: 'Memo Paris', items: MEMO_PARIS_IMPORT_PRODUCTS },
    { brand: 'Montale Paris', items: MONTALE_PARIS_IMPORT_PRODUCTS },
    { brand: 'Casamorati', items: CASAMORATI_IMPORT_PRODUCTS },
    { brand: 'BVLGARI', items: BVLGARI_IMPORT_PRODUCTS },
    { brand: 'Nasomatto', items: NASOMATTO_IMPORT_PRODUCTS },
    { brand: 'Parfums de Marly', items: PARFUMS_DE_MARLY_IMPORT_PRODUCTS },
    { brand: 'Xerjoff', items: XERJOFF_IMPORT_PRODUCTS },
  ];

  const allowedSubCategories = new Set([
    'Eau de Parfum',
    'Eau de Toilette',
    'Eau de Cologne',
    'Deodorant',
    'Body & Hair Mist',
    'Home Fragrance',
    'Gift Sets',
  ]);

  let totalImported = 0;
  for (const { brand, items } of importedBatches) {
    totalImported += items.length;
    const brandRecord = BRANDS.find((b) => b.name === brand);
    assert.ok(brandRecord, `Missing BRANDS record for ${brand}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing BRAND_LOGO_REGISTRY entry for ${brand}`);
    const logoMeta = getBrandLogoMeta(brandRecord.id);
    assert.ok(logoMeta.showcaseImageUrl.startsWith('https://'));
    const logoDiskPath = path.join(process.cwd(), 'public', logoMeta.logoUrl);
    assert.ok(fs.existsSync(logoDiskPath) && fs.statSync(logoDiskPath).size > 0);

    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, brand),
      'fragrance',
      `${brand} must auto-select Fragrance department`
    );

    const allBrandProducts = filterProducts(PRODUCTS, { category: 'all', brand });
    assert.ok(
      allBrandProducts.every((p) => p.category === 'fragrance'),
      `All ${brand} catalog products must live in Fragrance`
    );

    for (const product of items) {
      assert.equal(product.brand, brand);
      assert.equal(product.category, 'fragrance');
      assert.ok(
        allowedSubCategories.has(product.subCategory),
        `Invalid subCategory "${product.subCategory}" on ${product.name}`
      );
      assert.ok(product.mrp !== null && product.mrp > product.price, `Missing discount on ${product.name}`);
      const discPct = getDiscountPercent(product.price, product.mrp);
      assert.ok(
        discPct >= 30 && discPct <= 45,
        `Discount ${discPct}% out of 30%-45% bounds on ${product.brand} ${product.name}`
      );
      for (const variant of product.variants) {
        assert.ok(variant.mrp !== null && variant.mrp > variant.price);
        const vDisc = getDiscountPercent(variant.price, variant.mrp);
        assert.ok(
          vDisc >= 30 && vDisc <= 45,
          `Variant discount ${vDisc}% out of 30%-45% bounds on ${product.name} (${variant.label})`
        );
      }
      assert.ok(
        product.imageUrl && product.imageUrl.startsWith('https://cdn.shopify.com/'),
        `Invalid CDN imageUrl on ${product.name}`
      );
      assert.ok(
        !/mdpindia|maison\s*des\s*parfums|<[^>]+>|tabcontent|onclick|\uFFFD/i.test(product.description),
        `Dirty description on ${product.name}`
      );
      assert.ok(
        product.keyIngredients.every((n) => !/\b(?:top|middle|heart|base)\s+notes?\b/i.test(n)),
        `Note tier prefix leaked on ${product.name}`
      );
    }
  }

  assert.equal(totalImported, 310);
  assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);
});

test('all 71 fragrance products from Etat Libre d Orange, Orto Parisi, and Nishane (Extrait de Parfum) import cleanly into Fragrance with auto-department selection', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const {
    BRANDS,
    ETAT_LIBRE_DORANGE_IMPORT_PRODUCTS,
    ORTO_PARISI_IMPORT_PRODUCTS,
    NISHANE_IMPORT_PRODUCTS,
  } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY, getBrandLogoMeta } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(ETAT_LIBRE_DORANGE_IMPORT_PRODUCTS.length, 31);
  assert.equal(ORTO_PARISI_IMPORT_PRODUCTS.length, 9);
  assert.equal(NISHANE_IMPORT_PRODUCTS.length, 31);

  // Confirm Nishane filter respected /type-extrait-de-parfum (no candles, room sprays, diffusers, or discovery kits)
  assert.equal(
    NISHANE_IMPORT_PRODUCTS.some((p) => /candle|room spray|diffuser|discovery set|hand cream|hair perfume|colognise/i.test(p.name)),
    false
  );

  const batches = [
    { brand: "Etat Libre d'Orange", items: ETAT_LIBRE_DORANGE_IMPORT_PRODUCTS },
    { brand: 'Orto Parisi', items: ORTO_PARISI_IMPORT_PRODUCTS },
    { brand: 'Nishane', items: NISHANE_IMPORT_PRODUCTS },
  ];

  for (const { brand, items } of batches) {
    const brandRecord = BRANDS.find((b) => b.name === brand);
    assert.ok(brandRecord, `Missing BRANDS record for ${brand}`);
    assert.ok(BRAND_LOGO_REGISTRY[brandRecord.id], `Missing BRAND_LOGO_REGISTRY entry for ${brand}`);
    const logoMeta = getBrandLogoMeta(brandRecord.id);
    assert.ok(logoMeta.showcaseImageUrl.startsWith('https://'));
    const diskPath = path.join(process.cwd(), 'public', logoMeta.logoUrl);
    assert.ok(fs.existsSync(diskPath) && fs.statSync(diskPath).size > 0);

    assert.equal(
      resolveBrandAutoDepartment(PRODUCTS, brand),
      'fragrance',
      `${brand} must auto-select Fragrance department`
    );

    for (const p of items) {
      assert.equal(p.brand, brand);
      assert.equal(p.category, 'fragrance');
      assert.equal(p.subCategory, 'Eau de Parfum');
      assert.ok(p.mrp !== null && p.mrp > p.price);
      assert.ok(p.imageUrl && p.imageUrl.startsWith('https://cdn.shopify.com/'));
      assert.ok(!/mdpindia|maison\s*des\s*parfums|<[^>]+>|tabcontent|onclick|â€™|Ã©|\uFFFD/i.test(p.description));
      assert.ok(p.keyIngredients.every((n) => !/\b(?:top|middle|heart|base)\s+notes?\b/i.test(n)));
    }
  }

  assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);
});

test('removed fragrance imports stay absent while Narciso Rodriguez (20), Moschino (11 products, 18 variants), and Gucci (38 products, 66 variants) Fragrance items are active with live images, 25%-35% off MRP, logos, and auto-department', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const catalog = (await import('../data/catalog')) as Record<string, unknown>;
  const {
    BRANDS,
    NARCISO_RODRIGUEZ_SEPHORA_IMPORT_PRODUCTS,
    MOSCHINO_SEPHORA_IMPORT_PRODUCTS,
    GUCCI_PARCOS_IMPORT_PRODUCTS,
    RASASI_FRAGKART_IMPORT_PRODUCTS,
  } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  for (const removedExport of [
    'PACO_RABANNE_SEPHORA_IMPORT_PRODUCTS',
    'AMOUAGE_TIRA_IMPORT_PRODUCTS',
    'DIOR_SEPHORA_IMPORT_PRODUCTS',
    'GUCCI_SEPHORA_IMPORT_PRODUCTS',
  ]) {
    assert.equal(catalog[removedExport], undefined, `Export ${removedExport} should be removed`);
  }

  // Confirm bf-2891..bf-3098 IDs from the removed batch remain absent
  for (let n = 2891; n <= 3098; n += 1) {
    assert.equal(
      PRODUCTS.some((p) => p.id === `bf-${n}`),
      false,
      `Removed product bf-${n} should not be in PRODUCTS`
    );
  }

  // Confirm Narciso Rodriguez (20), Moschino (11), and Gucci (38) are registered with SVG logos, auto-select Fragrance, live HTTPS images, and 25%-35% MRP discounts across all variants
  for (const entry of [
    {
      id: 'narciso-rodriguez',
      name: 'Narciso Rodriguez',
      items: NARCISO_RODRIGUEZ_SEPHORA_IMPORT_PRODUCTS,
      expectedCount: 20,
    },
    {
      id: 'moschino',
      name: 'Moschino',
      items: MOSCHINO_SEPHORA_IMPORT_PRODUCTS,
      expectedCount: 11,
    },
    {
      id: 'gucci',
      name: 'Gucci',
      items: GUCCI_PARCOS_IMPORT_PRODUCTS,
      expectedCount: 38,
    },
  ]) {
    assert.equal(entry.items.length, entry.expectedCount);
    assert.equal(BRANDS.some((b) => b.id === entry.id && b.name === entry.name), true);
    assert.ok(BRAND_LOGO_REGISTRY[entry.id]);
    assert.equal(
      fs.existsSync(path.join(process.cwd(), 'public', 'assets', 'brand-logos', `${entry.id}.svg`)),
      true
    );
    const brandProducts = filterProducts(PRODUCTS, { category: 'all', brand: entry.name });
    assert.equal(brandProducts.length, entry.expectedCount);
    assert.equal(resolveBrandAutoDepartment(PRODUCTS, entry.name), 'fragrance');
    for (const item of brandProducts) {
      assert.equal(item.category, 'fragrance');
      assert.ok(item.imageUrl && item.imageUrl.startsWith('https://'), `Missing live HTTPS imageUrl for ${item.slug}`);
      assert.ok(
        Array.isArray(item.galleryImages) && item.galleryImages.length > 0 && item.galleryImages[0].startsWith('https://'),
        `Missing galleryImages for ${item.slug}`
      );
      assert.ok(item.mrp != null && item.mrp > 0, `Expected positive MRP for ${item.slug}`);
      const discountPct = ((item.mrp - item.price) / item.mrp) * 100;
      assert.ok(
        discountPct >= 24.99 && discountPct <= 35.01,
        `Expected 25%-35% discount for ${item.slug}, got ${discountPct.toFixed(2)}%`
      );
      for (const variant of item.variants) {
        assert.ok(variant.mrp != null && variant.mrp > 0, `Expected positive variant MRP for ${item.slug} (${variant.label})`);
        const vDiscount = ((variant.mrp - variant.price) / variant.mrp) * 100;
        assert.ok(
          vDiscount >= 24.99 && vDiscount <= 35.01,
          `Expected 25%-35% variant discount for ${item.slug} (${variant.label}), got ${vDiscount.toFixed(2)}%`
        );
      }
    }
  }

  // Confirm Moschino multi-size grouping (100 ml, 50 ml, 30 ml)
  const toy2 = MOSCHINO_SEPHORA_IMPORT_PRODUCTS.find((p) => p.slug === 'moschino-toy-2-edp');
  assert.ok(toy2);
  assert.deepEqual(toy2.variants.map((v) => v.label), ['100 ml', '50 ml', '30 ml']);
  assert.equal(toy2.galleryImages?.length, 3);
  assert.equal(
    MOSCHINO_SEPHORA_IMPORT_PRODUCTS.reduce((sum, p) => sum + p.variants.length, 0),
    18
  );

  // Confirm Gucci multi-size consolidation and total variant count (66)
  assert.equal(
    GUCCI_PARCOS_IMPORT_PRODUCTS.reduce((sum, p) => sum + p.variants.length, 0),
    66
  );
  const gardenia = GUCCI_PARCOS_IMPORT_PRODUCTS.find((p) => p.slug === 'gucci-flora-gorgeous-gardenia-eau-de-parfum');
  assert.ok(gardenia);
  assert.deepEqual(gardenia.variants.map((v) => v.label), ['150 ml', '100 ml', '50 ml']);
  const jasmine = GUCCI_PARCOS_IMPORT_PRODUCTS.find((p) => p.slug === 'gucci-flora-gorgeous-jasmine-eau-de-parfum');
  assert.ok(jasmine);
  assert.deepEqual(jasmine.variants.map((v) => v.label), ['150 ml', '100 ml', '50 ml']);
  const guiltyEdp = GUCCI_PARCOS_IMPORT_PRODUCTS.find((p) => p.slug === 'gucci-guilty-pour-femme-eau-de-parfum');
  assert.ok(guiltyEdp);
  assert.deepEqual(guiltyEdp.variants.map((v) => v.label), ['150 ml', '90 ml', '50 ml']);
  const guiltyEdt = GUCCI_PARCOS_IMPORT_PRODUCTS.find((p) => p.slug === 'gucci-guilty-pour-femme-eau-de-toilette');
  assert.ok(guiltyEdt);
  assert.deepEqual(guiltyEdt.variants.map((v) => v.label), ['90 ml', '50 ml']);

  // Confirm 3rd, 4th, and subsequent gallery images were deleted for the 6 specified Gucci products
  for (const trimmedName of [
    'Guilty Love Edition for Men',
    'Guilty Love Edition for Women',
    'Flora Gorgeous Orchid Eau de Parfum for Women',
    'Flora Gorgeous Gardenia Intense Parfum',
    'Guilty Essence Pour Homme Eau de Toilette for Men Spray',
    'Bloom Parfum for Women',
  ]) {
    const prod = GUCCI_PARCOS_IMPORT_PRODUCTS.find((p) => p.name === trimmedName);
    assert.ok(prod, `Expected Gucci product: ${trimmedName}`);
    assert.equal(prod.galleryImages?.length, 2, `Expected exactly 2 images for ${trimmedName}`);
  }

  // Confirm Rasasi (18) Fragkart import with SVG logo, auto-department Fragrance, live HTTPS images, and positive MRP savings
  assert.equal(RASASI_FRAGKART_IMPORT_PRODUCTS.length, 18);
  assert.equal(BRANDS.some((b) => b.id === 'rasasi' && b.name === 'Rasasi'), true);
  assert.ok(BRAND_LOGO_REGISTRY['rasasi']);
  assert.equal(
    fs.existsSync(path.join(process.cwd(), 'public', 'assets', 'brand-logos', 'rasasi.svg')),
    true
  );
  const rasasiProducts = filterProducts(PRODUCTS, { category: 'all', brand: 'Rasasi' });
  assert.equal(rasasiProducts.length, 18);
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Rasasi'), 'fragrance');
  for (const item of rasasiProducts) {
    assert.equal(item.category, 'fragrance');
    assert.ok(item.imageUrl && item.imageUrl.startsWith('https://'), `Missing live HTTPS imageUrl for ${item.slug}`);
    assert.ok(
      Array.isArray(item.galleryImages) && item.galleryImages.length > 0 && item.galleryImages[0].startsWith('https://'),
      `Missing galleryImages for ${item.slug}`
    );
    assert.ok(item.mrp != null && item.mrp > item.price, `Expected MRP > price for ${item.slug}`);
  }

  // Confirm retained earlier Paco Rabanne (6), Amouage (10), and Dior (8) Fragrance items stay intact
  for (const [brand, expectedCount] of [
    ['Paco Rabanne', 6],
    ['Amouage', 10],
    ['Dior', 8],
  ] as const) {
    const remaining = filterProducts(PRODUCTS, { category: 'all', brand });
    assert.equal(remaining.length, expectedCount, `Unexpected remaining count for ${brand}`);
    assert.equal(resolveBrandAutoDepartment(PRODUCTS, brand), 'fragrance');
  }

  assert.equal(PRODUCTS.length, 2767);
  assert.equal(new Set(PRODUCTS.map((p) => p.id)).size, PRODUCTS.length);
  assert.equal(new Set(PRODUCTS.map((p) => p.slug)).size, PRODUCTS.length);
});

test('every product across Fragrance, Hair, Skin, Makeup, Bath & Body, Mom & Baby, and Appliances resolves to its own dedicated /products/:slug page', () => {
  const departments = ['fragrance', 'hair', 'skin', 'makeup', 'bath-body', 'mom-baby', 'appliances'] as const;
  for (const dept of departments) {
    const deptItems = PRODUCTS.filter((p) => p.category === dept);
    assert.ok(deptItems.length > 0, `Expected products in department: ${dept}`);
  }
  const appliances = PRODUCTS.filter((p) => p.category === 'appliances');
  assert.equal(appliances.length, 94);

  for (const prod of PRODUCTS) {
    const prodPath = buildProductPath(prod.slug);
    assert.ok(prodPath.startsWith('/products/'));
    const resolved = resolveProductFromPathname(PRODUCTS, prodPath);
    assert.ok(resolved, `Failed to resolve ${prodPath}`);
    assert.equal(resolved.id, prod.id);
  }

  assert.equal(resolveProductFromPathname(PRODUCTS, '/'), null);
  assert.equal(resolveProductFromPathname(PRODUCTS, '/products/does-not-exist-xyz'), null);
  assert.equal(resolveProductFromPathname(PRODUCTS, '/products/%E0%A4%A'), null);

  const sampleAppliance = appliances.find((p) => p.brand === 'Ikonic Professional') ?? appliances[0];
  const related = buildRelatedProducts(PRODUCTS, sampleAppliance, 12);
  assert.equal(related.sameBrandOnly, true);
  assert.ok(related.items.length >= 5 && related.items.length <= 12);
  assert.ok(related.items.every((p) => p.id !== sampleAppliance.id && p.brand === sampleAppliance.brand));

  const metro = estimateDeliveryForPincode('400001');
  assert.equal(metro.valid, true);
  assert.equal(metro.codAvailable, true);
  assert.ok(metro.message.includes('2–4 working days'));

  const regional = estimateDeliveryForPincode('302001');
  assert.equal(regional.valid, true);
  assert.ok(regional.message.includes('4–7 working days'));

  const invalid = estimateDeliveryForPincode('00123');
  assert.equal(invalid.valid, false);
});

test('Resend suppressions helpers validate emails/IDs, block path injection, and build encoded REST URLs', async () => {
  const {
    buildResendSuppressionUrl,
    normalizeSuppressionEmail,
    normalizeSuppressionIdentifier,
    sanitizeResendErrorStatus,
  } = await import('./resendSuppressions');

  assert.equal(
    normalizeSuppressionEmail('  Steve.Wozniak@Example.COM  '),
    'steve.wozniak@example.com'
  );
  assert.equal(normalizeSuppressionEmail('not-an-email'), null);
  assert.equal(normalizeSuppressionEmail('a@b..com'), null);
  assert.equal(normalizeSuppressionEmail('user/path@example.com'), null);

  assert.equal(
    normalizeSuppressionIdentifier('e169aa45-1ecf-4183-9955-b1499d5701d3'),
    'e169aa45-1ecf-4183-9955-b1499d5701d3'
  );
  assert.equal(
    normalizeSuppressionIdentifier('Steve.Wozniak@Example.com'),
    'steve.wozniak@example.com'
  );
  assert.equal(normalizeSuppressionIdentifier('../emails'), null);
  assert.equal(normalizeSuppressionIdentifier('abc?foo=bar'), null);

  assert.equal(buildResendSuppressionUrl(), 'https://api.resend.com/suppressions');
  assert.equal(
    buildResendSuppressionUrl('steve.wozniak@example.com'),
    'https://api.resend.com/suppressions/steve.wozniak%40example.com'
  );
  assert.throws(() => buildResendSuppressionUrl('../../admin'));

  assert.equal(sanitizeResendErrorStatus(404), 404);
  assert.equal(sanitizeResendErrorStatus(500), 502);
});

test('Toppik Hair catalog import adds 21 products with live media, logo registry, and auto-selected hair department', async () => {
  const { BRANDS, TOPPIK_IMPORT_PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(TOPPIK_IMPORT_PRODUCTS.length, 21);

  const brandEntry = BRANDS.find((b) => b.id === 'toppik');
  assert.ok(brandEntry, 'Missing Toppik entry in BRANDS');
  assert.equal(brandEntry.name, 'Toppik');

  const logoEntry = BRAND_LOGO_REGISTRY.toppik;
  assert.ok(logoEntry, 'Missing toppik entry in BRAND_LOGO_REGISTRY');
  assert.equal(logoEntry.logoUrl, '/assets/brand-logos/toppik.svg');
  assert.ok(logoEntry.showcaseImageUrl.startsWith('https://media.beautiful.in/'));

  const toppikProducts = filterProducts(PRODUCTS, { category: 'all', brand: 'Toppik' });
  assert.equal(toppikProducts.length, 21);
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Toppik'), 'hair');

  const allowedHairSubs = new Set(['Shampoo & Bond Care', 'Masks & Treatments', 'Colour & Beard', 'Styling']);
  const ids = new Set<string>();
  const slugs = new Set<string>();

  for (const item of toppikProducts) {
    assert.equal(item.brand, 'Toppik');
    assert.equal(item.category, 'hair');
    assert.ok(allowedHairSubs.has(item.subCategory), `Unexpected subCategory "${item.subCategory}" on ${item.slug}`);
    assert.ok(item.price > 0, `Invalid price on ${item.slug}`);
    if (item.mrp !== null) {
      assert.ok(item.mrp > item.price, `Expected MRP > price when set on ${item.slug}`);
    }
    assert.ok(item.imageUrl?.startsWith('https://media.beautiful.in/'), `Expected live imageUrl on ${item.slug}`);
    assert.ok((item.galleryImages?.length ?? 0) >= 1, `Expected galleryImages on ${item.slug}`);
    assert.ok(
      !/<|>|&[a-z]+;|data-pb-style/i.test(`${item.name} ${item.description} ${item.howToUse}`),
      `Found raw HTML artifact on ${item.slug}`
    );
    assert.ok(!ids.has(item.id), `Duplicate id ${item.id}`);
    assert.ok(!slugs.has(item.slug), `Duplicate slug ${item.slug}`);
    ids.add(item.id);
    slugs.add(item.slug);
    assert.ok(resolveProductFromPathname(PRODUCTS, buildProductPath(item.slug)), `Route failed for ${item.slug}`);
  }
});

test('Kerrato Hair catalog import adds 8 deduplicated products with live media, logo registry, and auto-selected hair department', async () => {
  const { BRANDS, KERRATO_IMPORT_PRODUCTS } = await import('../data/catalog');
  const { BRAND_LOGO_REGISTRY } = await import('./brandLogos');
  const { resolveBrandAutoDepartment } = await import('./storeLogic');

  assert.equal(KERRATO_IMPORT_PRODUCTS.length, 8);

  const brandEntry = BRANDS.find((b) => b.id === 'kerrato');
  assert.ok(brandEntry, 'Missing Kerrato entry in BRANDS');
  assert.equal(brandEntry.name, 'Kerrato');

  const logoEntry = BRAND_LOGO_REGISTRY.kerrato;
  assert.ok(logoEntry, 'Missing kerrato entry in BRAND_LOGO_REGISTRY');
  assert.equal(logoEntry.logoUrl, '/assets/brand-logos/kerrato.svg');
  assert.ok(logoEntry.showcaseImageUrl.startsWith('https://media.beautiful.in/'));

  const kerratoProducts = filterProducts(PRODUCTS, { category: 'all', brand: 'Kerrato' });
  assert.equal(kerratoProducts.length, 8);
  assert.equal(resolveBrandAutoDepartment(PRODUCTS, 'Kerrato'), 'hair');

  const ids = new Set<string>();
  const slugs = new Set<string>();
  for (const item of kerratoProducts) {
    assert.equal(item.brand, 'Kerrato');
    assert.equal(item.category, 'hair');
    assert.equal(item.subCategory, 'Styling');
    assert.ok(item.price > 0, `Invalid price on ${item.slug}`);
    assert.ok(item.mrp !== null && item.mrp > item.price, `Expected MRP > price on ${item.slug}`);
    assert.ok(item.imageUrl?.startsWith('https://media.beautiful.in/'), `Expected live imageUrl on ${item.slug}`);
    assert.ok((item.galleryImages?.length ?? 0) >= 5, `Expected galleryImages on ${item.slug}`);
    assert.ok(
      !/<|>|&[a-z]+;/i.test(`${item.name} ${item.description} ${item.howToUse}`),
      `Found raw HTML artifact on ${item.slug}`
    );
    assert.ok(!ids.has(item.id), `Duplicate id ${item.id}`);
    assert.ok(!slugs.has(item.slug), `Duplicate slug ${item.slug}`);
    ids.add(item.id);
    slugs.add(item.slug);
    assert.ok(resolveProductFromPathname(PRODUCTS, buildProductPath(item.slug)), `Route failed for ${item.slug}`);
  }
});

test('isFirestoreConnectivityError classifies offline, unavailable, and missing-database errors without suppressing permission denials', () => {
  assert.equal(
    isFirestoreConnectivityError(new Error('Failed to get document because the client is offline.')),
    true
  );
  assert.equal(
    isFirestoreConnectivityError({ code: 'unavailable', message: 'Network error' }),
    true
  );
  assert.equal(
    isFirestoreConnectivityError({ code: 'not-found', message: 'The database (default) does not exist' }),
    true
  );
  assert.equal(
    isFirestoreConnectivityError({ code: 'failed-precondition', message: 'Database unavailable' }),
    true
  );
  assert.equal(
    isFirestoreConnectivityError(new Error('Could not reach Cloud Firestore backend.')),
    true
  );
  assert.equal(
    isFirestoreConnectivityError({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }),
    false
  );
  assert.equal(
    isFirestoreConnectivityError({ code: 'invalid-argument', message: 'Bad field value' }),
    false
  );
});

test('company and gift card page routes build and resolve cleanly', () => {
  assert.deepEqual(STATIC_PAGE_PATHS, {
    stores: '/find-a-studio-store',
    'our-story': '/our-story',
    ingredients: '/ingredient-standards',
    'gift-cards': '/gift-cards',
  });

  assert.equal(buildPagePath('stores'), '/find-a-studio-store');
  assert.equal(buildPagePath('our-story'), '/our-story');
  assert.equal(buildPagePath('ingredients'), '/ingredient-standards');
  assert.equal(buildPagePath('gift-cards'), '/gift-cards');
  assert.equal(buildPagePath('home'), '/');
  assert.equal(buildPagePath('catalog'), '/');

  assert.equal(resolveViewFromPathname('/find-a-studio-store'), 'stores');
  assert.equal(resolveViewFromPathname('/find-a-studio-store/'), 'stores');
  assert.equal(resolveViewFromPathname('/OUR-STORY?ref=footer'), 'our-story');
  assert.equal(resolveViewFromPathname('/ingredient-standards#standards'), 'ingredients');
  assert.equal(resolveViewFromPathname('/gift-cards/'), 'gift-cards');
  assert.equal(resolveViewFromPathname('/'), null);
  assert.equal(resolveViewFromPathname('/unknown-route'), null);
  assert.equal(resolveViewFromPathname(''), null);
});

test('isSafeHttpsWebhookUrl blocks loopback ranges, IPv4-mapped IPv6, numeric IP obfuscation, and allows fd-prefixed domains', async () => {
  const { isSafeHttpsWebhookUrl } = await import('./storeLogic');
  assert.equal(isSafeHttpsWebhookUrl('https://127.0.0.2/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://0.1.2.3/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://[::]/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://[::ffff:127.0.0.1]/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://[::ffff:169.254.169.254]/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://[fd12:3456:789a::1]/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://[fe80::1]/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://2130706433/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://0x7f000001/hook'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://metadata.google.internal/computeMetadata/v1/'), false);
  assert.equal(isSafeHttpsWebhookUrl('https://fd-store.example.com/api/orders/notify'), true);
});

test('OpenWA-OTP helpers normalize phone digits, enforce HTTPS URLs, block path injection, and validate OTP/API keys', async () => {
  const {
    DEFAULT_OPENWA_APP_ID,
    DEFAULT_OPENWA_BASE_URL,
    buildOpenWaOtpUrl,
    normalizeOpenWaAppId,
    normalizeOpenWaPhone,
    parseOpenWaSendResponse,
    parseOpenWaVerifyResponse,
    sanitizeOpenWaApiKey,
    validateOpenWaOtpCode,
  } = await import('./openwaOtp');

  assert.equal(DEFAULT_OPENWA_BASE_URL, 'https://kcross-india-store.kcross.workers.dev');
  assert.equal(DEFAULT_OPENWA_APP_ID, 'kcrossindia-store');
  assert.equal(normalizeOpenWaPhone('99300 24977', '+91'), '919930024977');
  assert.equal(normalizeOpenWaPhone('1234', '+91'), '');

  assert.equal(normalizeOpenWaAppId('kcross-otp'), 'kcross-otp');
  assert.equal(normalizeOpenWaAppId('../../admin'), 'kcrossindia-store');

  assert.equal(
    buildOpenWaOtpUrl('https://kcross-india-store.kcross.workers.dev', 'kcrossindia-store', 'send-otp'),
    'https://kcross-india-store.kcross.workers.dev/api/v1/apps/kcrossindia-store/send-otp'
  );
  assert.equal(
    buildOpenWaOtpUrl('https://kcross-india-store.kcross.workers.dev', 'kcrossindia-store', 'verify-otp'),
    'https://kcross-india-store.kcross.workers.dev/api/v1/apps/kcrossindia-store/verify-otp'
  );
  assert.equal(buildOpenWaOtpUrl('http://localhost:3000', 'kcrossindia-store', 'send-otp'), null);
  assert.equal(
    buildOpenWaOtpUrl('https://kcross-india-store.kcross.workers.dev', '../evil', 'verify-otp'),
    null
  );

  assert.equal(validateOpenWaOtpCode('482915'), null);
  assert.ok(validateOpenWaOtpCode('12'));
  assert.equal(sanitizeOpenWaApiKey('wa_live_YOUR_KEY'), '');
  assert.equal(sanitizeOpenWaApiKey('wa_live_abc123def456'), 'wa_live_abc123def456');

  // Strict Quick Setup response contract parsing
  assert.deepEqual(
    parseOpenWaSendResponse(
      true,
      {
        ok: true,
        app: 'kcrossindia-store',
        message: 'OTP sent to +919876543210 on WhatsApp.',
        expiresIn: 300,
        messageId: '3EB0A1B2C3D4',
      },
      'kcrossindia-store'
    ),
    {
      ok: true,
      app: 'kcrossindia-store',
      message: 'OTP sent to +919876543210 on WhatsApp.',
      expiresIn: 300,
      messageId: '3EB0A1B2C3D4',
    }
  );
  // Fail closed when upstream returns 200 without ok: true
  assert.equal(parseOpenWaSendResponse(true, {}, 'kcrossindia-store').ok, false);
  assert.equal(parseOpenWaSendResponse(true, { ok: false, error: 'Rate limit' }, 'kcrossindia-store').ok, false);

  assert.deepEqual(
    parseOpenWaVerifyResponse(
      true,
      {
        ok: true,
        app: 'kcrossindia-store',
        verified: true,
        message: 'OTP verified successfully.',
      },
      'kcrossindia-store'
    ),
    {
      ok: true,
      verified: true,
      app: 'kcrossindia-store',
      message: 'OTP verified successfully.',
    }
  );
  // Fail closed when upstream returns 200 without BOTH ok: true and verified: true
  assert.equal(parseOpenWaVerifyResponse(true, {}, 'kcrossindia-store').ok, false);
  assert.equal(parseOpenWaVerifyResponse(true, { ok: true }, 'kcrossindia-store').ok, false);
  assert.equal(parseOpenWaVerifyResponse(true, { ok: true, verified: false }, 'kcrossindia-store').ok, false);
});


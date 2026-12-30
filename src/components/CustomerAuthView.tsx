import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  FileDown,
  Heart,
  LogOut,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  PackageSearch,
  Phone,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { PRODUCTS } from '../data/catalog';
import {
  ActiveView,
  CustomerProfile,
  OrderRecord,
  ServiceBooking,
} from '../types/store';
import { triggerOrderPdfDownload } from '../utils/orderPdf';
import {
  buildReorderItems,
  CustomerOrderHistoryFilter,
  filterCustomerOrderHistory,
  formatINR,
  formatOrderDate,
  getOrderStageLabel,
  getOrderTimeline,
  getOrderTotalItemQuantity,
  isAuthMethodAvailable,
  resolveAvailableAuthMethod,
  resolveOrderItemsWithCatalog,
  summarizeCustomerOrders,
  validateCustomerProfileForm,
  validateEmail,
  validateEmailAuthForm,
  validateOtpCodeInput,
  validatePhoneNumberInput,
} from '../utils/storeLogic';
import {
  getOpenWaOtpStatus,
  sendOpenWaOtp,
  verifyOpenWaOtp,
} from '../services/openwaOtpService';
import { validateOpenWaOtpCode } from '../utils/openwaOtp';
import { PWAInstallButton } from './MobileAppInstall';
import { ProductArt } from './ProductArt';

const COUNTRY_CODES = [
  { code: '+91', label: 'India +91' },
  { code: '+1', label: 'USA +1' },
  { code: '+44', label: 'UK +44' },
  { code: '+971', label: 'UAE +971' },
  { code: '+65', label: 'SG +65' },
  { code: '+61', label: 'AU +61' },
] as const;

interface CustomerAuthViewProps {
  authReady: boolean;
  authUser: User | null;
  profile: CustomerProfile | null;
  orders: OrderRecord[];
  bookings: ServiceBooking[];
  wishlistCount: number;
  authError: string | null;
  isSigningIn: boolean;
  pendingPhoneLabel: string | null;
  onSignInWithGoogle: () => void;
  onSendPhoneOtp: (
    rawPhone: string,
    recaptchaContainer: HTMLElement | null,
    countryDialCode?: string
  ) => Promise<boolean>;
  onVerifyPhoneOtp: (otpCode: string, optionalName?: string) => Promise<boolean>;
  onResetPhoneOtp: () => void;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailRegister: (fullName: string, email: string, password: string) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<boolean>;
  onClearAuthError: () => void;
  onSignOut: () => void;
  onSaveProfile: (data: {
    displayName: string;
    email?: string;
    phoneNumber?: string;
    defaultAddress: string;
    defaultCity: string;
    defaultPinCode: string;
  }) => Promise<void>;
  onNavigateView: (view: ActiveView) => void;
  onTrackOrder?: (orderNumber: string) => void;
  onReorderOrder?: (order: OrderRecord) => void;
  onDeleteBooking?: (bookingId: string) => void;
  requireLoginForOrder?: boolean;
  requireLoginForBooking?: boolean;
}

export const CustomerAuthView: React.FC<CustomerAuthViewProps> = ({
  authReady,
  authUser,
  profile,
  orders,
  bookings,
  wishlistCount,
  authError,
  isSigningIn,
  pendingPhoneLabel,
  onSignInWithGoogle,
  onSendPhoneOtp,
  onVerifyPhoneOtp,
  onResetPhoneOtp,
  onEmailSignIn,
  onEmailRegister,
  onSendPasswordReset,
  onClearAuthError,
  onSignOut,
  onSaveProfile,
  onNavigateView,
  onTrackOrder,
  onReorderOrder,
  onDeleteBooking,
  requireLoginForOrder = false,
  requireLoginForBooking = false,
}) => {
  const mobileSignInAvailable = isAuthMethodAvailable('mobile');
  const [authMethod, setAuthMethod] = useState<'mobile' | 'email'>(() =>
    resolveAvailableAuthMethod('mobile')
  );
  const [emailMode, setEmailMode] = useState<'signin' | 'register'>('signin');

  // Mobile Phone OTP UI state
  const [otpChannel, setOtpChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [openWaConfigured, setOpenWaConfigured] = useState(false);
  const [openWaHasApiKey, setOpenWaHasApiKey] = useState(false);
  const [openWaHasValidBaseUrl, setOpenWaHasValidBaseUrl] = useState(false);
  const [openWaPendingPhone, setOpenWaPendingPhone] = useState<string | null>(null);
  const [openWaExpiresIn, setOpenWaExpiresIn] = useState<number | null>(null);
  const [openWaVerifiedPhone, setOpenWaVerifiedPhone] = useState<string | null>(null);
  const [openWaBusy, setOpenWaBusy] = useState(false);
  const [openWaError, setOpenWaError] = useState<string | null>(null);
  const [countryDialCode, setCountryDialCode] = useState('+91');
  const [mobileInput, setMobileInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpNameInput, setOtpNameInput] = useState('');
  const [phoneFieldError, setPhoneFieldError] = useState<string | null>(null);
  const [otpFieldError, setOtpFieldError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void getOpenWaOtpStatus().then((status) => {
      if (!active || !status) return;
      setOpenWaConfigured(status.configured);
      setOpenWaHasApiKey(Boolean(status.hasApiKey));
      setOpenWaHasValidBaseUrl(Boolean(status.hasValidBaseUrl));
      if (status.configured) {
        setOtpChannel('whatsapp');
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Email ID sign-in / registration UI state
  const [emailFullName, setEmailFullName] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailErrors, setEmailErrors] = useState<Record<string, string>>({});
  const [resetSentMessage, setResetSentMessage] = useState<string | null>(null);

  // Authenticated delivery profile state
  const [displayName, setDisplayName] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [defaultAddress, setDefaultAddress] = useState('');
  const [defaultCity, setDefaultCity] = useState('');
  const [defaultPinCode, setDefaultPinCode] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Customer Order History UI state
  const [orderFilter, setOrderFilter] = useState<CustomerOrderHistoryFilter>('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [expandedOrderNumber, setExpandedOrderNumber] = useState<string | null>(null);
  const [showAllOrders, setShowAllOrders] = useState(false);
  const [orderActionBanner, setOrderActionBanner] = useState<string | null>(null);
  const orderHistoryRef = useRef<HTMLDivElement | null>(null);

  const orderSummary = useMemo(
    () => summarizeCustomerOrders(orders, authUser?.uid ?? null),
    [orders, authUser?.uid]
  );

  const filteredOrders = useMemo(
    () =>
      filterCustomerOrderHistory(orders, {
        filter: orderFilter,
        query: orderSearch,
        authUserUid: authUser?.uid ?? null,
        catalog: PRODUCTS,
      }),
    [orders, orderFilter, orderSearch, authUser?.uid]
  );

  useEffect(() => {
    setFormErrors({});
    setSaveMessage(null);
    setOrderFilter('all');
    setOrderSearch('');
    setExpandedOrderNumber(null);
    setShowAllOrders(false);
    setOrderActionBanner(null);
  }, [authUser?.uid]);

  useEffect(() => {
    if (!pendingPhoneLabel) {
      setOtpInput('');
      setPhoneFieldError(null);
      setOtpFieldError(null);
      setResendCooldown(0);
    }
  }, [pendingPhoneLabel]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.displayName || authUser?.displayName || '');
      setProfileEmail(profile.email || authUser?.email || '');
      setProfilePhone(profile.phoneNumber || authUser?.phoneNumber || '');
      setDefaultAddress(profile.defaultAddress || '');
      setDefaultCity(profile.defaultCity || '');
      setDefaultPinCode(profile.defaultPinCode || '');
    } else if (authUser) {
      setDisplayName(
        authUser.displayName || authUser.email?.split('@')[0] || authUser.phoneNumber || ''
      );
      setProfileEmail(authUser.email || '');
      setProfilePhone(authUser.phoneNumber || '');
      setDefaultAddress('');
      setDefaultCity('');
      setDefaultPinCode('');
    } else {
      setDisplayName('');
      setProfileEmail('');
      setProfilePhone('');
      setDefaultAddress('');
      setDefaultCity('');
      setDefaultPinCode('');
    }
  }, [profile, authUser]);

  const switchAuthMethod = (next: 'mobile' | 'email') => {
    if (!isAuthMethodAvailable(next)) return;
    setAuthMethod(next);
    setPhoneFieldError(null);
    setOtpFieldError(null);
    setEmailErrors({});
    setResetSentMessage(null);
    onClearAuthError();
  };

  const switchEmailMode = (next: 'signin' | 'register') => {
    setEmailMode(next);
    setEmailErrors({});
    setResetSentMessage(null);
    onClearAuthError();
  };

  const activePendingPhone = otpChannel === 'whatsapp' ? openWaPendingPhone : pendingPhoneLabel;
  const activeBusy = otpChannel === 'whatsapp' ? openWaBusy : isSigningIn;

  const switchOtpChannel = (next: 'sms' | 'whatsapp') => {
    setOtpChannel(next);
    setPhoneFieldError(null);
    setOtpFieldError(null);
    setOpenWaError(null);
    setOpenWaPendingPhone(null);
    setOpenWaExpiresIn(null);
    setOtpInput('');
    onClearAuthError();
  };

  const handleSendOtpClick = async () => {
    if (!isAuthMethodAvailable('mobile')) return;
    if (activeBusy || (activePendingPhone && resendCooldown > 0)) return;
    onClearAuthError();
    setOpenWaError(null);
    const phoneErr = validatePhoneNumberInput(mobileInput, countryDialCode);
    setPhoneFieldError(phoneErr);
    if (phoneErr) return;

    setOtpFieldError(null);
    if (otpChannel === 'whatsapp') {
      setOpenWaBusy(true);
      const result = await sendOpenWaOtp(mobileInput, countryDialCode);
      setOpenWaBusy(false);
      if (result.ok) {
        setOpenWaPendingPhone(result.phone || `${countryDialCode}${mobileInput.replace(/\D/g, '')}`);
        setOpenWaExpiresIn(typeof result.expiresIn === 'number' ? result.expiresIn : null);
        setOpenWaVerifiedPhone(null);
        setResendCooldown(30);
      } else {
        setOpenWaError(result.error || 'Unable to send WhatsApp OTP right now.');
      }
      return;
    }

    const sent = await onSendPhoneOtp(mobileInput, recaptchaContainerRef.current, countryDialCode);
    if (sent) {
      setResendCooldown(30);
    }
  };

  const handleMobileOtpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthMethodAvailable('mobile')) return;
    onClearAuthError();
    setOpenWaError(null);

    if (!activePendingPhone) {
      if (!otpInput.trim()) {
        await handleSendOtpClick();
        return;
      }
      const phoneErr = validatePhoneNumberInput(mobileInput, countryDialCode);
      setPhoneFieldError(phoneErr);
      const otpErr =
        otpChannel === 'whatsapp'
          ? validateOpenWaOtpCode(otpInput)
          : validateOtpCodeInput(otpInput);
      setOtpFieldError(
        otpErr ||
          (otpChannel === 'whatsapp'
            ? 'Click Send OTP first to receive your WhatsApp verification code.'
            : 'Click Send OTP first to receive your 6-digit SMS verification code.')
      );
      return;
    }

    if (otpChannel === 'whatsapp') {
      const otpErr = validateOpenWaOtpCode(otpInput);
      setOtpFieldError(otpErr);
      if (otpErr) return;

      setOpenWaBusy(true);
      const result = await verifyOpenWaOtp(mobileInput, otpInput, countryDialCode);
      setOpenWaBusy(false);
      if (result.ok && result.verified) {
        setOpenWaVerifiedPhone(result.phone || activePendingPhone);
        setOpenWaPendingPhone(null);
        setOpenWaExpiresIn(null);
        setOtpInput('');
      } else {
        setOpenWaError(result.error || 'Invalid or expired WhatsApp OTP code.');
      }
      return;
    }

    const otpErr = validateOtpCodeInput(otpInput);
    setOtpFieldError(otpErr);
    if (otpErr) return;

    await onVerifyPhoneOtp(otpInput, otpNameInput);
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetSentMessage(null);
    const errors = validateEmailAuthForm(emailMode, {
      fullName: emailFullName,
      email: emailInput,
      password: passwordInput,
    });
    setEmailErrors(errors);
    if (Object.keys(errors).length > 0) return;

    if (emailMode === 'signin') {
      await onEmailSignIn(emailInput, passwordInput);
    } else {
      await onEmailRegister(emailFullName, emailInput, passwordInput);
    }
  };

  const handleForgotPassword = async () => {
    setResetSentMessage(null);
    onClearAuthError();
    if (!validateEmail(emailInput)) {
      setEmailErrors((prev) => ({
        ...prev,
        email: 'Enter your registered email ID first to receive a password reset link.',
      }));
      return;
    }
    setEmailErrors({});
    const ok = await onSendPasswordReset(emailInput);
    if (ok) {
      setResetSentMessage(
        `Password reset link sent to ${emailInput.trim()}. Check your inbox to set a new password.`
      );
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    const validation = validateCustomerProfileForm({
      displayName,
      email: profileEmail,
      phoneNumber: profilePhone,
      defaultAddress,
      defaultCity,
      defaultPinCode,
    });
    setFormErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setIsSaving(true);
    try {
      await onSaveProfile({
        displayName,
        email: profileEmail,
        phoneNumber: profilePhone,
        defaultAddress,
        defaultCity,
        defaultPinCode,
      });
      setSaveMessage({
        ok: true,
        text: 'Saved delivery details. Future checkouts and bookings will prefill automatically.',
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('Quota exceeded')
          ? 'Daily database quota reached. Please try again tomorrow.'
          : 'Could not save your delivery details right now. Please try again.';
      setSaveMessage({ ok: false, text: msg });
    } finally {
      setIsSaving(false);
    }
  };

  if (!authReady) {
    return (
      <section className="py-12 sm:py-16 max-w-4xl mx-auto">
        <div className="rounded-2xl border border-[#EFE3E3] bg-white p-8 sm:p-12 text-center">
          <p className="text-sm text-[#755A60]">Checking customer session...</p>
        </div>
      </section>
    );
  }

  if (!authUser) {
    return (
      <section className="py-8 sm:py-12 space-y-8">
        <div className="border-b border-[#EFE3E3] pb-5 sm:pb-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            Customer Account
          </p>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-medium text-[#241115]">
            Login or Register
          </h1>
          <p className="mt-1.5 text-sm text-[#755A60] max-w-[62ch]">
            {mobileSignInAvailable
              ? 'Sign in or register with your Mobile Phone (OTP), Email ID, or continue with Google.'
              : 'Sign in with your Email ID or continue with Google.'}{' '}
            {!mobileSignInAvailable && (
              <span className="text-[#593E43]">(Mobile Phone sign-in temporarily unavailable)</span>
            )}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-stretch">
          {/* Left: Login / Register Card */}
          <div className="lg:col-span-6 rounded-2xl border border-[#EFE3E3] bg-white p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
                <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Member Access</span>
              </span>

              {requireLoginForOrder && (
                <div
                  role="status"
                  className="mt-4 rounded-xl border border-[#F2C6C6] bg-[#FDF2F4] p-3.5 text-xs text-[#7F1D1D]"
                >
                  Please sign in to place your order. Your shopping bag items are saved and will open for checkout right after you sign in.
                </div>
              )}

              {requireLoginForBooking && !requireLoginForOrder && (
                <div
                  role="status"
                  className="mt-4 rounded-xl border border-[#F2C6C6] bg-[#FDF2F4] p-3.5 text-xs text-[#7F1D1D]"
                >
                  Please sign in to confirm your studio appointment. You will return directly to Services after signing in.
                </div>
              )}

              {authError && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-[#F5C2C7] bg-[#FDF2F2] p-3.5 text-xs text-[#842029]"
                >
                  {authError}
                </div>
              )}

              {/* Sign-in Method Tabs */}
              <div
                role="tablist"
                aria-label="Sign-in method"
                className="mt-5 grid grid-cols-2 rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-1 gap-1"
              >
                <button
                  type="button"
                  role="tab"
                  disabled={!mobileSignInAvailable}
                  aria-disabled={!mobileSignInAvailable}
                  aria-selected={mobileSignInAvailable && authMethod === 'mobile'}
                  onClick={() => switchAuthMethod('mobile')}
                  className={`flex flex-col items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    !mobileSignInAvailable
                      ? 'bg-[#FAF3F4]/70 text-[#8E7379] cursor-not-allowed opacity-80'
                      : authMethod === 'mobile'
                      ? 'bg-[#B91C1C] text-white shadow-xs'
                      : 'text-[#593E43] hover:text-[#241115]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Mobile Phone</span>
                  </span>
                  {!mobileSignInAvailable ? (
                    <span className="mt-0.5 text-[10px] font-medium text-[#8E7379]">
                      Temporarily unavailable
                    </span>
                  ) : (
                    <span
                      className={`mt-0.5 text-[10px] font-medium ${
                        authMethod === 'mobile' ? 'text-white/85' : 'text-[#755A60]'
                      }`}
                    >
                      SMS OTP sign in
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMethod === 'email'}
                  onClick={() => switchAuthMethod('email')}
                  className={`flex flex-col items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                    authMethod === 'email'
                      ? 'bg-[#B91C1C] text-white shadow-xs'
                      : 'text-[#593E43] hover:text-[#241115]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Email ID</span>
                  </span>
                  <span
                    className={`mt-0.5 text-[10px] font-medium ${
                      authMethod === 'email' ? 'text-white/85' : 'text-[#755A60]'
                    }`}
                  >
                    Password sign in
                  </span>
                </button>
              </div>

              {/* Mobile Phone OTP Sign In (Temporarily Unavailable Notice) */}
              {authMethod === 'mobile' && !mobileSignInAvailable && (
                <div className="mt-5 rounded-xl border border-[#F2C6C6] bg-[#FDF2F4] p-4 space-y-2.5 text-xs text-[#7F1D1D]">
                  <p className="font-semibold text-sm text-[#241115]">
                    Mobile Phone sign-in is temporarily unavailable
                  </p>
                  <p>
                    SMS OTP sign-in is undergoing maintenance right now. Please sign in with your
                    Email ID or Google account.
                  </p>
                  <button
                    type="button"
                    onClick={() => switchAuthMethod('email')}
                    className="rounded-lg bg-[#B91C1C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#991B1B]"
                  >
                    Sign In with Email ID
                  </button>
                </div>
              )}

              {/* Mobile Phone OTP Sign In */}
              {authMethod === 'mobile' && mobileSignInAvailable && (
                <div className="mt-5 space-y-4">
                  {/* Delivery Channel Selector: SMS vs WhatsApp (OpenWA-OTP) */}
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] p-1">
                    <button
                      type="button"
                      onClick={() => switchOtpChannel('sms')}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        otpChannel === 'sms'
                          ? 'bg-white text-[#241115] border border-[#EFE3E3]'
                          : 'text-[#755A60] hover:text-[#241115]'
                      }`}
                    >
                      <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span>SMS OTP</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchOtpChannel('whatsapp')}
                      className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                        otpChannel === 'whatsapp'
                          ? 'bg-white text-[#241115] border border-[#EFE3E3]'
                          : 'text-[#755A60] hover:text-[#241115]'
                      }`}
                    >
                      <MessageCircle className="h-3 w-3 shrink-0 text-[#15803D]" aria-hidden="true" />
                      <span>WhatsApp OTP</span>
                    </button>
                  </div>

                  {otpChannel === 'whatsapp' && !openWaConfigured && (
                    <div className="rounded-xl border border-[#F2C6C6] bg-[#FDF2F4] p-3 text-[11px] text-[#7F1D1D] leading-relaxed">
                      {!openWaHasValidBaseUrl ? (
                        <>
                          <span className="font-mono-num font-semibold">OPENWA_OTP_BASE_URL</span>{' '}
                          must be a public <span className="font-mono-num font-semibold">https://</span>{' '}
                          URL (local addresses like <span className="font-mono-num">localhost:3000</span>{' '}
                          cannot be reached from this cloud app). Host OpenWA-OTP (for example on Render)
                          and save its HTTPS URL in Settings &gt; Secrets
                          {!openWaHasApiKey ? (
                            <>
                              {' '}
                              along with{' '}
                              <span className="font-mono-num font-semibold">OPENWA_OTP_API_KEY</span>
                            </>
                          ) : null}
                          , or switch to SMS OTP.
                        </>
                      ) : (
                        <>
                          WhatsApp OTP requires{' '}
                          <span className="font-mono-num font-semibold">OPENWA_OTP_API_KEY</span> in
                          Settings &gt; Secrets, or switch to SMS OTP.
                        </>
                      )}
                    </div>
                  )}

                  {otpChannel === 'whatsapp' && openWaError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#F5C2C7] bg-[#FDF2F2] p-3 text-xs text-[#842029]"
                    >
                      {openWaError}
                    </div>
                  )}

                  {otpChannel === 'whatsapp' && openWaVerifiedPhone && (
                    <div
                      role="status"
                      className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] p-4 space-y-2.5 text-xs text-[#166534]"
                    >
                      <div className="flex items-center gap-2 font-semibold text-sm text-[#14532D]">
                        <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" aria-hidden="true" />
                        <span>WhatsApp number verified</span>
                      </div>
                      <p>
                        Verified{' '}
                        <span className="font-mono-num font-semibold text-[#14532D]">
                          {openWaVerifiedPhone}
                        </span>{' '}
                        via OpenWA-OTP. Continue with Email ID or Google to access private cloud
                        order history and studio bookings.
                      </p>
                      <button
                        type="button"
                        onClick={() => switchAuthMethod('email')}
                        className="rounded-lg bg-[#241115] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#3A1E24] transition-colors"
                      >
                        Continue with Email ID
                      </button>
                    </div>
                  )}

                  <form onSubmit={handleMobileOtpSubmit} noValidate className="space-y-4">
                    {/* 1st Bar: Compact Country / Region + Mobile Phone Number */}
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label
                          htmlFor="auth-mobile"
                          className="block text-xs font-semibold text-[#241115]"
                        >
                          Country / Region &amp; Mobile Phone Number
                        </label>
                        {activePendingPhone && (
                          <button
                            type="button"
                            onClick={() => {
                              setOtpInput('');
                              setPhoneFieldError(null);
                              setOtpFieldError(null);
                              setOpenWaError(null);
                              if (otpChannel === 'whatsapp') {
                                setOpenWaPendingPhone(null);
                                setOpenWaExpiresIn(null);
                              } else {
                                onResetPhoneOtp();
                              }
                            }}
                            className="text-[11px] font-semibold text-[#B91C1C] hover:underline shrink-0"
                          >
                            Change number
                          </button>
                        )}
                      </div>

                      <div className="flex items-stretch gap-2">
                        <select
                          id="auth-country-code"
                          aria-label="Country / Region"
                          value={countryDialCode}
                          disabled={Boolean(activePendingPhone)}
                          onChange={(e) => setCountryDialCode(e.target.value)}
                          className="w-[106px] sm:w-[116px] shrink-0 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-2.5 py-2.5 text-xs font-medium text-[#241115] focus:border-[#B91C1C] focus:outline-none disabled:opacity-65"
                        >
                          {COUNTRY_CODES.map((c) => (
                            <option key={c.code} value={c.code}>
                              {c.label}
                            </option>
                          ))}
                        </select>

                        <input
                          id="auth-mobile"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          readOnly={Boolean(activePendingPhone)}
                          value={mobileInput}
                          onChange={(e) => {
                            setMobileInput(e.target.value);
                            if (phoneFieldError) setPhoneFieldError(null);
                            if (openWaError) setOpenWaError(null);
                          }}
                          placeholder={
                            countryDialCode === '+91' ? '10-digit mobile number' : 'Mobile number'
                          }
                          className="flex-1 min-w-0 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm font-mono-num text-[#241115] focus:border-[#B91C1C] focus:outline-none read-only:opacity-75"
                        />

                        <button
                          id="sign-in-button"
                          type="button"
                          onClick={() => void handleSendOtpClick()}
                          disabled={
                            activeBusy ||
                            (Boolean(activePendingPhone) && resendCooldown > 0) ||
                            (otpChannel === 'whatsapp' && !openWaConfigured)
                          }
                          className="shrink-0 rounded-lg border border-[#B91C1C] bg-white px-3 sm:px-3.5 py-2.5 text-xs font-semibold text-[#B91C1C] whitespace-nowrap transition-colors hover:bg-[#B91C1C] hover:text-white disabled:opacity-50"
                        >
                          {activeBusy && !activePendingPhone
                            ? 'Sending...'
                            : activePendingPhone
                            ? resendCooldown > 0
                              ? `Resend (${resendCooldown}s)`
                              : 'Resend OTP'
                            : 'Send OTP'}
                        </button>
                      </div>

                      {phoneFieldError && (
                        <p className="mt-1 text-xs text-[#B91C1C]">{phoneFieldError}</p>
                      )}
                      {activePendingPhone && (
                        <p className="mt-1 text-[11px] font-medium text-[#1E462A]">
                          {otpChannel === 'whatsapp'
                            ? 'WhatsApp verification code sent to '
                            : '6-digit verification code sent to '}
                          <span className="font-mono-num font-semibold">{activePendingPhone}</span>.
                          {otpChannel === 'whatsapp' && openWaExpiresIn
                            ? ` Valid for ${Math.max(1, Math.round(openWaExpiresIn / 60))} min.`
                            : ''}
                        </p>
                      )}
                    </div>

                    {/* 2nd Bar: OTP Verification */}
                    <div>
                      <label
                        htmlFor="auth-otp"
                        className="block text-xs font-semibold text-[#241115] mb-1"
                      >
                        OTP Verification
                      </label>
                      <div className="flex items-stretch gap-2">
                        <input
                          id="auth-otp"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          maxLength={otpChannel === 'whatsapp' ? 8 : 6}
                          value={otpInput}
                          onChange={(e) => {
                            const max = otpChannel === 'whatsapp' ? 8 : 6;
                            setOtpInput(e.target.value.replace(/\D/g, '').slice(0, max));
                            if (otpFieldError) setOtpFieldError(null);
                          }}
                          placeholder={
                            otpChannel === 'whatsapp'
                              ? 'Enter WhatsApp OTP'
                              : 'Enter 6-digit OTP'
                          }
                          className="flex-1 min-w-0 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm font-mono-num tracking-[0.2em] text-[#241115] placeholder:tracking-normal focus:border-[#B91C1C] focus:outline-none"
                        />
                        <button
                          type="submit"
                          disabled={activeBusy || (otpChannel === 'whatsapp' && !openWaConfigured)}
                          className="shrink-0 rounded-lg bg-[#B91C1C] px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#991B1B] disabled:opacity-60"
                        >
                          {activeBusy && activePendingPhone
                            ? 'Verifying...'
                            : otpChannel === 'whatsapp'
                            ? 'Verify WhatsApp OTP'
                            : 'Verify & Sign In'}
                        </button>
                      </div>
                      {otpFieldError && (
                        <p className="mt-1 text-xs text-[#B91C1C]">{otpFieldError}</p>
                      )}
                    </div>

                    {otpChannel === 'sms' && pendingPhoneLabel && (
                      <div>
                        <label
                          htmlFor="auth-otp-name"
                          className="block text-xs font-semibold text-[#241115] mb-1"
                        >
                          Your Name{' '}
                          <span className="font-normal text-[#755A60]">
                            (optional for new accounts)
                          </span>
                        </label>
                        <input
                          id="auth-otp-name"
                          type="text"
                          autoComplete="name"
                          value={otpNameInput}
                          onChange={(e) => setOtpNameInput(e.target.value)}
                          placeholder="Ananya Sharma"
                          className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                        />
                      </div>
                    )}
                  </form>
                </div>
              )}

              {/* Invisible Firebase reCAPTCHA anchor */}
              <div id="recaptcha-container" ref={recaptchaContainerRef} />

              {/* Email ID Sign In / Register */}
              {authMethod === 'email' && (
              <div className="mt-5 space-y-4">
                <div className="flex items-center justify-between border-b border-[#F7EAEC] pb-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#241115]">
                    <Mail className="h-3.5 w-3.5 text-[#B91C1C]" aria-hidden="true" />
                    <span>
                      {emailMode === 'signin'
                        ? 'Sign in with Email ID'
                        : 'Register with Email ID'}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => switchEmailMode(emailMode === 'signin' ? 'register' : 'signin')}
                    className="text-xs font-semibold text-[#B91C1C] hover:underline"
                  >
                    {emailMode === 'signin' ? 'Create Account' : 'Existing user? Sign In'}
                  </button>
                </div>

                {resetSentMessage && (
                  <div
                    role="status"
                    className="rounded-xl border border-[#C6DFCB] bg-[#F3FAF5] p-3 text-xs text-[#1E462A]"
                  >
                    {resetSentMessage}
                  </div>
                )}

                <form onSubmit={handleEmailSubmit} noValidate className="space-y-3.5">
                  {emailMode === 'register' && (
                    <div>
                      <label
                        htmlFor="auth-email-name"
                        className="block text-xs font-semibold text-[#241115] mb-1"
                      >
                        Full Name
                      </label>
                      <input
                        id="auth-email-name"
                        type="text"
                        autoComplete="name"
                        value={emailFullName}
                        onChange={(e) => setEmailFullName(e.target.value)}
                        placeholder="Your full name"
                        className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                      />
                      {emailErrors.fullName && (
                        <p className="mt-1 text-xs text-[#B91C1C]">{emailErrors.fullName}</p>
                      )}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="auth-email"
                      className="block text-xs font-semibold text-[#241115] mb-1"
                    >
                      Email ID
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                    />
                    {emailErrors.email && (
                      <p className="mt-1 text-xs text-[#B91C1C]">{emailErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-semibold text-[#241115]"
                      >
                        Password
                      </label>
                      {emailMode === 'signin' && (
                        <button
                          type="button"
                          onClick={handleForgotPassword}
                          disabled={isSigningIn}
                          className="text-[11px] font-semibold text-[#B91C1C] hover:underline disabled:opacity-60"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete={
                          emailMode === 'signin' ? 'current-password' : 'new-password'
                        }
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="Minimum 6 characters"
                        className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] pl-3 pr-10 py-2.5 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#755A60] hover:text-[#241115]"
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    {emailErrors.password && (
                      <p className="mt-1 text-xs text-[#B91C1C]">{emailErrors.password}</p>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isSigningIn}
                    className="w-full rounded-lg bg-[#B91C1C] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-60"
                  >
                    {isSigningIn
                      ? emailMode === 'signin'
                        ? 'Signing In...'
                        : 'Creating Account...'
                      : emailMode === 'signin'
                      ? 'Sign In with Email ID'
                      : 'Create Account'}
                  </button>
                </form>
              </div>
              )}

              {/* Google OAuth Alternative */}
              <div className="mt-6">
                <div className="relative flex items-center justify-center">
                  <div className="border-t border-[#EFE3E3] w-full" />
                  <span className="bg-white px-3 text-[11px] font-semibold uppercase tracking-wider text-[#755A60] whitespace-nowrap">
                    or continue with
                  </span>
                  <div className="border-t border-[#EFE3E3] w-full" />
                </div>

                <button
                  type="button"
                  onClick={onSignInWithGoogle}
                  disabled={isSigningIn}
                  className="mt-4 w-full inline-flex items-center justify-center gap-3 rounded-xl border border-[#E6D4D6] bg-white px-4 py-3 text-sm font-semibold text-[#241115] hover:border-[#B91C1C] hover:bg-[#FDFBF9] transition-colors disabled:opacity-50"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  Continue with Google
                </button>
              </div>
            </div>

            <div className="mt-7 pt-5 border-t border-[#F7EAEC] space-y-3">
              <p className="text-xs text-[#755A60]">
                Browsing the store is open to everyone — customer login is required before placing any order.
              </p>
              <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => onNavigateView('track-order')}
                  className="inline-flex items-center gap-1 text-[#B91C1C] hover:underline"
                >
                  <span>Track Order</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateView('catalog')}
                  className="inline-flex items-center gap-1 text-[#241115] hover:text-[#B91C1C]"
                >
                  <span>Browse Catalog</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <PWAInstallButton variant="compact" />
              </div>
            </div>
          </div>

          {/* Right: Editorial Member Benefits */}
          <div className="lg:col-span-6 rounded-2xl bg-[#3B0A14] text-[#FDFBF9] p-6 sm:p-8 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#F4D59A]">
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Inside Your Member Profile</span>
              </div>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-medium">
                One profile across online &amp; flagship studios.
              </h2>

              <div className="mt-6 space-y-5">
                <div className="border-t border-white/15 pt-4 flex items-start gap-3">
                  <Heart className="h-4 w-4 text-[#F4D59A] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="font-sans text-sm font-semibold text-white">
                      Synced Beauty Wishlist
                    </h3>
                    <p className="mt-0.5 text-xs text-[#EAD7DB] leading-relaxed">
                      Save cleansers, serums, salon haircare, and fragrances across your phone,
                      tablet, and computer.
                    </p>
                  </div>
                </div>

                <div className="border-t border-white/15 pt-4 flex items-start gap-3">
                  <MapPin className="h-4 w-4 text-[#F4D59A] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="font-sans text-sm font-semibold text-white">
                      Express Delivery Details
                    </h3>
                    <p className="mt-0.5 text-xs text-[#EAD7DB] leading-relaxed">
                      Store your default street address, city, and PIN code for one-tap checkout
                      prefill.
                    </p>
                  </div>
                </div>

                <div className="border-t border-white/15 pt-4 flex items-start gap-3">
                  <Package className="h-4 w-4 text-[#F4D59A] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="font-sans text-sm font-semibold text-white">
                      Complete Order History &amp; Invoices
                    </h3>
                    <p className="mt-0.5 text-xs text-[#EAD7DB] leading-relaxed">
                      View your latest order through every past purchase, inspect fulfillment
                      timelines, download tax invoices, and reorder favourites.
                    </p>
                  </div>
                </div>

                <div className="border-t border-white/15 pt-4 flex items-start gap-3">
                  <Calendar className="h-4 w-4 text-[#F4D59A] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="font-sans text-sm font-semibold text-white">
                      Studio Consultations
                    </h3>
                    <p className="mt-0.5 text-xs text-[#EAD7DB] leading-relaxed">
                      Keep all Bandra West, Lower Parel, Khan Market, Indiranagar &amp; Jubilee
                      Hills appointments organized in one place.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-6 pt-4 border-t border-white/15 text-xs text-[#EAD7DB]">
              {mobileSignInAvailable
                ? 'Sign in with Mobile Phone (OTP), Email ID, or Google · Protected by private owner-only account storage.'
                : 'Sign in with Email ID or Google · Mobile Phone sign-in temporarily unavailable · Protected by private owner-only account storage.'}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const primaryIdentifier =
    authUser.phoneNumber || authUser.email || profile?.phoneNumber || profile?.email || '';
  const initials = (
    profile?.displayName ||
    authUser.displayName ||
    authUser.phoneNumber ||
    authUser.email ||
    'K'
  )
    .trim()
    .slice(0, 2)
    .toUpperCase();

  return (
    <section className="py-8 sm:py-10 space-y-8">
      {/* Header + Sign Out */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EFE3E3] pb-6">
        <div className="flex items-center gap-4 min-w-0">
          {authUser.photoURL && /^https:\/\//i.test(authUser.photoURL) ? (
            <img
              src={authUser.photoURL}
              alt={profile?.displayName || authUser.displayName || 'Customer avatar'}
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-xl object-cover border border-[#EFE3E3] shrink-0"
            />
          ) : (
            <div className="h-14 w-14 rounded-xl bg-[#3B0A14] text-white flex items-center justify-center font-display text-xl font-medium shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
              Customer Account
            </p>
            <h1 className="mt-0.5 font-display text-2xl sm:text-3xl font-medium text-[#241115] truncate">
              {profile?.displayName || authUser.displayName || 'kcross india store Customer'}
            </h1>
            <p className="text-xs sm:text-sm text-[#755A60] truncate">{primaryIdentifier}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-2 rounded-lg border border-[#EFE3E3] bg-white px-4 py-2.5 text-xs font-semibold text-[#241115] transition-colors hover:border-[#241115]"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Quick Account Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() =>
            orderHistoryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          className="rounded-xl border border-[#EFE3E3] bg-white p-4 sm:p-5 flex items-center justify-between text-left transition-colors hover:border-[#B91C1C]"
        >
          <div className="min-w-0">
            <span className="text-xs text-[#755A60] block">Total Orders</span>
            <p className="mt-1 font-display text-2xl font-medium text-[#241115] tabular-nums">
              {orderSummary.totalOrders}
            </p>
          </div>
          <Package className="h-5 w-5 text-[#B91C1C] shrink-0" aria-hidden="true" />
        </button>

        <div className="rounded-xl border border-[#EFE3E3] bg-white p-4 sm:p-5 flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-xs text-[#755A60] block">Total Spent</span>
            <p className="mt-1 font-display text-2xl font-medium text-[#241115] tabular-nums truncate">
              {formatINR(orderSummary.totalSpent)}
            </p>
          </div>
          <Wallet className="h-5 w-5 text-[#B91C1C] shrink-0" aria-hidden="true" />
        </div>

        <div className="rounded-xl border border-[#EFE3E3] bg-white p-4 sm:p-5 flex items-center justify-between">
          <div className="min-w-0">
            <span className="text-xs text-[#755A60] block">Studio Appointments</span>
            <p className="mt-1 font-display text-2xl font-medium text-[#241115] tabular-nums">
              {bookings.length}
            </p>
          </div>
          <Calendar className="h-5 w-5 text-[#B91C1C] shrink-0" aria-hidden="true" />
        </div>

        <button
          type="button"
          onClick={() => onNavigateView('wishlist')}
          className="rounded-xl border border-[#EFE3E3] bg-white p-4 sm:p-5 flex items-center justify-between text-left transition-colors hover:border-[#B91C1C]"
        >
          <div className="min-w-0">
            <span className="text-xs text-[#755A60] block">Saved Wishlist</span>
            <p className="mt-1 font-display text-2xl font-medium text-[#241115] tabular-nums">
              {wishlistCount} items
            </p>
          </div>
          <Heart className="h-5 w-5 text-[#B91C1C] shrink-0" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
        {/* Saved Delivery Address Form */}
        <div className="lg:col-span-5 order-2 lg:order-1 rounded-2xl border border-[#EFE3E3] bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Express Checkout Profile</span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-medium text-[#241115]">
            Delivery Details
          </h2>
          <p className="mt-1 text-xs text-[#755A60]">
            Used to prefill shipping details at checkout. Stored privately to your account.
          </p>

          {authError && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-[#F5C2C7] bg-[#FDF2F2] p-3 text-xs text-[#842029]"
            >
              {authError}
            </div>
          )}

          {saveMessage && (
            <div
              role="status"
              className={`mt-4 rounded-xl border p-3 text-xs flex items-start gap-2 ${
                saveMessage.ok
                  ? 'border-[#C6DFCB] bg-[#F3FAF5] text-[#1E462A]'
                  : 'border-[#F5C2C7] bg-[#FDF2F2] text-[#842029]'
              }`}
            >
              {saveMessage.ok && <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />}
              <span>{saveMessage.text}</span>
            </div>
          )}

          <form onSubmit={handleProfileSubmit} noValidate className="mt-5 space-y-4">
            <div>
              <label htmlFor="prof-name" className="block text-xs font-semibold text-[#241115] mb-1">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your full name"
                className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
              />
              {formErrors.displayName && (
                <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.displayName}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="prof-email" className="block text-xs font-semibold text-[#241115] mb-1">
                  Email ID
                </label>
                <input
                  id="prof-email"
                  type="email"
                  value={profileEmail}
                  onChange={(e) => setProfileEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                />
                {formErrors.email && (
                  <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.email}</p>
                )}
              </div>

              <div>
                <label htmlFor="prof-phone" className="block text-xs font-semibold text-[#241115] mb-1">
                  Mobile Phone
                </label>
                <input
                  id="prof-phone"
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm font-mono-num text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                />
                {formErrors.phoneNumber && (
                  <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.phoneNumber}</p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="prof-address" className="block text-xs font-semibold text-[#241115] mb-1">
                Default Street Address
              </label>
              <textarea
                id="prof-address"
                rows={2}
                value={defaultAddress}
                onChange={(e) => setDefaultAddress(e.target.value)}
                placeholder="Flat / House No., Building, Street"
                className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
              />
              {formErrors.defaultAddress && (
                <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.defaultAddress}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="prof-city" className="block text-xs font-semibold text-[#241115] mb-1">
                  City
                </label>
                <input
                  id="prof-city"
                  type="text"
                  value={defaultCity}
                  onChange={(e) => setDefaultCity(e.target.value)}
                  placeholder="Mumbai"
                  className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                />
                {formErrors.defaultCity && (
                  <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.defaultCity}</p>
                )}
              </div>

              <div>
                <label htmlFor="prof-pin" className="block text-xs font-semibold text-[#241115] mb-1">
                  PIN Code
                </label>
                <input
                  id="prof-pin"
                  type="text"
                  value={defaultPinCode}
                  onChange={(e) => setDefaultPinCode(e.target.value)}
                  placeholder="400050"
                  className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-3 py-2.5 text-sm font-mono-num text-[#241115] focus:border-[#B91C1C] focus:outline-none"
                />
                {formErrors.defaultPinCode && (
                  <p className="mt-1 text-xs text-[#B91C1C]">{formErrors.defaultPinCode}</p>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={isSaving}
              className="w-full rounded-lg bg-[#B91C1C] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#991B1B] disabled:opacity-60"
            >
              {isSaving ? 'Saving Profile...' : 'Save Delivery Profile'}
            </button>
          </form>
        </div>

        {/* Right Column: Complete Order History + Studio Appointments */}
        <div className="lg:col-span-7 order-1 lg:order-2 space-y-6">
          {/* Customer Order History (Latest to All Past Orders) */}
          <div
            id="account-order-history"
            ref={orderHistoryRef}
            className="rounded-2xl border border-[#EFE3E3] bg-white p-5 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F7EAEC] pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#B91C1C]">
                  <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Orders &amp; Invoices</span>
                </div>
                <h2 className="mt-1 font-display text-2xl font-medium text-[#241115]">
                  Order History
                </h2>
                <p className="mt-0.5 text-xs text-[#755A60]">
                  {orderSummary.totalOrders > 0
                    ? `Showing your latest order through all ${orderSummary.totalOrders} past ${
                        orderSummary.totalOrders === 1 ? 'order' : 'orders'
                      }.`
                    : 'Every order placed on this account will appear here from latest to oldest.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateView('track-order')}
                className="text-xs font-semibold text-[#B91C1C] hover:underline shrink-0"
              >
                Track an Order →
              </button>
            </div>

            {orderActionBanner && (
              <div
                role="status"
                className="rounded-xl border border-[#C6DFCB] bg-[#F3FAF5] p-3 text-xs text-[#1E462A] flex items-center justify-between gap-2"
              >
                <span className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{orderActionBanner}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setOrderActionBanner(null)}
                  aria-label="Dismiss notification"
                  className="p-0.5 text-[#1E462A]/75 hover:text-[#1E462A]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {orderSummary.totalOrders === 0 ? (
              <div className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-6 sm:p-8 text-center space-y-3">
                <PackageSearch className="h-8 w-8 text-[#B91C1C] mx-auto" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="font-display text-xl font-medium text-[#241115]">
                    No orders placed yet
                  </h3>
                  <p className="text-xs text-[#755A60] max-w-[44ch] mx-auto">
                    Explore skincare, salon haircare, makeup, and fragrance edits. All your placed
                    orders and PDF tax invoices are saved automatically to your account.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateView('catalog')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#B91C1C] px-4 py-2 text-xs font-semibold text-white hover:bg-[#991B1B]"
                >
                  <span>Explore Catalog</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <>
                {/* Filter Tabs + Order Search */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div
                    role="tablist"
                    aria-label="Filter order history"
                    className="inline-flex rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] p-1 gap-1 self-start"
                  >
                    {(
                      [
                        ['all', `All (${orderSummary.totalOrders})`],
                        ['active', `In Progress (${orderSummary.activeOrders})`],
                        ['delivered', `Delivered (${orderSummary.deliveredOrders})`],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={orderFilter === key}
                        onClick={() => {
                          setOrderFilter(key);
                          setShowAllOrders(false);
                        }}
                        className={`rounded-md px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors ${
                          orderFilter === key
                            ? 'bg-[#B91C1C] text-white'
                            : 'text-[#593E43] hover:text-[#241115]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="relative flex-1 sm:max-w-[240px]">
                    <Search
                      className="h-3.5 w-3.5 text-[#755A60] absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Order #, product, city..."
                      aria-label="Search order history"
                      className="w-full rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] pl-8 pr-3 py-1.5 text-xs text-[#241115] placeholder:text-[#8E7379] focus:border-[#B91C1C] focus:outline-none"
                    />
                  </div>
                </div>

                {filteredOrders.length === 0 ? (
                  <div className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-6 text-center space-y-2.5">
                    <p className="text-sm font-medium text-[#241115]">
                      No orders match your current filter.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderFilter('all');
                        setOrderSearch('');
                      }}
                      className="text-xs font-semibold text-[#B91C1C] hover:underline"
                    >
                      Show all orders
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3.5">
                    {(showAllOrders ? filteredOrders : filteredOrders.slice(0, 6)).map((ord) => {
                      const stage = getOrderStageLabel(ord.status);
                      const itemQty = getOrderTotalItemQuantity(ord);
                      const resolvedItems = resolveOrderItemsWithCatalog(ord.items, PRODUCTS);
                      const isLatestOrder =
                        orderSummary.latestOrder?.orderNumber === ord.orderNumber;
                      const isExpanded = expandedOrderNumber === ord.orderNumber;
                      const timeline = isExpanded ? getOrderTimeline(ord) : [];
                      const reorderItems = onReorderOrder
                        ? buildReorderItems(ord, PRODUCTS)
                        : [];
                      const previewItems = isExpanded ? resolvedItems : resolvedItems.slice(0, 3);
                      const extraItemCount = isExpanded
                        ? 0
                        : Math.max(0, resolvedItems.length - previewItems.length);
                      const placedTime = !Number.isNaN(Date.parse(ord.placedAt))
                        ? new Date(ord.placedAt).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '';

                      return (
                        <article
                          key={ord.orderNumber}
                          className={`rounded-xl border p-4 sm:p-5 space-y-3 transition-colors ${
                            isLatestOrder
                              ? 'border-[#E6C4C7] bg-[#FDFBF9]'
                              : 'border-[#EFE3E3] bg-[#FDFBF9]'
                          }`}
                        >
                          {/* Top Row: Order Number + Stage + Total */}
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono-num text-sm sm:text-base font-bold text-[#241115]">
                                  {ord.orderNumber}
                                </span>
                                <span
                                  className={`text-xs font-semibold ${
                                    stage === 'Delivered' ? 'text-[#1E462A]' : 'text-[#B91C1C]'
                                  }`}
                                >
                                  · {stage}
                                </span>
                                {isLatestOrder && (
                                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B91C1C]">
                                    · Latest Order
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#755A60] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span>
                                  Placed {formatOrderDate(ord.placedAt)}
                                  {placedTime ? ` at ${placedTime}` : ''}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{ord.paymentLabel || ord.paymentMethod}</span>
                                {ord.city && (
                                  <>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {ord.city}
                                      {ord.pinCode ? ` — ${ord.pinCode}` : ''}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>

                            <div className="text-left sm:text-right shrink-0">
                              <p className="font-mono-num text-base font-bold text-[#241115]">
                                {formatINR(ord.total)}
                              </p>
                              <p className="text-xs text-[#755A60] tabular-nums">
                                {itemQty} {itemQty === 1 ? 'item' : 'items'}
                              </p>
                            </div>
                          </div>

                          {/* Compact Item Preview List */}
                          {previewItems.length > 0 && (
                            <ul className="space-y-2 border-t border-[#F7EAEC] pt-3">
                              {previewItems.map((item) => (
                                <li
                                  key={item.key}
                                  className="flex items-center justify-between gap-3 text-xs"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <ProductArt
                                      form={item.visualForm}
                                      brand={item.brand}
                                      surfaceTone={item.surfaceTone}
                                      accentTone={item.accentTone}
                                      imageUrl={item.imageUrl}
                                      imageAlt={item.name}
                                      className="h-10 w-10 rounded-lg border border-[#EFE3E3] shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <p className="font-medium text-[#241115] truncate">
                                        {item.brand} · {item.name}
                                      </p>
                                      <p className="text-[11px] text-[#755A60] truncate">
                                        {item.variantLabel} × {item.quantity}
                                      </p>
                                    </div>
                                  </div>
                                  {item.price > 0 && (
                                    <span className="font-mono-num font-semibold text-[#241115] shrink-0">
                                      {formatINR(item.price * item.quantity)}
                                    </span>
                                  )}
                                </li>
                              ))}
                              {extraItemCount > 0 && (
                                <li className="text-[11px] font-medium text-[#755A60] pl-12">
                                  + {extraItemCount} more{' '}
                                  {extraItemCount === 1 ? 'product' : 'products'} in this order
                                </li>
                              )}
                            </ul>
                          )}

                          {/* Action Bar */}
                          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#F7EAEC] pt-3">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedOrderNumber((curr) =>
                                  curr === ord.orderNumber ? null : ord.orderNumber
                                )
                              }
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#241115] hover:text-[#B91C1C]"
                            >
                              <span>{isExpanded ? 'Hide Details' : 'Order Details & Timeline'}</span>
                              <ChevronDown
                                className={`h-3.5 w-3.5 transition-transform ${
                                  isExpanded ? 'rotate-180' : ''
                                }`}
                                aria-hidden="true"
                              />
                            </button>

                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const filename = triggerOrderPdfDownload(ord, PRODUCTS);
                                  setOrderActionBanner(`Downloaded tax invoice PDF (${filename}).`);
                                }}
                                aria-label={`Download PDF invoice for order ${ord.orderNumber}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-white px-3 py-1.5 text-xs font-semibold text-[#241115] hover:border-[#B91C1C] hover:text-[#B91C1C]"
                              >
                                <FileDown className="h-3.5 w-3.5 text-[#B91C1C]" aria-hidden="true" />
                                <span>Invoice PDF</span>
                              </button>

                              {reorderItems.length > 0 && onReorderOrder && (
                                <button
                                  type="button"
                                  onClick={() => onReorderOrder(ord)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-white px-3 py-1.5 text-xs font-semibold text-[#241115] hover:border-[#241115]"
                                >
                                  <RotateCcw className="h-3.5 w-3.5 text-[#593E43]" aria-hidden="true" />
                                  <span>Buy Again</span>
                                </button>
                              )}

                              {onTrackOrder && (
                                <button
                                  type="button"
                                  onClick={() => onTrackOrder(ord.orderNumber)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#B91C1C] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#991B1B]"
                                >
                                  <span>Track</span>
                                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Expandable Order Details, Shipping & Timeline History */}
                          {isExpanded && (
                            <div className="border-t border-[#EFE3E3] pt-4 space-y-4 text-xs">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="rounded-lg border border-[#EFE3E3] bg-white p-3.5 space-y-1">
                                  <p className="font-semibold text-[#241115]">Delivery &amp; Payment</p>
                                  <p className="text-[#593E43]">{ord.customerName || profile?.displayName}</p>
                                  {ord.address && <p className="text-[#755A60]">{ord.address}</p>}
                                  <p className="text-[#755A60]">
                                    {ord.city}
                                    {ord.pinCode ? ` — ${ord.pinCode}` : ''}
                                  </p>
                                  {ord.email && <p className="text-[#755A60]">{ord.email}</p>}
                                  {ord.paymentRef && (
                                    <p className="font-mono-num text-[#755A60]">
                                      Payment Ref: {ord.paymentRef}
                                    </p>
                                  )}
                                  <p className="text-[#593E43] pt-1">{ord.estimatedDelivery}</p>
                                </div>

                                <div className="rounded-lg border border-[#EFE3E3] bg-white p-3.5 space-y-1.5">
                                  <p className="font-semibold text-[#241115]">Bill Summary</p>
                                  <div className="flex justify-between text-[#755A60]">
                                    <span>Items Subtotal</span>
                                    <span className="font-mono-num text-[#241115]">
                                      {formatINR(ord.subtotal)}
                                    </span>
                                  </div>
                                  {ord.couponDiscount > 0 && (
                                    <div className="flex justify-between text-[#1E462A]">
                                      <span>
                                        Discount{ord.couponCode ? ` (${ord.couponCode})` : ''}
                                      </span>
                                      <span className="font-mono-num">
                                        -{formatINR(ord.couponDiscount)}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex justify-between text-[#755A60]">
                                    <span>Shipping Fee</span>
                                    <span className="font-mono-num text-[#241115]">
                                      {ord.shippingFee === 0 ? 'Free' : formatINR(ord.shippingFee)}
                                    </span>
                                  </div>
                                  <div className="flex justify-between border-t border-[#F7EAEC] pt-1.5 font-semibold text-[#241115]">
                                    <span>Order Total</span>
                                    <span className="font-mono-num">{formatINR(ord.total)}</span>
                                  </div>
                                </div>
                              </div>

                              {/* 4-Stage Fulfillment History */}
                              <div className="rounded-lg border border-[#EFE3E3] bg-white p-3.5 space-y-2.5">
                                <p className="font-semibold text-[#241115]">Fulfillment History</p>
                                <ol className="space-y-2">
                                  {timeline.map((step) => {
                                    const isDone = step.state === 'completed';
                                    const isCurr = step.state === 'current';
                                    return (
                                      <li
                                        key={step.stage}
                                        className="flex items-start justify-between gap-3"
                                      >
                                        <div className="flex items-start gap-2.5 min-w-0">
                                          <span
                                            className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] font-bold ${
                                              isDone
                                                ? 'border-[#1E462A] bg-[#1E462A] text-white'
                                                : isCurr
                                                ? 'border-[#B91C1C] bg-[#FDF2F4] text-[#B91C1C]'
                                                : 'border-[#EFE3E3] bg-[#FDFBF9] text-[#8E7379]'
                                            }`}
                                          >
                                            {isDone ? (
                                              <Check className="h-3 w-3" aria-hidden="true" />
                                            ) : (
                                              <Clock className="h-3 w-3" aria-hidden="true" />
                                            )}
                                          </span>
                                          <div className="min-w-0">
                                            <p
                                              className={`font-semibold ${
                                                step.state === 'upcoming'
                                                  ? 'text-[#8E7379]'
                                                  : 'text-[#241115]'
                                              }`}
                                            >
                                              {step.stage}
                                            </p>
                                            <p className="text-[11px] text-[#755A60]">
                                              {step.description}
                                            </p>
                                          </div>
                                        </div>
                                        {step.timestamp && (
                                          <span className="font-mono-num text-[11px] text-[#755A60] shrink-0">
                                            {formatOrderDate(step.timestamp)}
                                          </span>
                                        )}
                                      </li>
                                    );
                                  })}
                                </ol>
                              </div>
                            </div>
                          )}
                        </article>
                      );
                    })}

                    {filteredOrders.length > 6 && (
                      <div className="pt-1 text-center">
                        <button
                          type="button"
                          onClick={() => setShowAllOrders((prev) => !prev)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[#EFE3E3] bg-[#FDFBF9] px-4 py-2 text-xs font-semibold text-[#241115] hover:border-[#B91C1C] hover:text-[#B91C1C]"
                        >
                          <span>
                            {showAllOrders
                              ? 'Show Latest 6 Orders'
                              : `Show All ${filteredOrders.length} Orders`}
                          </span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform ${
                              showAllOrders ? 'rotate-180' : ''
                            }`}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Studio Appointments */}
          <div className="rounded-2xl border border-[#EFE3E3] bg-white p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-2xl font-medium text-[#241115]">
                Studio Appointments
              </h2>
              <button
                type="button"
                onClick={() => onNavigateView('services')}
                className="text-xs font-semibold text-[#B91C1C] hover:underline"
              >
                Book Consultation →
              </button>
            </div>

            {bookings.length === 0 ? (
              <p className="text-sm text-[#755A60] py-4">
                No upcoming consultations booked yet. Reserve a complimentary skin, shade-match, or
                fragrance session at our studios.
              </p>
            ) : (
              <div className="space-y-3">
                {bookings.slice(0, 5).map((b) => (
                  <div
                    key={b.id}
                    className="rounded-xl border border-[#EFE3E3] bg-[#FDFBF9] p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs text-[#755A60]">
                        <span className="font-mono-num font-semibold text-[#241115]">{b.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-[#2E6F40]">{b.status}</span>
                      </div>
                      <p className="mt-1 text-sm font-semibold text-[#241115]">{b.serviceName}</p>
                      <p className="text-xs text-[#755A60]">{b.storeName}</p>
                    </div>
                    <div className="flex items-center gap-3 ml-auto">
                      <div className="text-right text-xs text-[#241115] tabular-nums">
                        <p className="font-semibold">{b.date}</p>
                        <p className="text-[#755A60]">{b.timeSlot}</p>
                      </div>
                      {onDeleteBooking && (
                        <button
                          type="button"
                          onClick={() => onDeleteBooking(b.id)}
                          aria-label={`Delete appointment ${b.id}`}
                          title="Delete appointment"
                          className="p-2 rounded-lg border border-transparent text-[#755A60] hover:text-[#B91C1C] hover:bg-[#FDF2F2] hover:border-[#F5C2C7] transition-colors shrink-0"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

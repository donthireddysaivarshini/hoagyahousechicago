import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useCart } from "../../context/CartContext";
import { useAuth, type SavedAddressItem } from "../../context/AuthContext";
import { useLoyalty } from "../../context/LoyaltyContext";
import {
  APIError,
  calculateCart,
  CartLoyaltySummary,
  createCheckoutOrder,
  createHostedCheckout,
  createSavedAddress,
  getPaymentConfig,
  resolveMediaUrl,
  saveGuestOrderNumber,
  validateCoupon,
  verifyHostedCheckout,
} from "../../services/api";
import "../../styles/customer-pages.css";
import { DeliveryMapModal, MapPickedLocation } from "../../components/common/DeliveryMapModal";

export interface PlacedOrderData {
  orderId: string;
  timestamp: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  fulfillmentType: "PICKUP" | "DELIVERY";
  deliveryAddress: string;
  orderNotes: string;
  subtotal: number;
  tax: number;
  deliveryFee: number;
  total: number;
  items: any[];
}

interface CheckoutPageProps {
  onBackToMenu: () => void;
  onOrderSuccess: (order: PlacedOrderData) => void;
  onNavigateAuth?: () => void;
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  onBackToMenu,
  onOrderSuccess,
  onNavigateAuth,
}) => {
  const {
    items,
    subtotal,
    clearCart,
    showToast,
    activePromoCode,
    setActivePromoCode,
    rewardRedemptions,
    removeRewardRedemption,
    totalCount,
  } = useCart();
  const { user, isAuthenticated, refreshUser } = useAuth();
  const { refreshLoyalty } = useLoyalty();
  const [liveLoyalty, setLiveLoyalty] = useState<CartLoyaltySummary | null>(null);

  const [fulfillmentType, setFulfillmentType] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryZip, setDeliveryZip] = useState("");
  const [selectedAddressId, setSelectedAddressId] = useState<number | "new">("new");
  const [isSavingAddress, setIsSavingAddress] = useState(false);
  const [orderNotes, setOrderNotes] = useState("");

  const lastAuthedEmailRef = React.useRef<string | null>(null);
  useEffect(() => {
    if (!user) {
      if (lastAuthedEmailRef.current) {
        setCustomerName("");
        setCustomerEmail("");
        setCustomerPhone("");
        setSelectedAddressId("new");
        lastAuthedEmailRef.current = null;
      }
      return;
    }
    lastAuthedEmailRef.current = user.email || null;
    setCustomerName((prev) => prev || user.full_name || "");
    setCustomerEmail((prev) => prev || user.email || "");
    setCustomerPhone((prev) => prev || user.phone_number || "");
    const defaultAddr =
      user.saved_addresses?.find((a) => a.is_default) || user.saved_addresses?.[0];
    if (defaultAddr && !deliveryAddress) {
      setSelectedAddressId(defaultAddr.id);
      setDeliveryAddress(
        [defaultAddr.street_address, defaultAddr.apartment_suite].filter(Boolean).join(", ")
      );
      setDeliveryZip(defaultAddr.postal_code || "");
      if (defaultAddr.latitude && defaultAddr.longitude) {
        setGpsCoords({ lat: Number(defaultAddr.latitude), lng: Number(defaultAddr.longitude) });
      }
    }
  }, [user, deliveryAddress]);

  // Clover Hosted Checkout state
  const [paymentEnvLabel, setPaymentEnvLabel] = useState("Clover Checkout");
  const [configError, setConfigError] = useState<string | null>(null);
  const [pendingSession, setPendingSession] = useState<{
    orderId: number;
    orderNumber: string;
    checkoutSessionId: string;
    checkoutUrl: string;
    orderData: PlacedOrderData;
  } | null>(null);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [deliveryZoneError, setDeliveryZoneError] = useState<string | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isMapModalOpen, setIsMapModalOpen] = useState(false);
  const [mapAutoLocate, setMapAutoLocate] = useState(false);
  const [backendConfig, setBackendConfig] = useState<{
    taxRate: number;
    deliveryFee: number;
    deliveryRadiusMiles: number;
  }>({
    taxRate: 0.1025,
    deliveryFee: 3.99,
    deliveryRadiusMiles: 3.0,
  });
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState(activePromoCode || "");
  const [appliedCoupon, setAppliedCoupon] = useState<string>("");
  const [couponFeedback, setCouponFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (!activePromoCode || subtotal <= 0) return;
    setCouponInput(activePromoCode);
    let mounted = true;
    validateCoupon(activePromoCode, subtotal)
      .then((res) => {
        if (!mounted) return;
        setAppliedCoupon(res.code);
        setCouponFeedback({ ok: true, msg: res.message || `Applied ${res.code}` });
      })
      .catch((err: any) => {
        if (!mounted) return;
        setAppliedCoupon("");
        setCouponFeedback({ ok: false, msg: err?.message || `Promo ${activePromoCode} could not be applied yet.` });
      });
    return () => {
      mounted = false;
    };
  }, [activePromoCode, subtotal]);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [livePricing, setLivePricing] = useState<{
    subtotal: number;
    discount: number;
    tax: number;
    deliveryFee: number;
    total: number;
    distanceMiles: number;
    latitude?: number | null;
    longitude?: number | null;
    matchedAddress?: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const formatUSPhone = (raw: string): string => {
    let digits = raw.replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) {
      digits = digits.slice(1);
    }
    digits = digits.slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `(${digits.slice(0, 3)}) ${digits.slice(3)}`;
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  };

  const getUSPhoneDigits = (raw: string): string => {
    let digits = raw.replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("1")) {
      digits = digits.slice(1);
    }
    return digits;
  };

  const handleOpenMapPicker = (autoGps = false) => {
    setMapAutoLocate(autoGps);
    setIsMapModalOpen(true);
  };

  const handleConfirmMapPin = (loc: MapPickedLocation) => {
    setIsMapModalOpen(false);
    setSelectedAddressId("new");
    setGpsCoords({ lat: loc.lat, lng: loc.lng });
    const nextStreet =
      loc.street?.trim() ||
      loc.matchedAddress?.trim() ||
      `Pinned (${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)})`;
    setDeliveryAddress(nextStreet);
    if (loc.zipCode?.trim()) {
      setDeliveryZip(loc.zipCode.trim());
    }
    setDeliveryZoneError(
      loc.eligible
        ? null
        : `Selected map pin is ${loc.distanceMiles} miles away (outside ${backendConfig.deliveryRadiusMiles}-mile delivery zone).`
    );
    setCheckoutError(null);
  };

  const handleSelectSavedAddress = (addr: SavedAddressItem) => {
    setSelectedAddressId(addr.id);
    setDeliveryAddress(
      [addr.street_address, addr.apartment_suite].filter(Boolean).join(", ")
    );
    setDeliveryZip(addr.postal_code || "");
    if (addr.latitude && addr.longitude) {
      setGpsCoords({ lat: Number(addr.latitude), lng: Number(addr.longitude) });
    } else {
      setGpsCoords(null);
    }
    setDeliveryZoneError(null);
    setCheckoutError(null);
  };

  const handleSaveCurrentAddress = async () => {
    if (!user || !deliveryAddress.trim() || !deliveryZip.trim()) return;
    setIsSavingAddress(true);
    try {
      const saved = await createSavedAddress({
        label: user.saved_addresses?.length ? "Other" : "Home",
        street_address: deliveryAddress.trim(),
        city: "Chicago",
        state: "IL",
        postal_code: deliveryZip.trim(),
        latitude: gpsCoords?.lat ?? livePricing?.latitude ?? null,
        longitude: gpsCoords?.lng ?? livePricing?.longitude ?? null,
        is_default: !user.saved_addresses || user.saved_addresses.length === 0,
      });
      await refreshUser();
      if (saved?.id) setSelectedAddressId(saved.id);
      showToast("Delivery address saved to your account!");
    } catch (err: any) {
      setCheckoutError(err?.message || "Could not save address to account.");
    } finally {
      setIsSavingAddress(false);
    }
  };

  // Load Clover environment status (Sandbox vs Live) and surface cancel/failure notices if redirected back
  useEffect(() => {
    let active = true;
    document.querySelectorAll(".clover-footer").forEach((el) => {
      (el as HTMLElement).style.display = "none";
    });

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const statusParam = params.get("clover_status");
      if (statusParam === "cancelled") {
        setCheckoutError("Payment was cancelled on Clover. You can review your details and try again.");
      } else if (statusParam === "failed") {
        setCheckoutError("Payment did not complete on Clover. Please check your card or try another payment method.");
      }
    }

    const loadPaymentConfig = () => {
      getPaymentConfig()
        .then((cfg) => {
          if (!active) return;
          setPaymentEnvLabel(cfg.env === "production" ? "Clover Live" : "Clover Sandbox");
          setBackendConfig({
            taxRate: typeof cfg.taxRate === "number" ? cfg.taxRate : 0.1025,
            deliveryFee: typeof cfg.deliveryFee === "number" ? cfg.deliveryFee : 3.99,
            deliveryRadiusMiles: typeof cfg.deliveryRadiusMiles === "number" ? cfg.deliveryRadiusMiles : 3.0,
          });
          setConfigError(null);
        })
        .catch(() => {
          if (active) setConfigError("Unable to load Clover payment configuration from backend.");
        });
    };

    loadPaymentConfig();
    const onFocus = () => loadPaymentConfig();
    window.addEventListener("focus", onFocus);

    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const finalizePaidOrder = useCallback(
    (orderData: PlacedOrderData) => {
      if (typeof window !== "undefined") {
        localStorage.removeItem("hoagy_pending_clover_order");
        if (isAuthenticated) {
          localStorage.setItem("hoagy_user_email", orderData.customerEmail);
        } else {
          saveGuestOrderNumber(orderData.orderId);
        }
      }
      setPendingSession(null);
      setIsVerifyingPayment(false);
      clearCart();
      refreshLoyalty().catch(() => {});
      onOrderSuccess(orderData);
    },
    [clearCart, isAuthenticated, onOrderSuccess, refreshLoyalty]
  );

  // Poll backend for Clover Hosted Checkout payment completion when a local checkout tab is open
  useEffect(() => {
    if (!pendingSession) return;
    let active = true;
    const checkStatus = async () => {
      try {
        const res = await verifyHostedCheckout({
          order_id: pendingSession.orderId,
          order_number: pendingSession.orderNumber,
          checkout_session_id: pendingSession.checkoutSessionId,
        });
        if (active && res.paid) {
          finalizePaidOrder(pendingSession.orderData);
        }
      } catch {
        // Keep polling gently until confirmed or cancelled
      }
    };
    const interval = setInterval(checkStatus, 4000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [pendingSession, finalizePaidOrder]);

  const handleManualVerifyPayment = async () => {
    if (!pendingSession) return;
    setIsVerifyingPayment(true);
    setCheckoutError(null);
    try {
      const res = await verifyHostedCheckout({
        order_id: pendingSession.orderId,
        order_number: pendingSession.orderNumber,
        checkout_session_id: pendingSession.checkoutSessionId,
      });
      if (res.paid) {
        finalizePaidOrder(pendingSession.orderData);
      } else {
        setCheckoutError(
          "Payment has not shown as completed in Clover yet. Finish paying in the Clover tab, then click Check Payment Status again."
        );
      }
    } catch (err: any) {
      setCheckoutError(err?.message || "Could not check Clover payment status right now.");
    } finally {
      setIsVerifyingPayment(false);
    }
  };

  const apiCartItems = useMemo(
    () =>
      items.map((it) => ({
        productId: it.productId || it.slug || it.id,
        variantId: it.variantId,
        name: it.name,
        quantity: it.quantity,
        selectedOptions: it.selectedOptions || [],
        modifier_ids: it.modifierIds || [],
      })),
    [items]
  );

  const apiRewardRedemptions = useMemo(
    () =>
      rewardRedemptions.map((r) => ({
        rewardId: r.rewardId,
        modifierIds: r.modifierIds || [],
      })),
    [rewardRedemptions]
  );

  // Sync live tax, coupon discount, loyalty points, and 3-mile Chicago delivery boundary with Django
  useEffect(() => {
    if (items.length === 0 && rewardRedemptions.length === 0) return;
    let active = true;
    const timer = setTimeout(() => {
      calculateCart({
        items: apiCartItems,
        rewardRedemptions: apiRewardRedemptions,
        fulfillmentType,
        deliveryAddress:
          fulfillmentType === "DELIVERY"
            ? {
                street: deliveryAddress,
                city: deliveryZip.trim().startsWith("606") ? "Chicago" : "",
                state: deliveryZip.trim().startsWith("606") ? "IL" : "",
                zipCode: deliveryZip,
                ...(gpsCoords ? { latitude: gpsCoords.lat, longitude: gpsCoords.lng } : {}),
              }
            : undefined,
        couponCode: appliedCoupon || undefined,
      })
        .then((res) => {
          if (!active) return;
          setDeliveryZoneError(null);
          setCheckoutError(null);
          if (res.loyalty) setLiveLoyalty(res.loyalty);
          setBackendConfig((prev) => ({
            taxRate: typeof res.summary.taxRate === "number" ? res.summary.taxRate : prev.taxRate,
            deliveryFee:
              fulfillmentType === "DELIVERY" && typeof res.summary.deliveryFee === "number"
                ? res.summary.deliveryFee
                : prev.deliveryFee,
            deliveryRadiusMiles:
              typeof res.maxAllowedMiles === "number" ? res.maxAllowedMiles : prev.deliveryRadiusMiles,
          }));
          setLivePricing({
            subtotal: res.summary.subtotal,
            discount: res.summary.discountAmount,
            tax: res.summary.taxAmount,
            deliveryFee: res.summary.deliveryFee,
            total: res.summary.grandTotal,
            distanceMiles: res.deliveryDistanceMiles,
            latitude: res.deliveryLatitude ?? gpsCoords?.lat ?? null,
            longitude: res.deliveryLongitude ?? gpsCoords?.lng ?? null,
            matchedAddress: res.matchedAddress,
          });
        })
        .catch((err) => {
          if (!active) return;
          if (err instanceof APIError && err.data?.errorCode === "OUT_OF_DELIVERY_ZONE") {
            setDeliveryZoneError(err.message);
            setCheckoutError(err.message);
            if (err.data.breakdown?.summary) {
              const s = err.data.breakdown.summary;
              setLivePricing({
                subtotal: s.subtotal,
                discount: s.discountAmount || 0,
                tax: s.taxAmount,
                deliveryFee: s.deliveryFee,
                total: s.grandTotal,
                distanceMiles: err.data.calculatedDistanceMiles || 0,
                latitude: err.data.breakdown?.deliveryLatitude ?? gpsCoords?.lat ?? null,
                longitude: err.data.breakdown?.deliveryLongitude ?? gpsCoords?.lng ?? null,
                matchedAddress: err.data.breakdown?.matchedAddress,
              });
            }
          }
        });
    }, 300);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [apiCartItems, apiRewardRedemptions, fulfillmentType, deliveryAddress, deliveryZip, gpsCoords, appliedCoupon, items.length, rewardRedemptions.length]);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setAppliedCoupon("");
      setActivePromoCode("");
      setCouponFeedback(null);
      return;
    }
    try {
      const res = await validateCoupon(code, subtotal);
      setAppliedCoupon(res.code);
      setActivePromoCode(res.code);
      setCouponFeedback({ ok: true, msg: res.message || `Applied ${res.code}` });
    } catch (err: any) {
      setAppliedCoupon("");
      setActivePromoCode("");
      setCouponFeedback({ ok: false, msg: err?.message || "Invalid coupon code." });
    }
  };

  // Calculations (100% live Django values, using backend config rates while recalculating)
  const taxRate = backendConfig.taxRate;
  const displaySubtotal = livePricing ? livePricing.subtotal : subtotal;
  const displayDiscount = livePricing ? livePricing.discount : 0;
  const displayTax = livePricing ? livePricing.tax : subtotal * taxRate;
  const deliveryFee = livePricing
    ? livePricing.deliveryFee
    : fulfillmentType === "DELIVERY"
    ? backendConfig.deliveryFee
    : 0.0;
  const grandTotal = livePricing ? livePricing.total : displaySubtotal - displayDiscount + displayTax + deliveryFee;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0 && rewardRedemptions.length === 0) return;

    const phoneDigits = getUSPhoneDigits(customerPhone);
    if (phoneDigits.length !== 10) {
      const msg = "Please enter a valid 10-digit US phone number (+1 XXX-XXX-XXXX).";
      setPhoneError(msg);
      setCheckoutError(msg);
      return;
    }
    setPhoneError(null);

    setIsSubmitting(true);
    setCheckoutError(null);

    const fullAddress =
      fulfillmentType === "DELIVERY"
        ? `${deliveryAddress}, ${deliveryZip.trim().startsWith("606") ? "Chicago, IL " : ""}${deliveryZip} (within 3-mile delivery radius)`
        : "Store Pickup: 7116 S Yates Blvd, Chicago, IL 60649";

    try {
      // 1. Validate cart & 3-mile boundary & loyalty rewards and create ApplicationOrder on Django
      const created = await createCheckoutOrder({
        customer_name: customerName,
        customer_email: customerEmail,
        customer_phone: `+1 ${formatUSPhone(phoneDigits)}`,
        fulfillment_type: fulfillmentType,
        delivery_address:
          fulfillmentType === "DELIVERY"
            ? {
                street: deliveryAddress,
                city: deliveryZip.trim().startsWith("606") ? "Chicago" : "",
                state: deliveryZip.trim().startsWith("606") ? "IL" : "",
                zipCode: deliveryZip,
                ...(gpsCoords ? { latitude: gpsCoords.lat, longitude: gpsCoords.lng } : {}),
              }
            : fullAddress,
        coupon_code: appliedCoupon || undefined,
        order_notes: orderNotes,
        items: apiCartItems,
        rewardRedemptions: apiRewardRedemptions,
      });

      const placedItemsSnapshot = [
        ...items,
        ...rewardRedemptions.map((rw) => ({
          id: `reward-${rw.rewardId}`,
          name: `★ ${rw.name} (FREE REWARD)`,
          quantity: 1,
          numericPrice: rw.paidExtraPrice || 0,
          img: rw.imageUrl,
          selectedOptions: rw.selectedOptions || [],
        })),
      ];

      const pendingOrderData: PlacedOrderData = {
        orderId: created.orderNumber,
        timestamp: new Date().toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          hour: "numeric",
          minute: "numeric",
          hour12: true,
        }),
        customerName,
        customerEmail,
        customerPhone: `+1 ${formatUSPhone(phoneDigits)}`,
        fulfillmentType,
        deliveryAddress: fullAddress,
        orderNotes,
        subtotal: created.summary.subtotal,
        tax: created.summary.taxAmount,
        deliveryFee: created.summary.deliveryFee,
        total: created.summary.grandTotal,
        items: placedItemsSnapshot,
      };

      // Zero-dollar Store Pickup reward-only orders confirm immediately without Clover
      if (created.requiresPayment === false) {
        setIsSubmitting(false);
        finalizePaidOrder(pendingOrderData);
        return;
      }

      // 2. Request a Clover Hosted Checkout URL (supports Card, Google Pay, Apple Pay on Clover)
      const origin = typeof window !== "undefined" ? window.location.origin : "";
      const session = await createHostedCheckout({
        order_id: created.orderId,
        order_number: created.orderNumber,
        success_url: origin.startsWith("https://")
          ? `${origin}/confirmation?order=${encodeURIComponent(created.orderNumber)}`
          : undefined,
        failure_url: origin.startsWith("https://")
          ? `${origin}/checkout?clover_status=failed&order=${encodeURIComponent(created.orderNumber)}`
          : undefined,
        cancel_url: origin.startsWith("https://")
          ? `${origin}/checkout?clover_status=cancelled&order=${encodeURIComponent(created.orderNumber)}`
          : undefined,
      });

      if (typeof window !== "undefined") {
        localStorage.setItem(
          "hoagy_pending_clover_order",
          JSON.stringify({
            orderId: created.orderId,
            orderNumber: created.orderNumber,
            checkoutSessionId: session.checkoutSessionId,
            orderData: pendingOrderData,
          })
        );
        if (isAuthenticated) {
          localStorage.setItem("hoagy_user_email", customerEmail);
        } else {
          saveGuestOrderNumber(created.orderNumber);
        }
      }

      setIsSubmitting(false);

      // Live HTTPS redirect flows directly to Clover and returns to /confirmation?order=...
      if (session.hasHttpsRedirect && typeof window !== "undefined") {
        window.location.assign(session.checkoutUrl);
        return;
      }

      // Local http://localhost dev: Clover disallows http redirectUrls, so open Clover checkout in a tab and verify automatically
      if (typeof window !== "undefined") {
        window.open(session.checkoutUrl, "_blank", "noopener");
      }
      setPendingSession({
        orderId: created.orderId,
        orderNumber: created.orderNumber,
        checkoutSessionId: session.checkoutSessionId,
        checkoutUrl: session.checkoutUrl,
        orderData: pendingOrderData,
      });
    } catch (err: any) {
      setCheckoutError(
        err?.message || "Unable to open Clover Hosted Checkout. Please check your details and try again."
      );
      setIsSubmitting(false);
    }
  };

  if (items.length === 0 && rewardRedemptions.length === 0) {
    return (
      <div className="customer-page-container">
        <div className="customer-page-inner" style={{ textAlign: "center", padding: "80px 20px" }}>
          <div className="customer-page-badge">Checkout</div>
          <h1 className="customer-page-title">Your Basket is Empty</h1>
          <p className="customer-page-subtitle" style={{ margin: "12px auto 28px" }}>
            Add delicious flame-seared burgers, Philly steaks, and hoagies before proceeding to checkout.
          </p>
          <button
            type="button"
            className="orders-action-btn orders-action-btn--primary"
            style={{ maxWidth: "260px", margin: "0 auto" }}
            onClick={onBackToMenu}
          >
            ← Explore Our Menu
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="customer-page-container" id="checkoutPage">
      <div className="customer-page-inner">
        {/* Page Header */}
        <div className="customer-page-header">
          <div className="customer-page-badge">Hoagy House Chicago · Checkout</div>
          <h1 className="customer-page-title">Finalize Your Order</h1>
          <p className="customer-page-subtitle">
            Confirm your fulfillment preference, contact information, and review your order total.
          </p>
        </div>

        {/* Main 2-Column Grid */}
        <form onSubmit={handleSubmitOrder}>
          <div className="checkout-grid">
            {/* Left Column: Fulfillment, Contact, Schedule Notice, Payment */}
            <div className="checkout-main-col">
              {/* Card 1: Fulfillment Type */}
              <div className="checkout-card">
                <h2 className="checkout-card__title">
                  <span className="checkout-card__title-num">1</span>
                  <span>Fulfillment Method</span>
                </h2>

                <div className="fulfillment-tabs">
                  <div
                    className={`fulfillment-tab ${fulfillmentType === "PICKUP" ? "is-active" : ""}`}
                    onClick={() => setFulfillmentType("PICKUP")}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setFulfillmentType("PICKUP");
                    }}
                  >
                    <div className="fulfillment-tab__header">
                      <span className="fulfillment-tab__name">Store Pickup</span>
                      {fulfillmentType === "PICKUP" && (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffb834" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </div>
                    <span className="fulfillment-tab__desc">Pick up fresh at 7116 S Yates Blvd</span>
                  </div>

                  <div
                    className={`fulfillment-tab ${fulfillmentType === "DELIVERY" ? "is-active" : ""}`}
                    onClick={() => setFulfillmentType("DELIVERY")}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setFulfillmentType("DELIVERY");
                    }}
                  >
                    <div className="fulfillment-tab__header">
                      <span className="fulfillment-tab__name">Local Delivery</span>
                      {fulfillmentType === "DELIVERY" && (
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#ffb834" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                      )}
                    </div>
                    <span className="fulfillment-tab__desc">
                      Within {backendConfig.deliveryRadiusMiles} miles (${backendConfig.deliveryFee.toFixed(2)} fee)
                    </span>
                  </div>
                </div>

                {fulfillmentType === "PICKUP" ? (
                  <div className="pickup-info-box">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#b85200"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      style={{ flexShrink: 0, marginTop: "2px" }}
                    >
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <div>
                      <strong style={{ color: "#18120e" }}>Hoagy House South Side Chicago</strong>
                      <div>7116 S Yates Blvd, Chicago, IL 60649</div>
                      <div style={{ marginTop: "4px", color: "#b85200", fontWeight: 600 }}>
                        Estimated ready time: 15–25 minutes
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="delivery-fields">
                    {/* Saved Addresses Picker for Logged-In Customers */}
                    {user && user.saved_addresses && user.saved_addresses.length > 0 && (
                      <div style={{ marginBottom: "14px" }}>
                        <div className="form-label" style={{ marginBottom: "6px" }}>
                          Saved Delivery Addresses
                        </div>
                        <div style={{ display: "grid", gap: "8px" }}>
                          {user.saved_addresses.map((addr) => {
                            const isPicked = selectedAddressId === addr.id;
                            return (
                              <button
                                key={addr.id}
                                type="button"
                                onClick={() => handleSelectSavedAddress(addr)}
                                style={{
                                  textAlign: "left",
                                  padding: "10px 12px",
                                  borderRadius: "10px",
                                  border: isPicked
                                    ? "1.5px solid #d97706"
                                    : "1px solid rgba(28, 21, 16, 0.12)",
                                  background: isPicked ? "#fff8ed" : "#fbf8f4",
                                  cursor: "pointer",
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: "8px",
                                }}
                              >
                                <div>
                                  <div style={{ fontWeight: 700, fontSize: "0.82rem", color: "#b85200" }}>
                                    {addr.label} {addr.is_default ? "· Default" : ""}
                                  </div>
                                  <div style={{ fontSize: "0.8rem", color: "#18120e" }}>
                                    {addr.street_address}
                                    {addr.apartment_suite ? `, ${addr.apartment_suite}` : ""} ({addr.postal_code})
                                  </div>
                                </div>
                                <span style={{ fontSize: "0.74rem", fontWeight: 700, color: isPicked ? "#b85200" : "#5c5249" }}>
                                  {isPicked ? "Selected ✓" : "Use"}
                                </span>
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAddressId("new");
                              setDeliveryAddress("");
                              setDeliveryZip("");
                              setGpsCoords(null);
                            }}
                            style={{
                              textAlign: "left",
                              padding: "8px 12px",
                              borderRadius: "10px",
                              border:
                                selectedAddressId === "new"
                                  ? "1.5px solid #d97706"
                                  : "1px dashed rgba(28, 21, 16, 0.2)",
                              background: selectedAddressId === "new" ? "#fff8ed" : "#ffffff",
                              cursor: "pointer",
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              color: "#4a3e34",
                            }}
                          >
                            + Enter a New Delivery Address
                          </button>
                        </div>
                      </div>
                    )}

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "8px",
                        marginBottom: "10px",
                      }}
                    >
                      <span style={{ fontSize: "0.78rem", color: "#5c5249" }}>
                        Verified within {backendConfig.deliveryRadiusMiles} driving miles
                      </span>
                      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => handleOpenMapPicker(false)}
                          className="orders-action-btn orders-action-btn--secondary"
                          style={{
                            minHeight: "34px",
                            height: "34px",
                            padding: "0 12px",
                            fontSize: "0.75rem",
                          }}
                        >
                          Pick Pin on Map
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenMapPicker(true)}
                          className="orders-action-btn orders-action-btn--secondary"
                          style={{
                            minHeight: "34px",
                            height: "34px",
                            padding: "0 12px",
                            fontSize: "0.75rem",
                          }}
                        >
                          {gpsCoords
                            ? `GPS Pin (${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lng.toFixed(4)})`
                            : "Use My GPS Location"}
                        </button>
                      </div>
                    </div>
                    <div className="form-group" style={{ marginBottom: "12px" }}>
                      <label className="form-label" htmlFor="delivery-address">
                        Delivery Street Address (within 3 miles)
                      </label>
                      <input
                        id="delivery-address"
                        type="text"
                        required
                        className="form-input"
                        placeholder="7300 S Shore Dr, Apt 2B"
                        value={deliveryAddress}
                        onChange={(e) => {
                          setSelectedAddressId("new");
                          setGpsCoords(null);
                          setDeliveryAddress(e.target.value);
                        }}
                      />
                    </div>
                    <div className="form-row two-col">
                      <div className="form-group">
                        <label className="form-label" htmlFor="delivery-city">City / Area</label>
                        <input
                          id="delivery-city"
                          type="text"
                          disabled
                          className="form-input form-input--disabled"
                          value="Chicago, IL (Local Zone)"
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label" htmlFor="delivery-zip">5-Digit US ZIP Code</label>
                        <input
                          id="delivery-zip"
                          type="text"
                          inputMode="numeric"
                          required
                          className="form-input"
                          placeholder="60649"
                          value={deliveryZip}
                          onChange={(e) => {
                            setSelectedAddressId("new");
                            setGpsCoords(null);
                            setDeliveryZip(e.target.value);
                          }}
                        />
                      </div>
                    </div>
                    {user &&
                      selectedAddressId === "new" &&
                      deliveryAddress.trim().length > 4 &&
                      deliveryZip.trim().length === 5 &&
                      (user.saved_addresses?.length || 0) < 3 && (
                        <div style={{ marginTop: "8px" }}>
                          <button
                            type="button"
                            onClick={handleSaveCurrentAddress}
                            disabled={isSavingAddress}
                            className="orders-action-btn orders-action-btn--secondary"
                            style={{ height: "34px", minHeight: "34px", padding: "0 12px", fontSize: "0.75rem" }}
                          >
                            {isSavingAddress ? "Saving..." : "+ Save This Address to My Account"}
                          </button>
                        </div>
                      )}
                    {deliveryZoneError ? (
                      <div
                        role="alert"
                        style={{
                          marginTop: "10px",
                          backgroundColor: "rgba(220, 38, 38, 0.08)",
                          border: "1px solid rgba(220, 38, 38, 0.35)",
                          color: "#b91c1c",
                          borderRadius: "8px",
                          padding: "10px 12px",
                          fontSize: "0.82rem",
                          lineHeight: "1.4",
                        }}
                      >
                        {deliveryZoneError}
                      </div>
                    ) : livePricing && livePricing.distanceMiles > 0 ? (
                      <div
                        style={{
                          marginTop: "10px",
                          backgroundColor: "rgba(21, 128, 61, 0.08)",
                          border: "1px solid rgba(21, 128, 61, 0.3)",
                          color: "#15803d",
                          borderRadius: "8px",
                          padding: "8px 12px",
                          fontSize: "0.8rem",
                          fontWeight: 600,
                          lineHeight: 1.45,
                        }}
                      >
                        <div>✓ {livePricing.distanceMiles} miles from 7116 S Yates Blvd — Eligible for local Chicago delivery</div>
                        {(livePricing.matchedAddress || (livePricing.latitude && livePricing.longitude)) && (
                          <div style={{ fontSize: "0.72rem", fontWeight: 500, marginTop: "2px", opacity: 0.9 }}>
                            {livePricing.matchedAddress ? `${livePricing.matchedAddress} · ` : ""}
                            {livePricing.latitude && livePricing.longitude
                              ? `Coords: ${livePricing.latitude.toFixed(4)}, ${livePricing.longitude.toFixed(4)}`
                              : ""}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                )}
              </div>

              {/* Card 2: Contact Information */}
              <div className="checkout-card">
                <h2 className="checkout-card__title">
                  <span className="checkout-card__title-num">2</span>
                  <span>Contact Information</span>
                </h2>

                <div className="form-row two-col">
                  <div className="form-group">
                    <label className="form-label" htmlFor="cust-name">Full Name</label>
                    <input
                      id="cust-name"
                      type="text"
                      required
                      className="form-input"
                      placeholder="Your name"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label" htmlFor="cust-phone">Phone Number (US +1 · 10 digits)</label>
                    <div style={{ display: "flex", alignItems: "stretch", gap: "8px", minWidth: 0 }}>
                      <span
                        aria-hidden="true"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          padding: "0 12px",
                          borderRadius: "10px",
                          border: "1px solid rgba(28, 21, 16, 0.14)",
                          background: "#f1ece5",
                          color: "#4a3e34",
                          fontWeight: 700,
                          fontSize: "0.88rem",
                          flexShrink: 0,
                        }}
                      >
                        +1
                      </span>
                      <input
                        id="cust-phone"
                        type="tel"
                        inputMode="tel"
                        required
                        className="form-input"
                        style={{ flex: 1, minWidth: 0 }}
                        placeholder="(773) 891-2416"
                        value={customerPhone}
                        onChange={(e) => {
                          setPhoneError(null);
                          setCustomerPhone(formatUSPhone(e.target.value));
                        }}
                      />
                    </div>
                    {phoneError ? (
                      <span style={{ fontSize: "0.75rem", color: "#b91c1c", fontWeight: 600 }}>
                        {phoneError}
                      </span>
                    ) : (
                      <span className="form-input-hint">Format: +1 (773) 891-2416</span>
                    )}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="cust-email">Email Address (for order receipt)</label>
                  <input
                    id="cust-email"
                    type="email"
                    required
                    className="form-input"
                    placeholder="email@example.com"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                  />
                </div>
              </div>

              {/* Card 3: Store Operating Hours Notice */}
              <div className="checkout-card">
                <h2 className="checkout-card__title">
                  <span className="checkout-card__title-num">3</span>
                  <span>Store Hours &amp; Special Instructions</span>
                </h2>

                {/* Opening Hours Notice */}
                <div className="orders-policy-callout" style={{ marginBottom: "16px" }}>
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#b85200"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      style={{ flexShrink: 0 }}
                    >
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                    <div className="orders-policy-text">
                      <strong style={{ color: "#b85200" }}>
                        Restaurant Schedule Verification
                      </strong>
                      <div>
                        Orders are accepted during active restaurant operating hours. Live hours validation will synchronize with store schedule.
                      </div>
                    </div>
                </div>

                <div className="form-group">
                  <label className="form-label" htmlFor="order-notes">
                    Special Cooking / Delivery Instructions
                  </label>
                  <textarea
                    id="order-notes"
                    rows={2}
                    className="form-textarea"
                    placeholder="E.g., Sauce on the side, extra napkins, gate code..."
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                  />
                </div>
              </div>

              {/* Card 4: Clover Hosted Checkout / $0 Reward */}
              <div className="checkout-card">
                <h2 className="checkout-card__title">
                  <span className="checkout-card__title-num">4</span>
                  <span>Payment Method</span>
                </h2>

                {grandTotal === 0 ? (
                  <div
                    className="payment-gateway-box"
                    style={{
                      background: "#f2fbf4",
                      borderColor: "rgba(21, 128, 61, 0.35)",
                    }}
                  >
                    <div className="payment-gateway-header" style={{ marginBottom: 0 }}>
                      <div>
                        <strong style={{ color: "#15803d", fontSize: "0.95rem" }}>
                          Loyalty Reward ($0.00 Order)
                        </strong>
                        <div style={{ fontSize: "0.82rem", color: "#365314", marginTop: "3px" }}>
                          {fulfillmentType === "PICKUP"
                            ? "No payment card required. Your Store Pickup reward order confirms immediately."
                            : "Note: Free reward orders ($0.00) must use Store Pickup or include paid items/delivery."}
                        </div>
                      </div>
                      <span
                        className="payment-badge-sandbox"
                        style={{ background: "#dcfce7", color: "#166534", borderColor: "rgba(22,101,52,0.25)" }}
                      >
                        Points Covered
                      </span>
                    </div>
                  </div>
                ) : (
                <div className="payment-gateway-box">
                  <div className="payment-gateway-header">
                    <div>
                      <strong style={{ color: "#18120e", fontSize: "0.95rem" }}>
                        Secure Clover Checkout
                      </strong>
                      <div style={{ fontSize: "0.8rem", color: "#57534e" }}>
                        Pay with Credit/Debit Card, Google Pay, or Apple Pay on Clover
                      </div>
                    </div>
                    {paymentEnvLabel === "Clover Sandbox" && (
                      <span className="payment-badge-sandbox">Sandbox Test</span>
                    )}
                  </div>

                  {configError && (
                    <div
                      role="alert"
                      style={{
                        backgroundColor: "rgba(220, 38, 38, 0.08)",
                        border: "1px solid rgba(220, 38, 38, 0.35)",
                        color: "#b91c1c",
                        borderRadius: "8px",
                        padding: "10px 12px",
                        fontSize: "0.82rem",
                        marginBottom: "10px",
                      }}
                    >
                      {configError}
                    </div>
                  )}

                  {pendingSession ? (
                    <div
                      style={{
                        padding: "14px",
                        borderRadius: "10px",
                        background: "#fff8ed",
                        border: "1px solid rgba(243, 146, 0, 0.45)",
                        color: "#18120e",
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: "0.92rem", marginBottom: "6px", color: "#b85200" }}>
                        Finish Payment in Clover (Order #{pendingSession.orderNumber})
                      </div>
                      <p style={{ fontSize: "0.82rem", color: "#4a3e34", margin: "0 0 12px", lineHeight: 1.45 }}>
                        Complete your payment in the Clover window. Once finished, your order will be confirmed automatically.
                      </p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        <a
                          href={pendingSession.checkoutUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="orders-action-btn orders-action-btn--secondary"
                          style={{ textDecoration: "none" }}
                        >
                          Open Clover Page
                        </a>
                        <button
                          type="button"
                          onClick={handleManualVerifyPayment}
                          disabled={isVerifyingPayment}
                          className="orders-action-btn orders-action-btn--primary"
                        >
                          {isVerifyingPayment ? "Checking..." : "Check Payment Status"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingSession(null)}
                          className="orders-action-btn orders-action-btn--secondary"
                          style={{ borderColor: "rgba(28,21,16,0.2)", color: "#4a3e34", background: "#fff" }}
                        >
                          Edit Order
                        </button>
                      </div>
                    </div>
                  ) : paymentEnvLabel === "Clover Sandbox" ? (
                    <div
                      style={{
                        padding: "9px 12px",
                        borderRadius: "8px",
                        background: "rgba(243, 146, 0, 0.08)",
                        border: "1px dashed rgba(243, 146, 0, 0.35)",
                        fontSize: "0.76rem",
                        color: "#57534e",
                        lineHeight: 1.45,
                      }}
                    >
                      <strong style={{ color: "#9a5b00" }}>Test Card:</strong>{" "}
                      <code>4242 4242 4242 4242</code> · Exp <code>12/28</code> · CVV <code>123</code> · ZIP <code>60649</code>
                    </div>
                  ) : null}

                  <div
                    style={{
                      fontSize: "0.78rem",
                      color: "#5c5249",
                      marginTop: "12px",
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      lineHeight: "1.4",
                    }}
                  >
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#b85200"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      style={{ flexShrink: 0 }}
                    >
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>Secured by Clover Hosted Checkout (PCI compliant). Card details never touch our server.</span>
                  </div>
                </div>
                )}
              </div>
            </div>

            {/* Right Column: Order Summary Sidebar */}
            <div className="checkout-summary-col">
              <div className="checkout-card order-summary-sidebar">
                <h3 className="checkout-card__title" style={{ marginBottom: "14px" }}>
                  <span>Order Summary</span>
                  <span style={{ fontSize: "0.85rem", color: "var(--color-gold, #ffb834)", fontWeight: 600 }}>
                    ({totalCount} {totalCount === 1 ? "item" : "items"})
                  </span>
                </h3>

                {/* Items preview list */}
                <div className="order-items-preview-list">
                  {rewardRedemptions.map((rw) => (
                    <div
                      key={`rw-${rw.rewardId}`}
                      className="order-preview-item"
                      style={{
                        background: "#f0fdf4",
                        border: "1px solid rgba(22, 163, 74, 0.3)",
                        borderRadius: "10px",
                        padding: "8px 10px",
                      }}
                    >
                      <img
                        src={resolveMediaUrl(rw.imageUrl) || "/images/italian-beef-sandwich.webp"}
                        alt={rw.name}
                        className="order-preview-thumb"
                      />
                      <div className="order-preview-info">
                        <div className="order-preview-name" style={{ color: "#166534" }}>
                          ★ {rw.name} (FREE REWARD)
                        </div>
                        <div style={{ fontSize: "0.75rem", color: "#15803d" }}>
                          {rw.productName}{rw.variantName ? ` (${rw.variantName})` : ""} · Redeemed {rw.pointsRequired.toLocaleString()} pts
                        </div>
                        {rw.selectedOptions && rw.selectedOptions.length > 0 && (
                          <div className="order-preview-opts">{rw.selectedOptions.join(" · ")}</div>
                        )}
                        <button
                          type="button"
                          onClick={() => removeRewardRedemption(rw.rewardId)}
                          style={{
                            background: "none",
                            border: "none",
                            color: "#b91c1c",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            padding: 0,
                            marginTop: "3px",
                            cursor: "pointer",
                            textDecoration: "underline",
                          }}
                        >
                          Remove Reward
                        </button>
                      </div>
                      <div className="order-preview-price" style={{ color: "#166534" }}>
                        {rw.paidExtraPrice && rw.paidExtraPrice > 0 ? `$${rw.paidExtraPrice.toFixed(2)}` : "$0.00 FREE"}
                      </div>
                    </div>
                  ))}
                  {items.map((it) => (
                    <div key={it.id} className="order-preview-item">
                      <img src={resolveMediaUrl(it.img)} alt={it.name} className="order-preview-thumb" />
                      <div className="order-preview-info">
                        <div className="order-preview-name">
                          {it.quantity}x {it.name}
                        </div>
                        {it.selectedOptions && it.selectedOptions.length > 0 && (
                          <div className="order-preview-opts">
                            {it.selectedOptions.join(" · ")}
                          </div>
                        )}
                        <div style={{ fontSize: "0.78rem", color: "#78716c", marginTop: "2px" }}>
                          ${(it.numericPrice || 0).toFixed(2)} each
                        </div>
                      </div>
                      <div className="order-preview-price">
                        ${((it.numericPrice || 0) * it.quantity).toFixed(2)}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Promo Code Input */}
                <div style={{ display: "flex", gap: "8px", marginBottom: "10px", width: "100%", minWidth: 0 }}>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Promo code (e.g. WELCOME10)"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    style={{ flex: 1, minWidth: 0, padding: "8px 12px", fontSize: "0.85rem" }}
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="orders-action-btn orders-action-btn--secondary"
                    style={{ padding: "8px 14px", width: "auto", fontSize: "0.82rem", flexShrink: 0 }}
                  >
                    Apply
                  </button>
                </div>
                {couponFeedback && (
                  <div
                    style={{
                      fontSize: "0.78rem",
                      marginBottom: "10px",
                      fontWeight: 600,
                      color: couponFeedback.ok ? "#15803d" : "#b91c1c",
                    }}
                  >
                    {couponFeedback.msg}
                  </div>
                )}

                {checkoutError && (
                  <div
                    role="alert"
                    style={{
                      backgroundColor: "rgba(220, 38, 38, 0.08)",
                      border: "1px solid rgba(220, 38, 38, 0.35)",
                      color: "#b91c1c",
                      borderRadius: "8px",
                      padding: "10px 12px",
                      fontSize: "0.82rem",
                      marginBottom: "12px",
                      lineHeight: "1.4",
                    }}
                  >
                    {checkoutError}
                  </div>
                )}

                {/* Price Breakdown */}
                <div className="summary-calc-row">
                  <span>Items Subtotal</span>
                  <span>${displaySubtotal.toFixed(2)}</span>
                </div>

                {displayDiscount > 0 && (
                  <div className="summary-calc-row" style={{ color: "#15803d", fontWeight: 600 }}>
                    <span>Promo ({appliedCoupon})</span>
                    <span>-${displayDiscount.toFixed(2)}</span>
                  </div>
                )}

                {(taxRate > 0 || displayTax > 0) && (
                  <div className="summary-calc-row">
                    <span>Chicago Meal Tax ({(taxRate * 100).toFixed(2)}%)</span>
                    <span>${displayTax.toFixed(2)}</span>
                  </div>
                )}

                <div className="summary-calc-row">
                  <span>
                    {fulfillmentType === "DELIVERY"
                      ? `Local Delivery (${backendConfig.deliveryRadiusMiles} miles)`
                      : "Store Pickup"}
                  </span>
                  <span>
                    {fulfillmentType === "DELIVERY"
                      ? deliveryFee > 0
                        ? `$${deliveryFee.toFixed(2)}`
                        : "FREE"
                      : "FREE"}
                  </span>
                </div>

                <div className="summary-calc-row total-row">
                  <span>Total Amount</span>
                  <span className="gold-val">${grandTotal.toFixed(2)}</span>
                </div>

                {/* Loyalty Points Preview / Guest Sign-In Nudge */}
                {liveLoyalty?.isEnabled && (
                  <div
                    style={{
                      margin: "10px 0 14px",
                      padding: "10px 12px",
                      borderRadius: "10px",
                      background: isAuthenticated ? "#fff8ed" : "#fbf8f4",
                      border: "1px solid rgba(243, 146, 0, 0.35)",
                      fontSize: "0.8rem",
                      color: "#4a3e34",
                      lineHeight: 1.4,
                    }}
                  >
                    {isAuthenticated ? (
                      <>
                        <strong style={{ color: "#b85200" }}>
                          ★ You&apos;ll earn {liveLoyalty.pointsToEarn.toLocaleString()} pts
                        </strong>{" "}
                        with this order!
                        {liveLoyalty.pointsRedeemed > 0 && (
                          <span> (Redeeming {liveLoyalty.pointsRedeemed.toLocaleString()} pts)</span>
                        )}
                      </>
                    ) : (
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <span>
                          <strong>Sign in to earn {liveLoyalty.potentialGuestPoints.toLocaleString()} points</strong> on this order!
                        </span>
                        {onNavigateAuth && (
                          <button
                            type="button"
                            onClick={onNavigateAuth}
                            style={{
                              background: "none",
                              border: "none",
                              color: "#b85200",
                              fontWeight: 800,
                              textDecoration: "underline",
                              cursor: "pointer",
                              padding: 0,
                              fontSize: "0.78rem",
                            }}
                          >
                            Sign In →
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Submit Order Button */}
                <button
                  type="submit"
                  className="place-order-submit-btn"
                  disabled={isSubmitting || Boolean(deliveryZoneError) || Boolean(pendingSession)}
                >
                  {isSubmitting ? (
                    <span>{grandTotal === 0 ? "Confirming Reward Order..." : "Opening Clover Checkout..."}</span>
                  ) : pendingSession ? (
                    <span>Waiting for Clover Payment...</span>
                  ) : grandTotal === 0 ? (
                    <>
                      <span>Complete Free Reward Order</span>
                      <span aria-hidden="true">•</span>
                      <span>$0.00</span>
                    </>
                  ) : (
                    <>
                      <span>Place Order &amp; Pay</span>
                      <span aria-hidden="true">•</span>
                      <span>${grandTotal.toFixed(2)}</span>
                    </>
                  )}
                </button>

                <div
                  style={{
                    fontSize: "0.75rem",
                    color: "#78716c",
                    textAlign: "center",
                    marginTop: "14px",
                    lineHeight: "1.4",
                  }}
                >
                  By clicking Place Order, you confirm your contact and fulfillment details.
                  Phone cancellation policy applies for prepared items.
                </div>
              </div>
            </div>
          </div>
        </form>
      </div>

      <DeliveryMapModal
        isOpen={isMapModalOpen}
        initialLat={gpsCoords?.lat ?? livePricing?.latitude ?? null}
        initialLng={gpsCoords?.lng ?? livePricing?.longitude ?? null}
        maxRadiusMiles={backendConfig.deliveryRadiusMiles}
        autoLocateOnOpen={mapAutoLocate}
        onClose={() => setIsMapModalOpen(false)}
        onConfirmLocation={handleConfirmMapPin}
      />
    </div>
  );
};

export default CheckoutPage;

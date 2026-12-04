import React, { useEffect, useMemo, useRef, useState } from "react";
import { useCart } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";
import {
  APIError,
  calculateCart,
  createCheckoutOrder,
  getPaymentConfig,
  processCharge,
  resolveMediaUrl,
  validateCoupon,
} from "../../services/api";
import "../../styles/customer-pages.css";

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
}

export const CheckoutPage: React.FC<CheckoutPageProps> = ({
  onBackToMenu,
  onOrderSuccess,
}) => {
  const { items, subtotal, clearCart } = useCart();
  const { user } = useAuth();

  const [fulfillmentType, setFulfillmentType] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [customerName, setCustomerName] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryZip, setDeliveryZip] = useState("");
  const [orderNotes, setOrderNotes] = useState("");

  useEffect(() => {
    if (!user) return;
    setCustomerName((prev) => prev || user.full_name || "");
    setCustomerEmail((prev) => prev || user.email || "");
    setCustomerPhone((prev) => prev || user.phone_number || "");
    const defaultAddr =
      user.saved_addresses?.find((a) => a.is_default) || user.saved_addresses?.[0];
    if (defaultAddr) {
      setDeliveryAddress((prev) =>
        prev ||
        [defaultAddr.street_address, defaultAddr.apartment_suite]
          .filter(Boolean)
          .join(", ")
      );
      setDeliveryZip((prev) => prev || defaultAddr.postal_code || "");
    }
  }, [user]);

  // Clover Hosted iFrame & Payment State
  const cloverRef = useRef<any>(null);
  const [cloverReady, setCloverReady] = useState(false);
  const [cloverError, setCloverError] = useState<string | null>(null);
  const [paymentEnvLabel, setPaymentEnvLabel] = useState("Secure Vault");
  const [deliveryZoneError, setDeliveryZoneError] = useState<string | null>(null);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<string>("");
  const [couponFeedback, setCouponFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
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

  const handleUseCurrentGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setDeliveryZoneError("GPS location is not supported by this browser. Enter your Chicago street address.");
      return;
    }
    setIsLocatingGps(true);
    setDeliveryZoneError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setIsLocatingGps(false);
      },
      () => {
        setIsLocatingGps(false);
        setDeliveryZoneError("Unable to read your GPS location. Please allow location permission or type your full Chicago street address.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Load Clover Hosted iFrame SDK and mount tokenized SAQ-A card fields
  useEffect(() => {
    if (items.length === 0) return;
    let active = true;

    const mountCloverElements = (apiAccessKey: string, merchantId: string) => {
      if (!active || cloverRef.current) return;
      const CloverSDK = (window as any).Clover;
      const cardNumHost = document.getElementById("clover-card-number");
      if (!CloverSDK || !cardNumHost) return;

      try {
        ["clover-card-number", "clover-card-date", "clover-card-cvv", "clover-card-postal"].forEach(
          (id) => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = "";
          }
        );

        const clover = new CloverSDK(apiAccessKey, { merchantId });
        const elements = clover.elements();
        const fieldStyles = {
          body: {
            fontFamily: "'Inter', system-ui, sans-serif",
            fontSize: "14px",
            color: "#18120e",
            backgroundColor: "transparent",
          },
          input: {
            color: "#18120e",
            fontSize: "14px",
            fontWeight: "500",
          },
          "input::placeholder": {
            color: "#9c9186",
          },
        };

        elements.create("CARD_NUMBER", fieldStyles).mount("#clover-card-number");
        elements.create("CARD_DATE", fieldStyles).mount("#clover-card-date");
        elements.create("CARD_CVV", fieldStyles).mount("#clover-card-cvv");
        elements.create("CARD_POSTAL_CODE", fieldStyles).mount("#clover-card-postal");

        cloverRef.current = clover;
        setCloverReady(true);
        setCloverError(null);
      } catch (err: any) {
        setCloverError(err?.message || "Failed to initialize Clover card fields.");
      }
    };

    const toggleCloverFooter = (visible: boolean) => {
      document.querySelectorAll(".clover-footer").forEach((el) => {
        (el as HTMLElement).style.display = visible ? "" : "none";
      });
    };
    toggleCloverFooter(true);

    getPaymentConfig()
      .then((cfg) => {
        if (!active) return;
        setPaymentEnvLabel(cfg.env === "production" ? "Clover Live" : "Clover Sandbox");
        if (!cfg.apiAccessKey) {
          setCloverError("Clover public key is not configured.");
          return;
        }
        if ((window as any).Clover) {
          mountCloverElements(cfg.apiAccessKey, cfg.merchantId);
          return;
        }
        const existingScript = document.querySelector('script[data-clover-sdk="true"]') as HTMLScriptElement | null;
        if (existingScript) {
          existingScript.addEventListener("load", () =>
            mountCloverElements(cfg.apiAccessKey, cfg.merchantId)
          );
          return;
        }
        const script = document.createElement("script");
        script.src = cfg.sdkUrl || "https://checkout.sandbox.dev.clover.com/sdk.js";
        script.async = true;
        script.setAttribute("data-clover-sdk", "true");
        script.onload = () => mountCloverElements(cfg.apiAccessKey, cfg.merchantId);
        script.onerror = () => {
          if (active) {
            setCloverError(
              "Unable to load Clover Hosted iFrame SDK. Check internet connectivity or script blockers."
            );
          }
        };
        document.head.appendChild(script);
      })
      .catch(() => {
        if (active) setCloverError("Unable to load Clover payment configuration from backend.");
      });

    return () => {
      active = false;
      toggleCloverFooter(false);
    };
  }, [items.length]);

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

  // Sync live tax, coupon discount, and 3-mile Chicago delivery boundary with Django
  useEffect(() => {
    if (items.length === 0) return;
    let active = true;
    const timer = setTimeout(() => {
      calculateCart({
        items: apiCartItems,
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
  }, [apiCartItems, fulfillmentType, deliveryAddress, deliveryZip, gpsCoords, appliedCoupon, items.length]);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setAppliedCoupon("");
      setCouponFeedback(null);
      return;
    }
    try {
      const res = await validateCoupon(code, subtotal);
      setAppliedCoupon(res.code);
      setCouponFeedback({ ok: true, msg: res.message || `Applied ${res.code}` });
    } catch (err: any) {
      setAppliedCoupon("");
      setCouponFeedback({ ok: false, msg: err?.message || "Invalid coupon code." });
    }
  };

  // Calculations (live Django values with instant local fallback)
  const taxRate = 0.1025;
  const displaySubtotal = livePricing ? livePricing.subtotal : subtotal;
  const displayDiscount = livePricing ? livePricing.discount : 0;
  const displayTax = livePricing ? livePricing.tax : subtotal * taxRate;
  const deliveryFee = livePricing ? livePricing.deliveryFee : fulfillmentType === "DELIVERY" ? 3.99 : 0.0;
  const grandTotal = livePricing ? livePricing.total : displaySubtotal - displayDiscount + displayTax + deliveryFee;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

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
      // 1. Tokenize payment card directly in Clover's Hosted iFrame (PCI SAQ-A)
      if (!cloverRef.current || !cloverReady) {
        setCheckoutError(
          cloverError || "Secure payment fields are still loading. Please wait a moment and retry."
        );
        setIsSubmitting(false);
        return;
      }

      const tokenResult = await cloverRef.current.createToken();
      if (tokenResult?.errors && Object.keys(tokenResult.errors).length > 0) {
        const msg = Object.values(tokenResult.errors).join(" ");
        setCheckoutError(msg || "Please check your card details and try again.");
        setIsSubmitting(false);
        return;
      }
      if (!tokenResult?.token) {
        setCheckoutError("Unable to tokenize payment card. Please re-enter your card information.");
        setIsSubmitting(false);
        return;
      }

      // 2. Persist order and validate 3-mile boundary + server pricing on Django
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
      });

      // 3. Execute tokenized card charge against Clover backend endpoint
      const idemKey = `hh-web-${created.orderId}-${Date.now()}`;
      await processCharge({
        source: tokenResult.token,
        amount_cents: created.cents.grandTotalCents,
        order_id: created.orderId,
        idempotency_key: idemKey,
      });

      if (typeof window !== "undefined") {
        localStorage.setItem("hoagy_user_email", customerEmail);
      }

      const completedOrder: PlacedOrderData = {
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
        customerPhone,
        fulfillmentType,
        deliveryAddress: fullAddress,
        orderNotes,
        subtotal: created.summary.subtotal,
        tax: created.summary.taxAmount,
        deliveryFee: created.summary.deliveryFee,
        total: created.summary.grandTotal,
        items: [...items],
      };

      setIsSubmitting(false);
      clearCart();
      onOrderSuccess(completedOrder);
    } catch (err: any) {
      // Surface real validation, card-decline, or connectivity errors without faking confirmation
      setCheckoutError(
        err?.message || "Payment could not be processed. Please check your connection and try again."
      );
      setIsSubmitting(false);
    }
  };

  if (items.length === 0) {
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
                    <span className="fulfillment-tab__desc">Within 3 miles ($3.99 fee)</span>
                  </div>
                </div>

                {fulfillmentType === "PICKUP" ? (
                  <div className="pickup-info-box">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#ffb834"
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
                      <strong style={{ color: "#fff" }}>Hoagy House South Side Chicago</strong>
                      <div>7116 S Yates Blvd, Chicago, IL 60649</div>
                      <div style={{ marginTop: "4px", color: "var(--color-gold, #ffb834)" }}>
                        Estimated ready time: 15–25 minutes
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="delivery-fields">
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
                        Street coordinates (lat/lng) verified within 3.0 driving miles
                      </span>
                      <button
                        type="button"
                        onClick={handleUseCurrentGps}
                        disabled={isLocatingGps}
                        className="orders-action-btn orders-action-btn--secondary"
                        style={{
                          minHeight: "34px",
                          height: "34px",
                          padding: "0 12px",
                          fontSize: "0.75rem",
                        }}
                      >
                        {isLocatingGps
                          ? "Locating GPS..."
                          : gpsCoords
                          ? `GPS Locked (${gpsCoords.lat.toFixed(4)}, ${gpsCoords.lng.toFixed(4)})`
                          : "Use My GPS Location"}
                      </button>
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
                            setGpsCoords(null);
                            setDeliveryZip(e.target.value);
                          }}
                        />
                      </div>
                    </div>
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
                    stroke="#ffb834"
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
                    <strong style={{ color: "var(--color-gold, #ffb834)" }}>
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

              {/* Card 4: Clover Payment Interface */}
              <div className="checkout-card">
                <h2 className="checkout-card__title">
                  <span className="checkout-card__title-num">4</span>
                  <span>Payment Method</span>
                </h2>

                <div className="payment-gateway-box">
                  <div className="payment-gateway-header">
                    <div>
                      <strong style={{ color: "#18120e", fontSize: "0.95rem" }}>Clover Hosted iFrame</strong>
                      <div style={{ fontSize: "0.78rem", color: "#57534e" }}>
                        Encrypted tokenization powered by Clover SCL
                      </div>
                    </div>
                    <span className="payment-badge-sandbox">{paymentEnvLabel}</span>
                  </div>

                  {cloverError ? (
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
                      {cloverError}
                    </div>
                  ) : !cloverReady ? (
                    <div style={{ fontSize: "0.82rem", color: "#57534e", padding: "8px 0" }}>
                      Initializing secure Clover card fields...
                    </div>
                  ) : null}

                  <div className="form-group" style={{ marginBottom: "12px" }}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "6px",
                      }}
                    >
                      <label className="form-label" htmlFor="clover-card-number">Card Number</label>
                      <span
                        style={{
                          fontSize: "0.7rem",
                          color: "#b85200",
                          fontWeight: 700,
                        }}
                      >
                        VISA · MC · AMEX · DISC
                      </span>
                    </div>
                    <div
                      id="clover-card-number"
                      className="form-input clover-mount-input"
                    />
                  </div>

                  <div className="form-row two-col">
                    <div className="form-group">
                      <label className="form-label" htmlFor="clover-card-date">Expires (MM/YY)</label>
                      <div
                        id="clover-card-date"
                        className="form-input clover-mount-input"
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label" htmlFor="clover-card-cvv">Security Code (CVV)</label>
                      <div
                        id="clover-card-cvv"
                        className="form-input clover-mount-input"
                      />
                    </div>
                  </div>

                  <div className="form-group" style={{ marginTop: "12px" }}>
                    <label className="form-label" htmlFor="clover-card-postal">Billing ZIP / Postal Code</label>
                    <div
                      id="clover-card-postal"
                      className="form-input clover-mount-input"
                    />
                  </div>

                  {paymentEnvLabel === "Clover Sandbox" && (
                    <div
                      style={{
                        marginTop: "12px",
                        padding: "10px 12px",
                        borderRadius: "8px",
                        background: "rgba(243, 146, 0, 0.08)",
                        border: "1px dashed rgba(243, 146, 0, 0.4)",
                        fontSize: "0.76rem",
                        color: "#57534e",
                        lineHeight: 1.5,
                      }}
                    >
                      <strong style={{ color: "#9a5b00" }}>Clover Sandbox Test Card:</strong>{" "}
                      <code>4242 4242 4242 4242</code> (Visa Approve) or{" "}
                      <code>4005 5717 0222 2222</code> (Decline) · Future Exp (e.g.{" "}
                      <code>12/28</code>) · Any 3-digit CVV (<code>123</code>) · Any US ZIP (
                      <code>60649</code>)
                    </div>
                  )}

                  <div
                    style={{
                      fontSize: "0.78rem",
                      color: "#a8a29e",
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
                      stroke="#ffb834"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      style={{ flexShrink: 0 }}
                    >
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                    <span>PCI SAQ A compliant. Card details tokenized in Clover's vault without touching our web server.</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column: Order Summary Sidebar */}
            <div className="checkout-summary-col">
              <div className="checkout-card order-summary-sidebar">
                <h3 className="checkout-card__title" style={{ marginBottom: "14px" }}>
                  <span>Order Summary</span>
                  <span style={{ fontSize: "0.85rem", color: "var(--color-gold, #ffb834)", fontWeight: 600 }}>
                    ({items.length} {items.length === 1 ? "item" : "items"})
                  </span>
                </h3>

                {/* Items preview list */}
                <div className="order-items-preview-list">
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

                <div className="summary-calc-row">
                  <span>Chicago Meal Tax (10.25%)</span>
                  <span>${displayTax.toFixed(2)}</span>
                </div>

                <div className="summary-calc-row">
                  <span>
                    {fulfillmentType === "DELIVERY"
                      ? "Local Delivery (3 miles)"
                      : "Store Pickup"}
                  </span>
                  <span>
                    {fulfillmentType === "DELIVERY" ? `$${deliveryFee.toFixed(2)}` : "FREE"}
                  </span>
                </div>

                <div className="summary-calc-row total-row">
                  <span>Total Amount</span>
                  <span className="gold-val">${grandTotal.toFixed(2)}</span>
                </div>

                {/* Submit Order Button */}
                <button
                  type="submit"
                  className="place-order-submit-btn"
                  disabled={isSubmitting || Boolean(deliveryZoneError)}
                >
                  {isSubmitting ? (
                    <span>Confirming Order...</span>
                  ) : (
                    <>
                      <span>Place Order</span>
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
    </div>
  );
};

export default CheckoutPage;

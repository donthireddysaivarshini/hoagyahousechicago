import React, { useCallback, useEffect, useState } from "react";
import { useCart } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";
import { getOrderHistory, getSavedGuestOrderNumbers, resolveMediaUrl } from "../../services/api";
import { PlacedOrderData } from "../checkout/CheckoutPage";
import "../../styles/customer-pages.css";

interface OrdersPageProps {
  currentOrder?: PlacedOrderData | null;
  onNavigateMenu: () => void;
  onNavigateHome: () => void;
}

interface HistoricalOrderItem {
  productId?: number;
  variantId?: number;
  variantName?: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  img?: string;
  options?: string[];
  modifierIds?: number[];
}

interface HistoricalOrder {
  id: string;
  rawStatus: string;
  date: string;
  status: "fulfilled" | "kitchen" | "confirmed" | "cancelled";
  statusLabel: string;
  fulfillmentType: "PICKUP" | "DELIVERY";
  destination: string;
  couponCode?: string;
  paymentLast4?: string;
  items: HistoricalOrderItem[];
  subtotal: number;
  tax: number;
  deliveryFee: number;
  total: number;
}

const ACTIVE_STATUSES = new Set([
  "RECEIVED",
  "CONFIRMED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "OUT_FOR_DELIVERY",
]);

function mapBackendStatus(raw: string): "fulfilled" | "kitchen" | "confirmed" | "cancelled" {
  if (raw === "COMPLETED") return "fulfilled";
  if (raw === "CANCELLED") return "cancelled";
  if (raw === "PREPARING" || raw === "READY_FOR_PICKUP" || raw === "OUT_FOR_DELIVERY") {
    return "kitchen";
  }
  return "confirmed";
}

export const OrdersPage: React.FC<OrdersPageProps> = ({
  currentOrder,
  onNavigateMenu,
  onNavigateHome,
}) => {
  const { addToCart, showToast, setIsCartOpen } = useCart();
  const { user, isAuthenticated } = useAuth();
  const [reorderSuccessId, setReorderSuccessId] = useState<string | null>(null);
  const [apiOrders, setApiOrders] = useState<HistoricalOrder[]>([]);
  const [guestLookupQuery, setGuestLookupQuery] = useState("");
  const [submittedGuestQuery, setSubmittedGuestQuery] = useState("");
  const [guestLookupError, setGuestLookupError] = useState<string | null>(null);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);

  const guestOrderNums = !isAuthenticated ? getSavedGuestOrderNumbers() : [];

  const activeGuestQuery = submittedGuestQuery.trim();
  const normalizePhoneDigits = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  };
  const guestQueryKind: "none" | "email" | "phone" | "order_number" = (() => {
    if (!activeGuestQuery) return "none";
    if (activeGuestQuery.includes("@")) return "email";
    if (!/[a-zA-Z]/.test(activeGuestQuery) && normalizePhoneDigits(activeGuestQuery).length === 10) {
      return "phone";
    }
    return "order_number";
  })();

  const mapApiOrder = useCallback((o: any): HistoricalOrder => ({
    id: o.orderId || o.order_number || String(o.id),
    rawStatus: o.status || "CONFIRMED",
    date: o.timestamp || "",
    status: mapBackendStatus(o.status || ""),
    statusLabel: o.statusLabel || o.status,
    fulfillmentType: o.fulfillmentType || o.fulfillment_type || "PICKUP",
    destination:
      (o.fulfillmentType || o.fulfillment_type) === "PICKUP"
        ? "Store Pickup: 7116 S Yates Blvd, Chicago, IL 60649"
        : `Local Delivery: ${o.deliveryAddress || o.delivery_address || "Chicago, IL"}`,
    couponCode: o.couponCode || undefined,
    paymentLast4: o.paymentSummary?.cardLast4 || undefined,
    items: (o.items || []).map((it: any) => ({
      productId: it.productId,
      variantId: it.variantId || undefined,
      variantName: it.variantName || undefined,
      name: it.name || it.item_name,
      quantity: it.quantity || 1,
      unitPrice:
        typeof it.unitPrice === "number"
          ? it.unitPrice
          : (it.numericPrice || 0) / Math.max(1, it.quantity || 1),
      lineTotal: it.numericPrice || 0,
      img: it.img || "",
      options: it.selectedOptions || [],
      modifierIds: it.modifierIds || [],
    })),
    subtotal: o.subtotal || 0,
    tax: o.tax || 0,
    deliveryFee: o.deliveryFee || 0,
    total: o.total || 0,
  }), []);

  const fetchOrders = useCallback(async () => {
    if (!isAuthenticated && guestQueryKind === "none") {
      const sessionNums = Array.from(
        new Set([...(currentOrder?.orderId ? [currentOrder.orderId] : []), ...getSavedGuestOrderNumbers()])
      );
      if (sessionNums.length === 0) {
        setApiOrders([]);
        return;
      }
      setIsLoadingOrders(true);
      try {
        const results = await Promise.all(
          sessionNums.map((num) => getOrderHistory(undefined, num).catch(() => []))
        );
        setApiOrders(results.flat().filter(Boolean).map(mapApiOrder));
      } finally {
        setIsLoadingOrders(false);
      }
      return;
    }

    setIsLoadingOrders(true);
    setGuestLookupError(null);
    try {
      let list: any[];
      if (guestQueryKind === "phone") {
        list = await getOrderHistory(undefined, undefined, activeGuestQuery);
      } else if (guestQueryKind === "order_number") {
        list = await getOrderHistory(undefined, activeGuestQuery);
      } else if (guestQueryKind === "email") {
        list = await getOrderHistory(activeGuestQuery);
      } else {
        list = await getOrderHistory();
      }
      if (!Array.isArray(list)) return;
      setApiOrders(list.map(mapApiOrder));
    } catch (err: any) {
      if (guestQueryKind !== "none") {
        setGuestLookupError(err?.message || "Could not look up orders for that search.");
      }
    } finally {
      setIsLoadingOrders(false);
    }
  }, [isAuthenticated, guestQueryKind, activeGuestQuery, currentOrder?.orderId, guestOrderNums.length, mapApiOrder]);

  const handleGuestLookupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = guestLookupQuery.trim();
    if (cleaned && !cleaned.includes("@") && !/[a-zA-Z]/.test(cleaned)) {
      const digits = normalizePhoneDigits(cleaned);
      if (digits.length >= 6 && digits.length !== 10) {
        setGuestLookupError("Please enter a full 10-digit US phone number (e.g. 773-891-2416), Order # (HH-...), or Email.");
        return;
      }
    }
    setGuestLookupError(null);
    setSubmittedGuestQuery(cleaned);
  };

  useEffect(() => {
    fetchOrders();
  }, [fetchOrders]);

  // Poll every 8s while there is an active order and refresh when tab regains focus
  useEffect(() => {
    const onFocus = () => {
      fetchOrders();
    };
    window.addEventListener("focus", onFocus);
    const hasActiveOrder = apiOrders.some((o) => ACTIVE_STATUSES.has(o.rawStatus));
    if (!hasActiveOrder) {
      return () => window.removeEventListener("focus", onFocus);
    }
    const interval = setInterval(() => {
      fetchOrders();
    }, 8000);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(interval);
    };
  }, [apiOrders, fetchOrders]);

  const liveIds = new Set(apiOrders.map((o) => o.id));
  const shouldIncludeCurrentOrder =
    Boolean(currentOrder) &&
    !liveIds.has(currentOrder!.orderId) &&
    (!activeGuestQuery ||
      currentOrder!.orderId.toLowerCase() === activeGuestQuery.toLowerCase() ||
      (guestQueryKind === "email" &&
        currentOrder!.customerEmail?.toLowerCase() === activeGuestQuery.toLowerCase()) ||
      (guestQueryKind === "phone" &&
        normalizePhoneDigits(currentOrder!.customerPhone || "") === normalizePhoneDigits(activeGuestQuery)));

  const allOrders: HistoricalOrder[] = [
    ...(shouldIncludeCurrentOrder && currentOrder
      ? [
          {
            id: currentOrder.orderId,
            rawStatus: "CONFIRMED",
            date: currentOrder.timestamp,
            status: "kitchen" as const,
            statusLabel: "Preparing on Grill",
            fulfillmentType: currentOrder.fulfillmentType,
            destination:
              currentOrder.fulfillmentType === "PICKUP"
                ? "Store Pickup: 7116 S Yates Blvd, Chicago, IL 60649"
                : currentOrder.deliveryAddress?.startsWith("Local Delivery:")
                ? currentOrder.deliveryAddress
                : `Local Delivery: ${currentOrder.deliveryAddress}`,
            items: currentOrder.items.map((it: any) => ({
              productId: it.productId,
              variantId: it.variantId,
              variantName: it.variantName,
              name: it.name,
              quantity: it.quantity || 1,
              unitPrice: it.numericPrice || (typeof it.price === "number" ? it.price : 9.99),
              lineTotal: (it.numericPrice || 9.99) * (it.quantity || 1),
              img: it.img || "",
              options: it.selectedOptions,
              modifierIds: it.modifierIds,
            })),
            subtotal: currentOrder.subtotal,
            tax: currentOrder.tax,
            deliveryFee: currentOrder.deliveryFee,
            total: currentOrder.total,
          },
        ]
      : []),
    ...apiOrders,
  ];

  const handleReorder = (order: HistoricalOrder) => {
    order.items.forEach((item) => {
      addToCart(
        {
          id: item.productId
            ? String(item.productId)
            : `reorder-${item.name.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
          productId: item.productId,
          variantId: item.variantId,
          variantName: item.variantName,
          name: item.name,
          price: `$${item.unitPrice.toFixed(2)}`,
          numericPrice: item.unitPrice,
          img: resolveMediaUrl(item.img) || "images/categories/signature-cheeseburger.webp",
          selectedOptions: item.options,
          modifierIds: item.modifierIds,
        },
        item.quantity
      );
    });

    setReorderSuccessId(order.id);
    showToast(`Items from order #${order.id} re-added to your cart!`);
    setTimeout(() => {
      setReorderSuccessId(null);
      setIsCartOpen(true);
    }, 700);
  };

  return (
    <div className="customer-page-container" id="ordersPage">
      <div className="customer-page-inner">
        {/* Page Header */}
        <div className="customer-page-header">
          <div className="customer-page-badge">Order History</div>
          <h1 className="customer-page-title">My Recent Orders</h1>
          <p className="customer-page-subtitle">
            Track your live grill orders, review meal receipts, or quickly reorder your favorite Chicago combos.
          </p>
        </div>

        {/* Store Policy Callout with SVG Icon */}
        <div className="orders-policy-callout">
          <svg
            className="orders-policy-icon"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
          <div className="orders-policy-text">
            <strong>Need to modify or cancel?</strong> Once food is on the grill, please call the store directly at{" "}
            <a href="tel:7738912416" className="orders-policy-link">
              (773) 891-2416
            </a>{" "}
            with your order number.
          </div>
        </div>

        {/* Guest Order Finder (works anytime without logging in) */}
        {!isAuthenticated && (
          <form
            onSubmit={handleGuestLookupSubmit}
            style={{
              background: "#ffffff",
              border: "1px solid rgba(28, 21, 16, 0.1)",
              borderRadius: "14px",
              padding: "14px 16px",
              marginBottom: "20px",
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              alignItems: "center",
              boxShadow: "0 4px 14px rgba(28, 21, 16, 0.04)",
            }}
          >
            <div style={{ flex: "1 1 220px", minWidth: 0 }}>
              <label
                htmlFor="guest-order-lookup"
                style={{
                  display: "block",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  color: "#5c5249",
                  marginBottom: "4px",
                  textTransform: "uppercase",
                  letterSpacing: "0.05em",
                }}
              >
                Track Guest Order (No Login Needed)
              </label>
              <input
                id="guest-order-lookup"
                type="text"
                className="form-input"
                placeholder="Enter Order # (HH-2612-U8IW), 10-digit phone, or email"
                value={guestLookupQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setGuestLookupQuery(val);
                  if (!val.trim()) {
                    setSubmittedGuestQuery("");
                    setGuestLookupError(null);
                  }
                }}
              />
              {guestLookupError && (
                <p
                  style={{
                    color: "#b42318",
                    fontSize: "0.78rem",
                    fontWeight: 600,
                    marginTop: "6px",
                    marginBottom: 0,
                  }}
                >
                  {guestLookupError}
                </p>
              )}
            </div>
            <button
              type="submit"
              className="orders-action-btn orders-action-btn--primary"
              style={{ width: "auto", alignSelf: "flex-end" }}
            >
              Find Order
            </button>
          </form>
        )}

        {/* Empty State */}
        {allOrders.length === 0 ? (
          <div className="orders-empty-state">
            <svg
              className="orders-empty-icon"
              width="44"
              height="44"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#c46800"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="16" y1="13" x2="8" y2="13" />
              <line x1="16" y1="17" x2="8" y2="17" />
              <polyline points="10 9 9 9 8 9" />
            </svg>
            <h2 className="orders-empty-title">
              {isLoadingOrders ? "Loading your orders..." : "No orders found yet"}
            </h2>
            <p className="orders-empty-desc">
              {isAuthenticated
                ? "Your live kitchen updates and meal receipts will appear here once you place an order."
                : activeGuestQuery
                ? `No orders found for "${activeGuestQuery}". Check your Order #, 10-digit phone number, or email and try again.`
                : "Enter your Order # (e.g. HH-2612-U8IW), phone number (e.g. 773-891-2416), or email above to check your order status."}
            </p>
            <button
              type="button"
              className="orders-action-btn orders-action-btn--primary"
              onClick={onNavigateMenu}
            >
              Explore Our Menu
            </button>
          </div>
        ) : (
          /* Structured, Scannable Orders List (Mobile-First 6-Row Layout) */
          <div className="orders-list-stack">
            {allOrders.map((order) => {
              const isLive = order.status === "kitchen" || order.status === "confirmed";
              return (
                <article
                  key={order.id}
                  className={`order-card-scannable ${isLive ? "order-card-scannable--live" : ""}`}
                >
                  {/* Row 1: Order Number & Total Amount */}
                  <div className="order-row-top">
                    <span className="order-num-tag">Order #{order.id}</span>
                    <span className="order-total-highlight">${order.total.toFixed(2)}</span>
                  </div>

                  {/* Row 2: Status Badge & Date */}
                  <div className="order-row-status">
                    <div className="order-status-badge-wrap">
                      <span
                        className={`order-status-pill ${
                          order.status === "fulfilled"
                            ? "fulfilled"
                            : order.status === "cancelled"
                            ? "cancelled"
                            : order.status === "kitchen"
                            ? "kitchen"
                            : "confirmed"
                        }`}
                      >
                        {order.statusLabel}
                      </span>
                      {isLive && <span className="order-live-pulse-badge">LIVE TICKET</span>}
                    </div>
                    <span className="order-date-text">{order.date}</span>
                  </div>

                  {/* Row 3: Fulfillment & Location */}
                  <div className="order-row-fulfillment">
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#c46800"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span className="order-destination-text">{order.destination}</span>
                  </div>

                  {/* Row 4: Items List */}
                  <div className="order-row-items">
                    {order.items.map((item, idx) => (
                      <div key={idx} className="order-item-line">
                        <div className="order-item-left">
                          <img
                            src={
                              resolveMediaUrl(item.img) ||
                              "/images/categories/signature-cheeseburger.webp"
                            }
                            alt={item.name}
                            className="order-item-thumb"
                            loading="lazy"
                            onError={(e) => {
                              e.currentTarget.src = "/images/categories/signature-cheeseburger.webp";
                            }}
                          />
                          <div className="order-item-meta">
                            <div className="order-item-headline">
                              <span className="order-item-qty">{item.quantity}×</span>
                              <span className="order-item-title">{item.name}</span>
                            </div>
                            {item.options && item.options.length > 0 && (
                              <span className="order-item-opts">
                                ({item.options.join(" · ")})
                              </span>
                            )}
                          </div>
                        </div>
                        <span className="order-item-cost">
                          ${(item.unitPrice * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Row 5: Compact Totals Summary */}
                  <div className="order-row-summary">
                    <span>Subtotal: ${order.subtotal.toFixed(2)}</span>
                    {order.tax > 0 && (
                      <>
                        <span className="order-summary-dot" aria-hidden="true">•</span>
                        <span>Tax: ${order.tax.toFixed(2)}</span>
                      </>
                    )}
                    {order.deliveryFee > 0 && (
                      <>
                        <span className="order-summary-dot" aria-hidden="true">•</span>
                        <span>Delivery: ${order.deliveryFee.toFixed(2)}</span>
                      </>
                    )}
                  </div>

                  {/* Row 6: Action Buttons */}
                  <div className="order-row-actions">
                    <button
                      type="button"
                      className="orders-action-btn orders-action-btn--primary"
                      onClick={() => handleReorder(order)}
                    >
                      {reorderSuccessId === order.id ? (
                        <>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                          <span>Added to Cart</span>
                        </>
                      ) : (
                        <>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
                          </svg>
                          <span>Reorder Combo</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      className="orders-action-btn orders-action-btn--secondary"
                      onClick={onNavigateMenu}
                    >
                      Browse Menu
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Back Link */}
        <div className="customer-page-footer-nav">
          <button
            type="button"
            className="customer-page-back-link"
            onClick={onNavigateHome}
          >
            ← Back to Storefront Home
          </button>
        </div>
      </div>
    </div>
  );
};

export default OrdersPage;

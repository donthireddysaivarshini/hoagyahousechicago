import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useCart } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";
import { getOrderHistory, getSavedGuestOrderNumbers } from "../../services/api";
import type { PlacedOrderData } from "../../pages/checkout/CheckoutPage";

const IN_PROGRESS_STATUSES = new Set([
  "CONFIRMED",
  "PREPARING",
  "READY_FOR_PICKUP",
  "OUT_FOR_DELIVERY",
]);

interface LiveOrderItem {
  orderNumber: string;
  status: string;
  statusLabel: string;
  fulfillmentType: string;
}

interface LiveStatusCartDockProps {
  currentView: string;
  currentOrder?: PlacedOrderData | null;
  onTrackOrder: () => void;
}

export const LiveStatusCartDock: React.FC<LiveStatusCartDockProps> = ({
  currentView,
  currentOrder,
  onTrackOrder,
}) => {
  const { totalCount, subtotal, isCartOpen, setIsCartOpen } = useCart();
  const { isAuthenticated } = useAuth();
  const [activeOrders, setActiveOrders] = useState<LiveOrderItem[]>([]);

  const guestOrderNums = !isAuthenticated
    ? Array.from(
        new Set([...(currentOrder?.orderId ? [currentOrder.orderId] : []), ...getSavedGuestOrderNumbers()])
      )
    : [];
  const hasTrackableSession = isAuthenticated || guestOrderNums.length > 0;

  const fetchActiveOrders = useCallback(async () => {
    if (!hasTrackableSession) {
      setActiveOrders([]);
      return;
    }
    try {
      let list: any[];
      if (isAuthenticated) {
        list = await getOrderHistory();
      } else {
        const results = await Promise.all(
          guestOrderNums.map((num) => getOrderHistory(undefined, num).catch(() => []))
        );
        list = results.flat().filter(Boolean);
      }
      if (!Array.isArray(list)) return;

      const filtered: LiveOrderItem[] = list
        .filter((o: any) => {
          const st = String(o.status || "");
          const paid = String(o.payment_status || o.paymentStatus || "").toUpperCase();
          return IN_PROGRESS_STATUSES.has(st) || (st === "RECEIVED" && paid === "PAID");
        })
        .map((o: any) => ({
          orderNumber: o.orderId || o.order_number || String(o.id),
          status: String(o.status || "CONFIRMED"),
          statusLabel: String(o.statusLabel || o.status || "Order Confirmed"),
          fulfillmentType: String(o.fulfillmentType || o.fulfillment_type || "PICKUP"),
        }));

      setActiveOrders(filtered);
    } catch {
      // Preserve last known state on transient network hiccup
    }
  }, [isAuthenticated, hasTrackableSession, guestOrderNums.join(",")]);

  useEffect(() => {
    fetchActiveOrders();
  }, [fetchActiveOrders, currentOrder?.orderId]);

  useEffect(() => {
    if (!hasTrackableSession) return;
    const onFocus = () => fetchActiveOrders();
    window.addEventListener("focus", onFocus);

    // Poll faster (8s) while an order is in progress, gently (25s) otherwise
    const delay = activeOrders.length > 0 ? 8000 : 25000;
    const timer = setInterval(fetchActiveOrders, delay);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [hasTrackableSession, activeOrders.length, fetchActiveOrders]);

  const showCartBar = totalCount > 0 && currentView !== "checkout" && !isCartOpen;
  const showOrderBar = activeOrders.length > 0 && !isCartOpen && currentView !== "orders";
  const isVisible = showCartBar || showOrderBar;

  // Toggle body helper class so floating ScrollToTopButton stays above the dock
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("has-live-floating-dock", isVisible);
    return () => {
      document.body.classList.remove("has-live-floating-dock");
    };
  }, [isVisible]);

  const primaryOrder = useMemo(() => activeOrders[0] || null, [activeOrders]);

  if (!isVisible) return null;

  const extraOrdersCount = Math.max(0, activeOrders.length - 1);

  return (
    <aside
      className="live-floating-dock"
      aria-label="Live order status and cart summary"
    >
      {showOrderBar && primaryOrder && (
        <div
          className="live-dock-order-card"
          role="status"
          aria-live="polite"
        >
          <div className="live-dock-order-left">
            <span
              className={`live-dock-pulse-dot ${
                primaryOrder.status === "READY_FOR_PICKUP" || primaryOrder.status === "OUT_FOR_DELIVERY"
                  ? "is-ready"
                  : ""
              }`}
              aria-hidden="true"
            />
            <div className="live-dock-order-text">
              <div className="live-dock-order-stage">
                {primaryOrder.statusLabel}
                {extraOrdersCount > 0 && (
                  <span className="live-dock-more-tag">+{extraOrdersCount} more</span>
                )}
              </div>
              <div className="live-dock-order-sub">
                Order #{primaryOrder.orderNumber} ·{" "}
                {primaryOrder.fulfillmentType === "DELIVERY" ? "Delivery" : "Pickup"}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="live-dock-track-btn"
            onClick={onTrackOrder}
          >
            Track Order →
          </button>
        </div>
      )}

      {showCartBar && (
        <button
          type="button"
          className="live-dock-cart-bar"
          onClick={() => setIsCartOpen(true)}
          aria-label={`View cart with ${totalCount} items totaling $${subtotal.toFixed(2)}`}
        >
          <div className="live-dock-cart-left">
            <span className="live-dock-cart-count">
              {totalCount} {totalCount === 1 ? "Item" : "Items"}
            </span>
            <span className="live-dock-cart-sep" aria-hidden="true">|</span>
            <span className="live-dock-cart-total">${subtotal.toFixed(2)}</span>
          </div>
          <span className="live-dock-cart-cta">
            View Cart →
          </span>
        </button>
      )}
    </aside>
  );
};

export default LiveStatusCartDock;

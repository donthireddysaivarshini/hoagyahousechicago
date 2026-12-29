import React, { useEffect, useState } from "react";
import { useCart } from "../../context/CartContext";
import { useAuth } from "../../context/AuthContext";
import { useLoyalty } from "../../context/LoyaltyContext";
import { getOrderDetail, saveGuestOrderNumber, verifyHostedCheckout } from "../../services/api";
import { PlacedOrderData } from "./CheckoutPage";
import "../../styles/customer-pages.css";

interface OrderConfirmationPageProps {
  order: PlacedOrderData | null;
  onNavigateMenu: () => void;
  onNavigateOrders: () => void;
}

export const OrderConfirmationPage: React.FC<OrderConfirmationPageProps> = ({
  order,
  onNavigateMenu,
  onNavigateOrders,
}) => {
  const { clearCart } = useCart();
  const { isAuthenticated } = useAuth();
  const { refreshLoyalty } = useLoyalty();
  const [resolvedOrder, setResolvedOrder] = useState<PlacedOrderData | null>(order);
  const [isVerifyingRedirect, setIsVerifyingRedirect] = useState(false);

  useEffect(() => {
    if (order) {
      setResolvedOrder(order);
      return;
    }
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const urlOrderNum = params.get("order") || "";
    const urlSessionId = params.get("checkout_session_id") || params.get("sessionId") || "";
    const urlPaymentId = params.get("paymentId") || "";
    const urlCloverOrderId = params.get("orderId") || "";

    let savedPending: any = null;
    try {
      const raw = localStorage.getItem("hoagy_pending_clover_order");
      if (raw) savedPending = JSON.parse(raw);
    } catch {
      savedPending = null;
    }

    const targetOrderNumber = urlOrderNum || savedPending?.orderNumber || "";
    const targetOrderId = savedPending?.orderId;
    const targetSessionId = urlSessionId || savedPending?.checkoutSessionId || "";

    if (!targetOrderNumber && !targetOrderId) return;

    let active = true;
    setIsVerifyingRedirect(true);
    verifyHostedCheckout({
      order_id: targetOrderId,
      order_number: targetOrderNumber,
      checkout_session_id: targetSessionId,
      clover_payment_id: urlPaymentId || undefined,
      clover_order_id: urlCloverOrderId || undefined,
    })
      .then(async (res) => {
        if (!active) return;
        const apiOrder =
          res.order ||
          (targetOrderNumber ? await getOrderDetail(targetOrderNumber).catch(() => null) : null);

        if (apiOrder) {
          setResolvedOrder({
            orderId: apiOrder.orderId || apiOrder.order_number,
            timestamp: apiOrder.timestamp || new Date().toLocaleString(),
            customerName: apiOrder.customerName || apiOrder.customer_name || "",
            customerEmail: apiOrder.customerEmail || apiOrder.customer_email || "",
            customerPhone: apiOrder.customerPhone || apiOrder.customer_phone || "",
            fulfillmentType: apiOrder.fulfillmentType || apiOrder.fulfillment_type || "PICKUP",
            deliveryAddress: apiOrder.deliveryAddress || apiOrder.delivery_address || "",
            orderNotes: apiOrder.orderNotes || apiOrder.order_notes || "",
            subtotal: Number(apiOrder.subtotal || 0),
            tax: Number(apiOrder.tax || 0),
            deliveryFee: Number(apiOrder.deliveryFee || 0),
            total: Number(apiOrder.total || 0),
            items: (apiOrder.items || []).map((it: any) => ({
              id: String(it.id),
              name: it.name || it.item_name,
              quantity: it.quantity || 1,
              numericPrice: it.unitPrice ?? (it.numericPrice || 0) / Math.max(1, it.quantity || 1),
              img: it.img || "",
              selectedOptions: it.selectedOptions || [],
            })),
          });
          if (res.paid) {
            clearCart();
            localStorage.removeItem("hoagy_pending_clover_order");
            refreshLoyalty().catch(() => {});
            if (!isAuthenticated && (apiOrder.orderId || apiOrder.order_number || targetOrderNumber)) {
              saveGuestOrderNumber(apiOrder.orderId || apiOrder.order_number || targetOrderNumber);
            }
          }
        } else if (savedPending?.orderData) {
          setResolvedOrder(savedPending.orderData);
          if (res.paid) {
            clearCart();
            localStorage.removeItem("hoagy_pending_clover_order");
            refreshLoyalty().catch(() => {});
            if (!isAuthenticated && savedPending.orderNumber) {
              saveGuestOrderNumber(savedPending.orderNumber);
            }
          }
        }
      })
      .finally(() => {
        if (active) setIsVerifyingRedirect(false);
      });

    return () => {
      active = false;
    };
  }, [order, clearCart]);

  // Fallback data if navigated directly
  const orderData = resolvedOrder || {
    orderId: "HH-94820",
    timestamp: "Oct 30, 2026, 8:45 PM",
    customerName: "Alex Morgan",
    customerEmail: "alex.morgan@example.com",
    customerPhone: "(773) 891-2416",
    fulfillmentType: "PICKUP" as const,
    deliveryAddress: "Store Pickup: 7116 S Yates Blvd, Chicago, IL 60649",
    orderNotes: "Extra sweet peppers on the side please",
    subtotal: 21.98,
    tax: 2.25,
    deliveryFee: 0.0,
    total: 24.23,
    items: [
      {
        id: "hoagy-italian-beef-regular-12-inch",
        name: "Hoagy Italian Beef",
        price: "$9.99",
        numericPrice: 9.99,
        quantity: 1,
        img: "images/italian-beef-sandwich.webp",
        selectedOptions: ["Bread: French Hoagy Roll", "Peppers: Sweet Peppers"],
      },
      {
        id: "classic-cheeseburger",
        name: "1/2 Lb Steak Burger",
        price: "$10.99",
        numericPrice: 10.99,
        quantity: 1,
        img: "images/categories/signature-cheeseburger.webp",
        selectedOptions: ["Bread: Toasted Brioche", "Extras: Melted Cheddar"],
      },
    ],
  };

  return (
    <div className="customer-page-container" id="orderConfirmationPage">
      <div className="customer-page-inner">
        <div className="confirmation-card">
          {/* Top Hero Checkmark */}
          <div className="confirmation-hero">
            <div className="confirmation-badge-icon" aria-hidden="true">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#c46800" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </div>
            <span className="confirmation-order-num">Order #{orderData.orderId}</span>
            <h1 className="customer-page-title" style={{ marginTop: "8px" }}>
              {isVerifyingRedirect ? "Confirming Payment..." : "Order Received!"}
            </h1>
            <p className="customer-page-subtitle" style={{ margin: "6px auto 0" }}>
              Thank you, <strong style={{ color: "#18120e" }}>{orderData.customerName}</strong>. Your ticket has been submitted to the grill.
            </p>
          </div>

          {/* Order Metadata Details */}
          <div className="confirmation-meta-box">
            <div className="confirmation-meta-grid">
              <div>
                <span className="confirmation-meta-label">Order Timestamp</span>
                <span className="confirmation-meta-value">{orderData.timestamp}</span>
              </div>

              <div>
                <span className="confirmation-meta-label">Fulfillment Status</span>
                <span className="confirmation-meta-value confirmation-meta-value--gold">
                  {orderData.fulfillmentType === "DELIVERY" ? "Local Delivery (3 mi)" : "Store Pickup Ready ~20m"}
                </span>
              </div>

              <div>
                <span className="confirmation-meta-label">Contact Details</span>
                <span className="confirmation-meta-value">{orderData.customerPhone}</span>
                <span className="confirmation-meta-sub">{orderData.customerEmail}</span>
              </div>

              <div>
                <span className="confirmation-meta-label">Destination / Pickup</span>
                <span className="confirmation-meta-value" style={{ fontSize: "0.85rem", lineHeight: "1.4" }}>
                  {orderData.deliveryAddress}
                </span>
              </div>
            </div>

            {orderData.orderNotes && (
              <div className="confirmation-notes-box">
                <span className="confirmation-notes-label">Special Cooking Instructions:</span>
                <span className="confirmation-notes-text">"{orderData.orderNotes}"</span>
              </div>
            )}
          </div>

          {/* Ordered Items Preview */}
          <div className="confirmation-items-box">
            <h3 className="confirmation-items-title">Ordered Items</h3>
            <div className="confirmation-items-list">
              {orderData.items.map((item: any, idx: number) => (
                <div key={idx} className="confirmation-item-row">
                  <div>
                    <div style={{ fontWeight: 700, color: "#18120e" }}>
                      {item.quantity}× {item.name}
                    </div>
                    {item.selectedOptions && item.selectedOptions.length > 0 && (
                      <div className="order-item-modifiers" style={{ marginTop: "4px" }}>
                        {item.selectedOptions.map((opt: string, oIdx: number) => (
                          <span key={oIdx} className="order-modifier-pill">
                            {opt}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div style={{ fontWeight: 700, color: "#b85200" }}>
                    ${((item.numericPrice || 9.99) * item.quantity).toFixed(2)}
                  </div>
                </div>
              ))}
            </div>

            {/* Total Row */}
            <div className="confirmation-totals-box">
              <div className="summary-calc-row">
                <span>Items Subtotal</span>
                <span>${orderData.subtotal.toFixed(2)}</span>
              </div>
              {orderData.tax > 0 && (
                <div className="summary-calc-row">
                  <span>Chicago Meal Tax</span>
                  <span>${orderData.tax.toFixed(2)}</span>
                </div>
              )}
              {orderData.deliveryFee > 0 && (
                <div className="summary-calc-row">
                  <span>Local Delivery Fee</span>
                  <span>${orderData.deliveryFee.toFixed(2)}</span>
                </div>
              )}
              <div className="summary-calc-row total-row">
                <span>Grand Total</span>
                <span className="gold-val">${orderData.total.toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Next Steps Card */}
          <div className="confirmation-next-steps">
            <h4 className="confirmation-next-title">What happens next?</h4>
            <ul className="confirmation-steps-list">
              <li>Our South Side kitchen is seasoning and grilling your order fresh.</li>
              <li>Track your live preparation and fulfillment status anytime under <strong>My Orders</strong> or from the live status bar below.</li>
              <li>
                {orderData.fulfillmentType === "DELIVERY"
                  ? `Please keep ${orderData.customerPhone} handy in case our delivery driver needs to reach you at drop-off, or call (773) 891-2416 with Order #${orderData.orderId}.`
                  : `Head to 7116 S Yates Blvd counter for pickup in ~15–25 minutes (keep Order #${orderData.orderId} handy, or call (773) 891-2416 with any updates).`}
              </li>
            </ul>
          </div>

          {/* Action Navigation */}
          <div className="confirmation-actions-row">
            <button
              type="button"
              className="orders-action-btn orders-action-btn--primary"
              onClick={onNavigateOrders}
            >
              View in My Orders
            </button>
            <button
              type="button"
              className="orders-action-btn orders-action-btn--secondary"
              onClick={onNavigateMenu}
            >
              Back to Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrderConfirmationPage;

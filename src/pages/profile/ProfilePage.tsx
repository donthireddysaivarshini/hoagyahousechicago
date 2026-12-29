import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth, type SavedAddressItem } from "../../context/AuthContext";
import { useCart } from "../../context/CartContext";
import { useLoyalty } from "../../context/LoyaltyContext";
import {
  createSavedAddress,
  deleteSavedAddress,
  getOrderHistory,
  listSavedAddresses,
  LoyaltyRewardData,
  resolveMediaUrl,
  setDefaultSavedAddress,
  updateProfileAPI,
} from "../../services/api";
import { DeliveryMapModal, MapPickedLocation } from "../../components/common/DeliveryMapModal";
import RewardRedeemModal from "../../components/loyalty/RewardRedeemModal";
import "../../styles/customer-pages.css";
import "../../styles/loyalty.css";

interface ProfilePageProps {
  onNavigateMenu: () => void;
  onNavigateOrders?: () => void;
  onLogout: () => void;
}

type AccountTab = "details" | "loyalty" | "orders" | "addresses";

export const ProfilePage: React.FC<ProfilePageProps> = ({
  onNavigateMenu,
  onLogout,
}) => {
  const { user, refreshUser, logout } = useAuth();
  const { addToCart, showToast: showCartToast, setIsCartOpen, addRewardRedemption } = useCart();
  const { accountData, rewards, settings: loyaltySettings, refreshLoyalty } = useLoyalty();
  const [customizeReward, setCustomizeReward] = useState<LoyaltyRewardData | null>(null);

  const [activeTab, setActiveTab] = useState<AccountTab>("details");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [savedAddresses, setSavedAddresses] = useState<SavedAddressItem[]>([]);

  // Saved addresses tab state
  const [addrLabel, setAddrLabel] = useState("Home");
  const [street, setStreet] = useState("");
  const [apt, setApt] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [pinnedCoords, setPinnedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isMapOpen, setIsMapOpen] = useState(false);

  // Account orders tab state
  const [accountOrders, setAccountOrders] = useState<any[]>([]);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [reorderSuccessId, setReorderSuccessId] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [isSavedToast, setIsSavedToast] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadAccountOrders = useCallback(async () => {
    if (!user) return;
    setIsLoadingOrders(true);
    try {
      const list = await getOrderHistory();
      if (Array.isArray(list)) setAccountOrders(list);
    } catch {
      // Keep previous list on transient error
    } finally {
      setIsLoadingOrders(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    setName(user.full_name || "");
    setPhone(user.phone_number || "");
    if (Array.isArray(user.saved_addresses)) {
      setSavedAddresses(user.saved_addresses);
    }
    listSavedAddresses()
      .then((rows) => {
        if (Array.isArray(rows)) setSavedAddresses(rows);
      })
      .catch(() => {});
    loadAccountOrders();
  }, [user, loadAccountOrders]);

  // Keep My Orders live-synced when admin updates status & clicks Save
  useEffect(() => {
    if (!user) return;
    const onFocus = () => loadAccountOrders();
    window.addEventListener("focus", onFocus);
    const hasActive = accountOrders.some(
      (o) => o.status && o.status !== "COMPLETED" && o.status !== "CANCELLED"
    );
    if (!hasActive) {
      return () => window.removeEventListener("focus", onFocus);
    }
    const timer = setInterval(loadAccountOrders, 8000);
    return () => {
      window.removeEventListener("focus", onFocus);
      clearInterval(timer);
    };
  }, [user, accountOrders, loadAccountOrders]);

  const email = user?.email || "";
  const firstLetter = useMemo(() => {
    const src = (name || email || "H").trim();
    return src.charAt(0).toUpperCase() || "H";
  }, [name, email]);

  const showToast = (msg: string) => {
    setIsSavedToast(msg);
    setTimeout(() => setIsSavedToast(null), 3200);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setIsSaving(true);
    try {
      await updateProfileAPI({
        full_name: name.trim(),
        phone_number: phone.trim(),
      });
      await refreshUser();
      showToast("Account details updated.");
    } catch (err: any) {
      setProfileError(err?.message || "Could not update your profile. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddAddress = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!street.trim() || !zipCode.trim()) {
      setProfileError("Please enter both a Chicago street address and 5-digit ZIP code.");
      return;
    }
    if (savedAddresses.length >= 3) {
      setProfileError("Maximum 3 saved addresses allowed. Remove an existing address first.");
      return;
    }
    setProfileError(null);
    setIsSaving(true);
    try {
      await createSavedAddress({
        label: addrLabel.trim() || "Home",
        street_address: street.trim(),
        apartment_suite: apt.trim(),
        city: "Chicago",
        state: "IL",
        postal_code: zipCode.trim(),
        latitude: pinnedCoords?.lat ?? null,
        longitude: pinnedCoords?.lng ?? null,
        is_default: savedAddresses.length === 0,
      });
      const freshAddrs = await listSavedAddresses();
      setSavedAddresses(freshAddrs);
      setStreet("");
      setApt("");
      setZipCode("");
      setPinnedCoords(null);
      await refreshUser();
      showToast("Saved address added.");
    } catch (err: any) {
      setProfileError(err?.message || "Could not save address.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSetDefault = async (id: number) => {
    setProfileError(null);
    try {
      await setDefaultSavedAddress(id);
      const freshAddrs = await listSavedAddresses();
      setSavedAddresses(freshAddrs);
      await refreshUser();
      showToast("Default delivery address updated.");
    } catch (err: any) {
      setProfileError(err?.message || "Could not set default address.");
    }
  };

  const handleDeleteAddress = async (id: number) => {
    setProfileError(null);
    try {
      await deleteSavedAddress(id);
      const freshAddrs = await listSavedAddresses().catch(() =>
        savedAddresses.filter((a) => a.id !== id)
      );
      setSavedAddresses(freshAddrs);
      await refreshUser();
      showToast("Saved address removed.");
    } catch (err: any) {
      setProfileError(err?.message || "Could not remove saved address.");
    }
  };

  const handleMapPicked = (loc: MapPickedLocation) => {
    setIsMapOpen(false);
    setPinnedCoords({ lat: loc.lat, lng: loc.lng });
    if (loc.street) setStreet(loc.street);
    if (loc.zipCode) setZipCode(loc.zipCode);
  };

  const handleReorder = (o: any) => {
    (o.items || []).forEach((it: any) => {
      const qty = it.quantity || 1;
      const unitPrice =
        typeof it.unitPrice === "number" ? it.unitPrice : (it.numericPrice || 0) / Math.max(1, qty);
      addToCart(
        {
          id: it.productId ? String(it.productId) : `reorder-${String(it.name || "").toLowerCase()}`,
          productId: it.productId,
          variantId: it.variantId || undefined,
          variantName: it.variantName || undefined,
          name: it.name || it.item_name,
          price: `$${unitPrice.toFixed(2)}`,
          numericPrice: unitPrice,
          img: resolveMediaUrl(it.img) || "images/categories/signature-cheeseburger.webp",
          selectedOptions: it.selectedOptions || [],
          modifierIds: it.modifierIds || [],
        },
        qty
      );
    });
    const orderNum = o.orderId || o.order_number || String(o.id);
    setReorderSuccessId(orderNum);
    showCartToast(`Items from order #${orderNum} added to your cart!`);
    setTimeout(() => {
      setReorderSuccessId(null);
      setIsCartOpen(true);
    }, 650);
  };

  const handleSignOutClick = async () => {
    await logout().catch(() => {});
    onLogout();
  };

  return (
    <div className="customer-page-container" id="profilePage">
      <div className="customer-page-inner">
        {/* Page Header */}
        <div className="customer-page-header">
          <div className="customer-page-badge">My Account</div>
          <h1 className="customer-page-title">Account, Orders &amp; Addresses</h1>
          <p className="customer-page-subtitle">
            Manage your details, track orders, and save Chicago delivery addresses for fast checkout.
          </p>
        </div>

        {isSavedToast && (
          <div className="profile-feedback-alert profile-feedback-alert--success" role="status">
            <svg
              className="profile-feedback-icon"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="20 6 9 17 4 12" />
            </svg>
            <span>{isSavedToast}</span>
          </div>
        )}

        {profileError && (
          <div
            className="profile-feedback-alert"
            role="alert"
            style={{
              background: "rgba(220, 38, 38, 0.08)",
              border: "1px solid rgba(220, 38, 38, 0.35)",
              color: "#b91c1c",
            }}
          >
            <span>{profileError}</span>
          </div>
        )}

        <div className="profile-grid">
          {/* Left Column: Account Summary & 3 Section Switcher */}
          <aside className="profile-sidebar-card">
            <div className="profile-avatar-wrap" aria-hidden="true">
              {firstLetter}
            </div>
            <h2 className="profile-name">{name || "Hoagy House Member"}</h2>
            <div className="profile-email">{email}</div>

            <div className="profile-badge-row">
              <span className="profile-member-pill">
                <span className="profile-member-dot" aria-hidden="true" />
                <span>
                  {accountOrders.length} Order{accountOrders.length === 1 ? "" : "s"} · {savedAddresses.length}/3 Addresses
                </span>
              </span>
            </div>

            <div className="profile-actions-stack">
              <button
                type="button"
                className={`profile-action-btn ${
                  activeTab === "details" ? "profile-action-btn--primary" : "profile-action-btn--secondary"
                }`}
                onClick={() => setActiveTab("details")}
              >
                Account Details
              </button>

              <button
                type="button"
                className={`profile-action-btn ${
                  activeTab === "loyalty" ? "profile-action-btn--primary" : "profile-action-btn--secondary"
                }`}
                onClick={() => {
                  setActiveTab("loyalty");
                  refreshLoyalty().catch(() => {});
                }}
              >
                ★ Loyalty Rewards ({accountData?.account.currentBalance ?? user?.loyalty?.currentBalance ?? 0} pts)
              </button>

              <button
                type="button"
                className={`profile-action-btn ${
                  activeTab === "orders" ? "profile-action-btn--primary" : "profile-action-btn--secondary"
                }`}
                onClick={() => setActiveTab("orders")}
              >
                My Orders ({accountOrders.length})
              </button>

              <button
                type="button"
                className={`profile-action-btn ${
                  activeTab === "addresses" ? "profile-action-btn--primary" : "profile-action-btn--secondary"
                }`}
                onClick={() => setActiveTab("addresses")}
              >
                Saved Addresses ({savedAddresses.length})
              </button>

              <button
                type="button"
                className="profile-action-btn profile-action-btn--secondary"
                onClick={onNavigateMenu}
              >
                Browse Menu
              </button>

              <button
                type="button"
                className="profile-action-btn profile-action-btn--logout"
                onClick={handleSignOutClick}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                <span>Logout</span>
              </button>
            </div>
          </aside>

          {/* Right Column: Active Tab View */}
          <section className="checkout-card profile-details-card">
            {activeTab === "details" && (
              <>
                <h2 className="checkout-card__title">
                  <span>Account Details</span>
                </h2>
                <form onSubmit={handleSaveProfile} className="profile-form">
                  <div className="profile-form-section">
                    <h3 className="profile-form-section-title">Personal &amp; Contact Info</h3>
                    <div className="form-row two-col">
                      <div className="form-group">
                        <label className="form-label" htmlFor="prof-name">Full Name</label>
                        <input
                          id="prof-name"
                          type="text"
                          required
                          className="form-input"
                          placeholder="Your full name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label" htmlFor="prof-email">Email Address</label>
                        <input
                          id="prof-email"
                          type="email"
                          disabled
                          className="form-input form-input--disabled"
                          value={email}
                        />
                        <span className="form-input-hint">Signed-in account email</span>
                      </div>
                    </div>

                    <div className="form-group" style={{ marginTop: "12px" }}>
                      <label className="form-label" htmlFor="prof-phone">US Phone Number (+1)</label>
                      <input
                        id="prof-phone"
                        type="tel"
                        className="form-input"
                        placeholder="(773) 891-2416"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="profile-form-footer">
                    <button
                      type="submit"
                      className="profile-submit-btn"
                      disabled={isSaving}
                    >
                      {isSaving ? "Saving..." : "Save Account Details"}
                    </button>
                  </div>
                </form>
              </>
            )}

            {activeTab === "loyalty" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
                  <h2 className="checkout-card__title" style={{ margin: 0 }}>
                    <span>{loyaltySettings?.programName || "Hoagy House Rewards"}</span>
                  </h2>
                  <button
                    type="button"
                    className="orders-action-btn orders-action-btn--secondary"
                    style={{ height: "34px", minHeight: "34px", padding: "0 14px", fontSize: "0.75rem" }}
                    onClick={() => refreshLoyalty()}
                  >
                    Refresh Points
                  </button>
                </div>

                {/* Balance Summary Cards */}
                <div className="loyalty-stats-grid">
                  <div className="loyalty-stat-box loyalty-stat-box--highlight">
                    <div className="loyalty-stat-label">Available Points</div>
                    <div className="loyalty-stat-value">
                      {(accountData?.account.currentBalance ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="loyalty-stat-box">
                    <div className="loyalty-stat-label">Total Points Earned</div>
                    <div className="loyalty-stat-value" style={{ color: "#15803d" }}>
                      {(accountData?.account.lifetimeEarned ?? 0).toLocaleString()}
                    </div>
                  </div>
                  <div className="loyalty-stat-box">
                    <div className="loyalty-stat-label">Total Points Redeemed</div>
                    <div className="loyalty-stat-value" style={{ color: "#b85200" }}>
                      {(accountData?.account.lifetimeRedeemed ?? 0).toLocaleString()}
                    </div>
                  </div>
                </div>

                {/* Progress Towards Next Reward */}
                {accountData && (
                  <div className="loyalty-progress-card" style={{ marginBottom: "20px" }}>
                    <div className="loyalty-progress-top">
                      <span>
                        Current points: {accountData.progress.currentPoints.toLocaleString()} /{" "}
                        {accountData.progress.pointsRequired.toLocaleString()}
                      </span>
                      <span>{accountData.progress.progressPercent}%</span>
                    </div>
                    <div className="loyalty-progress-bar">
                      <div
                        className="loyalty-progress-fill"
                        style={{ width: `${accountData.progress.progressPercent}%` }}
                      />
                    </div>
                    <p className="loyalty-progress-msg">
                      {accountData.progress.isUnlocked
                        ? `Congratulations! You've unlocked a ${accountData.progress.targetRewardName}!`
                        : `${accountData.progress.pointsRemaining.toLocaleString()} more points until your ${accountData.progress.targetRewardName}!`}
                    </p>
                  </div>
                )}

                {/* Unlocked Notification */}
                {accountData && accountData.unlockedRewards.length > 0 && (
                  <div className="loyalty-unlocked-banner" style={{ marginBottom: "20px" }}>
                    <strong>
                      Congratulations! You&apos;ve unlocked {accountData.unlockedRewards[0].name}!
                    </strong>
                    <span style={{ display: "block", fontSize: "0.82rem", marginTop: "3px" }}>
                      Click &ldquo;Redeem Reward&rdquo; below to add it to your cart for $0.00.
                    </span>
                  </div>
                )}

                {/* Available Rewards Catalog */}
                <h3 className="profile-form-section-title" style={{ marginTop: "10px" }}>
                  Available Rewards ({rewards.length})
                </h3>
                {rewards.length === 0 ? (
                  <p style={{ color: "#5c5249", fontSize: "0.88rem" }}>No active rewards configured yet.</p>
                ) : (
                  <div className="loyalty-rewards-grid">
                    {rewards.map((rw) => {
                      const bal = accountData?.account.currentBalance ?? 0;
                      const unlocked = bal >= rw.pointsRequired && rw.isAvailable;
                      return (
                        <div key={rw.id} className="loyalty-reward-tile">
                          <img
                            src={resolveMediaUrl(rw.imageUrl) || "/images/italian-beef-sandwich.webp"}
                            alt={rw.name}
                            className="loyalty-reward-tile__img"
                            onError={(e) => {
                              e.currentTarget.src = "/images/italian-beef-sandwich.webp";
                            }}
                          />
                          <div className="loyalty-reward-tile__body">
                            <div style={{ fontWeight: 800, fontSize: "0.96rem", color: "#18120e" }}>
                              {rw.name}
                            </div>
                            <div style={{ fontSize: "0.78rem", color: "#5c5249" }}>
                              {rw.productName}{rw.variantName ? ` (${rw.variantName})` : ""} · Normally {rw.normalPrice}
                            </div>
                            {rw.rewardDescription && (
                              <p style={{ margin: "2px 0", fontSize: "0.78rem", color: "#4a3e34", flex: 1 }}>
                                {rw.rewardDescription}
                              </p>
                            )}
                            <div style={{ fontWeight: 800, fontSize: "0.82rem", color: "#b85200", marginTop: "4px" }}>
                              {rw.pointsRequired.toLocaleString()} pts required
                            </div>
                            <button
                              type="button"
                              disabled={!unlocked}
                              className={`orders-action-btn ${
                                unlocked ? "orders-action-btn--primary" : "orders-action-btn--secondary"
                              }`}
                              style={{ width: "100%", marginTop: "6px", opacity: unlocked ? 1 : 0.6 }}
                              onClick={() => {
                                if (!unlocked) return;
                                if (rw.modifierGroups && rw.modifierGroups.length > 0) {
                                  setCustomizeReward(rw);
                                } else {
                                  const ok = addRewardRedemption(
                                    {
                                      rewardId: rw.id,
                                      name: rw.name,
                                      productName: rw.productName,
                                      variantName: rw.variantName,
                                      imageUrl: rw.imageUrl,
                                      pointsRequired: rw.pointsRequired,
                                      modifierIds: [],
                                      selectedOptions: [],
                                      paidExtraPrice: 0,
                                    },
                                    loyaltySettings?.maxRewardsPerOrder ?? 1
                                  );
                                  if (ok) setIsCartOpen(true);
                                }
                              }}
                            >
                              {unlocked
                                ? "Redeem Reward"
                                : `Need ${(rw.pointsRequired - bal).toLocaleString()} more pts`}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Transaction History Ledger */}
                <h3 className="profile-form-section-title">Points Transaction History</h3>
                {!accountData || accountData.transactions.length === 0 ? (
                  <p style={{ color: "#5c5249", fontSize: "0.86rem" }}>
                    No loyalty transactions yet. Every $1 spent earns {loyaltySettings?.pointsPerDollar ?? 10} points!
                  </p>
                ) : (
                  <div className="loyalty-tx-list">
                    {accountData.transactions.map((tx) => (
                      <div key={tx.id} className="loyalty-tx-row">
                        <div style={{ flex: "1 1 240px" }}>
                          <div style={{ fontWeight: 700, color: "#18120e" }}>{tx.transactionLabel}</div>
                          <div style={{ fontSize: "0.78rem", color: "#5c5249" }}>{tx.description}</div>
                          {tx.reason && (
                            <div style={{ fontSize: "0.74rem", color: "#78716c" }}>Note: {tx.reason}</div>
                          )}
                          <div style={{ fontSize: "0.72rem", color: "#8c8074", marginTop: "2px" }}>
                            {tx.createdAt}{tx.orderNumber ? ` · Order #${tx.orderNumber}` : ""}
                          </div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div className={tx.pointsDelta >= 0 ? "loyalty-tx-delta--pos" : "loyalty-tx-delta--neg"}>
                            {tx.pointsDelta >= 0 ? "+" : ""}
                            {tx.pointsDelta.toLocaleString()} pts
                          </div>
                          <div style={{ fontSize: "0.72rem", color: "#5c5249" }}>
                            Balance: {tx.balanceAfter.toLocaleString()} pts
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === "orders" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "16px" }}>
                  <h2 className="checkout-card__title" style={{ marginBottom: 0 }}>
                    <span>My Orders</span>
                  </h2>
                  <button
                    type="button"
                    onClick={loadAccountOrders}
                    className="orders-action-btn orders-action-btn--secondary"
                    style={{ height: "36px", minHeight: "36px", padding: "0 14px", fontSize: "0.75rem" }}
                  >
                    Refresh
                  </button>
                </div>

                {isLoadingOrders && accountOrders.length === 0 ? (
                  <p style={{ color: "#5c5249", fontSize: "0.9rem" }}>Loading your orders...</p>
                ) : accountOrders.length === 0 ? (
                  <div className="orders-empty-state" style={{ padding: "40px 20px" }}>
                    <h3 className="orders-empty-title">No orders yet</h3>
                    <p className="orders-empty-desc">
                      Orders you place with your account email will show up here.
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
                  <div className="orders-list-stack">
                    {accountOrders.map((o) => {
                      const orderNum = o.orderId || o.order_number || String(o.id);
                      const rawStatus = o.status || "CONFIRMED";
                      const isLive = rawStatus !== "COMPLETED" && rawStatus !== "CANCELLED";
                      const pillClass =
                        rawStatus === "COMPLETED"
                          ? "fulfilled"
                          : rawStatus === "CANCELLED"
                          ? "cancelled"
                          : rawStatus === "PREPARING" || rawStatus === "READY_FOR_PICKUP" || rawStatus === "OUT_FOR_DELIVERY"
                          ? "kitchen"
                          : "confirmed";
                      const dest =
                        (o.fulfillmentType || o.fulfillment_type) === "PICKUP"
                          ? "Store Pickup: 7116 S Yates Blvd, Chicago, IL 60649"
                          : `Local Delivery: ${o.deliveryAddress || o.delivery_address || "Chicago, IL"}`;

                      return (
                        <article
                          key={orderNum}
                          className={`order-card-scannable ${isLive ? "order-card-scannable--live" : ""}`}
                        >
                          <div className="order-row-top">
                            <span className="order-num-tag">Order #{orderNum}</span>
                            <span className="order-total-highlight">${Number(o.total || 0).toFixed(2)}</span>
                          </div>
                          <div className="order-row-status">
                            <div className="order-status-badge-wrap">
                              <span className={`order-status-pill ${pillClass}`}>
                                {o.statusLabel || rawStatus}
                              </span>
                              {isLive && <span className="order-live-pulse-badge">LIVE TICKET</span>}
                            </div>
                            <span className="order-date-text">{o.timestamp || ""}</span>
                          </div>
                          <div className="order-row-fulfillment">
                            <span className="order-destination-text">{dest}</span>
                          </div>
                          <div className="order-row-items">
                            {(o.items || []).map((it: any, idx: number) => (
                              <div key={idx} className="order-item-line">
                                <div className="order-item-left">
                                  <img
                                    src={
                                      resolveMediaUrl(it.img) ||
                                      "/images/categories/signature-cheeseburger.webp"
                                    }
                                    alt={it.name || it.item_name}
                                    className="order-item-thumb"
                                    loading="lazy"
                                    onError={(e) => {
                                      e.currentTarget.src = "/images/categories/signature-cheeseburger.webp";
                                    }}
                                  />
                                  <div className="order-item-meta">
                                    <div className="order-item-headline">
                                      <span className="order-item-qty">{it.quantity || 1}×</span>
                                      <span className="order-item-title">{it.name || it.item_name}</span>
                                    </div>
                                    {it.selectedOptions && it.selectedOptions.length > 0 && (
                                      <span className="order-item-opts">({it.selectedOptions.join(" · ")})</span>
                                    )}
                                  </div>
                                </div>
                                <span className="order-item-cost">
                                  ${Number(it.numericPrice || 0).toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div className="order-row-actions">
                            <button
                              type="button"
                              className="orders-action-btn orders-action-btn--primary"
                              onClick={() => handleReorder(o)}
                            >
                              {reorderSuccessId === orderNum ? "Added to Cart" : "Reorder Combo"}
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {activeTab === "addresses" && (
              <div>
                <h2 className="checkout-card__title">
                  <span>Saved Delivery Addresses ({savedAddresses.length}/3)</span>
                </h2>

                {savedAddresses.length === 0 ? (
                  <p style={{ color: "#5c5249", fontSize: "0.88rem", marginBottom: "16px" }}>
                    No delivery addresses saved yet. Add up to 3 Chicago addresses for one-click checkout.
                  </p>
                ) : (
                  <div style={{ display: "grid", gap: "10px", marginBottom: "20px" }}>
                    {savedAddresses.map((addr) => (
                      <div
                        key={addr.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          flexWrap: "wrap",
                          gap: "12px",
                          padding: "12px 14px",
                          borderRadius: "12px",
                          border: addr.is_default
                            ? "1.5px solid rgba(243, 146, 0, 0.55)"
                            : "1px solid rgba(28, 21, 16, 0.12)",
                          background: addr.is_default ? "#fff8ed" : "#fbf8f4",
                        }}
                      >
                        <div style={{ flex: "1 1 220px" }}>
                          <div style={{ fontWeight: 800, fontSize: "0.9rem", color: "#b85200" }}>
                            {addr.label} {addr.is_default ? "· Default" : ""}
                          </div>
                          <div style={{ fontSize: "0.86rem", color: "#18120e", marginTop: "2px" }}>
                            {addr.street_address}
                            {addr.apartment_suite ? `, ${addr.apartment_suite}` : ""}, {addr.city}, {addr.state}{" "}
                            {addr.postal_code}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                          {!addr.is_default && (
                            <button
                              type="button"
                              onClick={() => handleSetDefault(addr.id)}
                              className="orders-action-btn orders-action-btn--secondary"
                              style={{ height: "34px", minHeight: "34px", padding: "0 12px", fontSize: "0.74rem" }}
                            >
                              Set Default
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(addr.id)}
                            style={{
                              height: "34px",
                              background: "#ffffff",
                              border: "1px solid rgba(185, 28, 28, 0.3)",
                              color: "#b91c1c",
                              borderRadius: "999px",
                              padding: "0 12px",
                              fontSize: "0.74rem",
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {savedAddresses.length < 3 && (
                  <form
                    onSubmit={handleAddAddress}
                    style={{
                      paddingTop: "16px",
                      borderTop: "1px solid rgba(28, 21, 16, 0.08)",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "12px" }}>
                      <h3 className="profile-form-section-title" style={{ margin: 0 }}>
                        Add New Address
                      </h3>
                      <button
                        type="button"
                        onClick={() => setIsMapOpen(true)}
                        className="orders-action-btn orders-action-btn--secondary"
                        style={{ height: "34px", minHeight: "34px", padding: "0 12px", fontSize: "0.74rem" }}
                      >
                        Pick Pin on Map
                      </button>
                    </div>

                    <div className="form-row two-col">
                      <div className="form-group">
                        <label className="form-label" htmlFor="prof-addr-label">Label</label>
                        <input
                          id="prof-addr-label"
                          type="text"
                          className="form-input"
                          placeholder="Home / Work"
                          value={addrLabel}
                          onChange={(e) => setAddrLabel(e.target.value)}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label" htmlFor="prof-zip">US ZIP Code</label>
                        <input
                          id="prof-zip"
                          type="text"
                          required
                          className="form-input"
                          placeholder="60649"
                          value={zipCode}
                          onChange={(e) => {
                            setPinnedCoords(null);
                            setZipCode(e.target.value);
                          }}
                        />
                      </div>
                    </div>

                    <div className="form-row two-col" style={{ marginTop: "8px" }}>
                      <div className="form-group">
                        <label className="form-label" htmlFor="prof-address">Street Address</label>
                        <input
                          id="prof-address"
                          type="text"
                          required
                          className="form-input"
                          placeholder="7300 S Shore Dr"
                          value={street}
                          onChange={(e) => {
                            setPinnedCoords(null);
                            setStreet(e.target.value);
                          }}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label" htmlFor="prof-apt">Apt / Suite (Optional)</label>
                        <input
                          id="prof-apt"
                          type="text"
                          className="form-input"
                          placeholder="Apt 3B"
                          value={apt}
                          onChange={(e) => setApt(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="profile-form-footer">
                      <button
                        type="submit"
                        className="profile-submit-btn"
                        disabled={isSaving}
                      >
                        {isSaving ? "Saving..." : "+ Save Address"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      <DeliveryMapModal
        isOpen={isMapOpen}
        initialLat={pinnedCoords?.lat ?? null}
        initialLng={pinnedCoords?.lng ?? null}
        maxRadiusMiles={3.0}
        onClose={() => setIsMapOpen(false)}
        onConfirmLocation={handleMapPicked}
      />

      <RewardRedeemModal
        reward={customizeReward}
        isOpen={Boolean(customizeReward)}
        onClose={() => setCustomizeReward(null)}
        onConfirm={(payload) => {
          const ok = addRewardRedemption(payload, loyaltySettings?.maxRewardsPerOrder ?? 1);
          if (ok) setIsCartOpen(true);
        }}
        freeIncludesPaidModifiers={Boolean(loyaltySettings?.freeRewardIncludesPaidModifiers)}
      />
    </div>
  );
};

export default ProfilePage;

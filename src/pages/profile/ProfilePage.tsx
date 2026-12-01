import React, { useEffect, useMemo, useState } from "react";
import { useAuth, type SavedAddressItem } from "../../context/AuthContext";
import {
  createSavedAddress,
  deleteSavedAddress,
  listSavedAddresses,
  updateProfileAPI,
} from "../../services/api";
import "../../styles/customer-pages.css";

interface ProfilePageProps {
  onNavigateMenu: () => void;
  onNavigateOrders: () => void;
  onLogout: () => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  onNavigateMenu,
  onNavigateOrders,
  onLogout,
}) => {
  const { user, refreshUser, logout } = useAuth();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [savedAddresses, setSavedAddresses] = useState<SavedAddressItem[]>([]);

  // New / quick delivery address entry
  const [addrLabel, setAddrLabel] = useState("Home");
  const [street, setStreet] = useState("");
  const [apt, setApt] = useState("");
  const [zipCode, setZipCode] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSavedToast, setIsSavedToast] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.full_name || "");
    setPhone(user.phone_number || "");
    if (Array.isArray(user.saved_addresses)) {
      setSavedAddresses(user.saved_addresses);
      const def =
        user.saved_addresses.find((a) => a.is_default) || user.saved_addresses[0];
      if (def && !street) {
        setStreet(def.street_address || "");
        setApt(def.apartment_suite || "");
        setZipCode(def.postal_code || "");
      }
    }
    listSavedAddresses()
      .then((rows) => {
        if (Array.isArray(rows)) setSavedAddresses(rows);
      })
      .catch(() => {});
  }, [user]);

  const email = user?.email || "";
  const initials = useMemo(() => {
    const src = (name || email || "HH").trim();
    const parts = src.split(/\s+/);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return src.slice(0, 2).toUpperCase();
  }, [name, email]);

  const showToast = (msg: string) => {
    setIsSavedToast(msg);
    setTimeout(() => setIsSavedToast(null), 3200);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setIsSaving(true);
    try {
      await updateProfileAPI({
        full_name: name.trim(),
        phone_number: phone.trim(),
      });

      const trimmedStreet = street.trim();
      const trimmedZip = zipCode.trim();
      const matchingExisting = savedAddresses.some(
        (a) =>
          a.street_address.toLowerCase() === trimmedStreet.toLowerCase() &&
          a.postal_code === trimmedZip
      );
      if (trimmedStreet && trimmedZip && !matchingExisting && savedAddresses.length < 3) {
        await createSavedAddress({
          label: addrLabel.trim() || "Home",
          street_address: trimmedStreet,
          apartment_suite: apt.trim(),
          city: "Chicago",
          state: "IL",
          postal_code: trimmedZip,
          is_default: savedAddresses.length === 0,
        });
      }

      const freshAddrs = await listSavedAddresses().catch(() => savedAddresses);
      setSavedAddresses(freshAddrs);
      await refreshUser();
      showToast("Profile preferences updated successfully.");
    } catch (err: any) {
      setProfileError(err?.message || "Could not update your profile. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddAddress = async () => {
    if (!street.trim() || !zipCode.trim()) {
      setProfileError("Please enter both a Chicago street address and ZIP code.");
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
        is_default: savedAddresses.length === 0,
      });
      const freshAddrs = await listSavedAddresses();
      setSavedAddresses(freshAddrs);
      await refreshUser();
      showToast("Saved address added.");
    } catch (err: any) {
      setProfileError(err?.message || "Could not save address.");
    } finally {
      setIsSaving(false);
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

  const handleSignOutClick = async () => {
    await logout().catch(() => {});
    onLogout();
  };

  return (
    <div className="customer-page-container" id="profilePage">
      <div className="customer-page-inner">
        {/* Page Header */}
        <div className="customer-page-header">
          <div className="customer-page-badge">Customer Account</div>
          <h1 className="customer-page-title">My Account Profile</h1>
          <p className="customer-page-subtitle">
            Manage your personal contact details, saved Chicago delivery address, and account preferences.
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
              background: "rgba(239, 68, 68, 0.14)",
              borderColor: "rgba(239, 68, 68, 0.45)",
              color: "#fecaca",
            }}
          >
            <span>{profileError}</span>
          </div>
        )}

        <div className="profile-grid">
          {/* Left Column: Member Card & Quick Navigation */}
          <aside className="profile-sidebar-card">
            <div className="profile-avatar-wrap" aria-hidden="true">
              {user?.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt={name || email}
                  style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }}
                />
              ) : (
                initials
              )}
            </div>
            <h2 className="profile-name">{name || "Hoagy House Member"}</h2>
            <div className="profile-email">{email}</div>

            <div className="profile-badge-row">
              <span className="profile-member-pill">
                <span className="profile-member-dot" aria-hidden="true" />
                <span>
                  {user?.order_count !== undefined
                    ? `${user.order_count} Order${user.order_count === 1 ? "" : "s"}`
                    : "Hoagy House Member"}
                </span>
              </span>
            </div>

            <div className="profile-actions-stack">
              <button
                type="button"
                className="profile-action-btn profile-action-btn--primary"
                onClick={onNavigateOrders}
              >
                <span>View Order History</span>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </button>

              <button
                type="button"
                className="profile-action-btn profile-action-btn--secondary"
                onClick={onNavigateMenu}
              >
                <span>Browse Menu</span>
              </button>

              <button
                type="button"
                className="profile-signout-btn"
                onClick={handleSignOutClick}
              >
                Sign Out
              </button>
            </div>
          </aside>

          {/* Right Column: Editable Profile Details in 3 Structured Groups */}
          <section className="checkout-card profile-details-card">
            <h2 className="checkout-card__title">
              <span>Account Settings &amp; Delivery</span>
            </h2>

            <form onSubmit={handleSave} className="profile-form">
              {/* Group 1: Personal Details */}
              <div className="profile-form-section">
                <h3 className="profile-form-section-title">1. Personal Details</h3>
                <div className="form-row two-col">
                  <div className="form-group">
                    <label className="form-label" htmlFor="prof-name">Customer Name</label>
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
                      aria-describedby="prof-email-hint"
                    />
                    <span id="prof-email-hint" className="form-input-hint">
                      Primary verified account email
                    </span>
                  </div>
                </div>
              </div>

              {/* Group 2: Contact Details */}
              <div className="profile-form-section">
                <h3 className="profile-form-section-title">2. Contact Details</h3>
                <div className="form-group">
                  <label className="form-label" htmlFor="prof-phone">Phone Number (for order updates)</label>
                  <input
                    id="prof-phone"
                    type="tel"
                    className="form-input"
                    placeholder="(773) 555-0199"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              {/* Group 3: Delivery Address */}
              <div className="profile-form-section">
                <h3 className="profile-form-section-title">
                  3. Saved Delivery Addresses ({savedAddresses.length}/3)
                </h3>

                {savedAddresses.length > 0 && (
                  <div style={{ display: "grid", gap: "10px", marginBottom: "14px" }}>
                    {savedAddresses.map((addr) => (
                      <div
                        key={addr.id}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "12px",
                          padding: "10px 14px",
                          borderRadius: "10px",
                          border: "1px solid rgba(255, 184, 52, 0.28)",
                          background: "rgba(255, 255, 255, 0.03)",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 600, fontSize: "13px", color: "#ffb834" }}>
                            {addr.label} {addr.is_default ? "· Default" : ""}
                          </div>
                          <div style={{ fontSize: "13px", color: "#e8e3dc" }}>
                            {addr.street_address}
                            {addr.apartment_suite ? `, ${addr.apartment_suite}` : ""}, {addr.city}, {addr.state} {addr.postal_code}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteAddress(addr.id)}
                          style={{
                            background: "transparent",
                            border: "1px solid rgba(255,255,255,0.2)",
                            color: "#fca5a5",
                            borderRadius: "6px",
                            padding: "5px 10px",
                            fontSize: "12px",
                            cursor: "pointer",
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="form-row two-col">
                  <div className="form-group">
                    <label className="form-label" htmlFor="prof-addr-label">Address Label</label>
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
                    <label className="form-label" htmlFor="prof-zip">Chicago ZIP Code</label>
                    <input
                      id="prof-zip"
                      type="text"
                      className="form-input"
                      placeholder="60649"
                      value={zipCode}
                      onChange={(e) => setZipCode(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-row two-col" style={{ marginTop: "8px" }}>
                  <div className="form-group">
                    <label className="form-label" htmlFor="prof-address">
                      Street Address (within 3-mile radius)
                    </label>
                    <input
                      id="prof-address"
                      type="text"
                      className="form-input"
                      placeholder="7116 S Yates Blvd"
                      value={street}
                      onChange={(e) => setStreet(e.target.value)}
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

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginTop: "10px" }}>
                  <span className="profile-zone-indicator">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffb834" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                      <circle cx="12" cy="10" r="3" />
                    </svg>
                    <span>Eligible for Hoagy House 3-mile local Chicago delivery</span>
                  </span>
                  {savedAddresses.length < 3 && (
                    <button
                      type="button"
                      onClick={handleAddAddress}
                      disabled={isSaving}
                      style={{
                        background: "rgba(255, 184, 52, 0.14)",
                        border: "1px solid rgba(255, 184, 52, 0.45)",
                        color: "#ffb834",
                        borderRadius: "8px",
                        padding: "6px 12px",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      + Save Address
                    </button>
                  )}
                </div>
              </div>

              <div className="profile-form-footer">
                <button
                  type="submit"
                  className="profile-submit-btn"
                  disabled={isSaving}
                >
                  {isSaving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
};

export default ProfilePage;

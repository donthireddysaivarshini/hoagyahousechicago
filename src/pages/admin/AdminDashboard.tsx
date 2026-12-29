import React from "react";
import { BACKEND_ORIGIN } from "../../services/api";

export interface AdminDashboardProps {
  onBackToClient?: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onBackToClient }) => {
  const djangoAdminUrl = `${BACKEND_ORIGIN}/admin/`;

  return (
    <div className="admin-portal-container" style={{ minHeight: "100vh", padding: "40px 24px", color: "#fff", background: "#0c0a09" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: "20px" }}>
        <div>
          <h1 style={{ fontSize: "1.75rem", fontWeight: 800, color: "#ffb834", margin: 0 }}>HOAGY HOUSE · ADMIN CONSOLE</h1>
          <p style={{ margin: "4px 0 0", color: "#a8a29e", fontSize: "0.9rem" }}>Store Management, Kitchen Displays &amp; Menu Orchestration</p>
        </div>
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <a
            href={djangoAdminUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              padding: "9px 18px",
              background: "linear-gradient(90deg, #f39200 0%, #e94e1b 100%)",
              color: "#0b0704",
              fontWeight: 800,
              borderRadius: "999px",
              textDecoration: "none",
              fontSize: "0.86rem",
            }}
          >
            Open Django Admin Console →
          </a>
          {onBackToClient && (
            <button
              onClick={onBackToClient}
              style={{
                padding: "8px 16px",
                background: "rgba(255,255,255,0.1)",
                border: "1px solid rgba(255,255,255,0.2)",
                color: "#fff",
                borderRadius: "6px",
                cursor: "pointer",
              }}
            >
              ← Back to Storefront
            </button>
          )}
        </div>
      </header>

      <main style={{ marginTop: "32px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: "20px" }}>
        <a href={`${djangoAdminUrl}orders/applicationorder/`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", background: "#1c1917", padding: "24px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.08)" }}>
          <h3 style={{ margin: "0 0 8px", color: "#f5f5f4" }}>Live Orders →</h3>
          <p style={{ margin: 0, color: "#a8a29e", fontSize: "0.85rem" }}>Kitchen display, status dropdowns &amp; pickup/delivery queues</p>
        </a>
        <a href={`${djangoAdminUrl}catalog/product/`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", background: "#1c1917", padding: "24px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.08)" }}>
          <h3 style={{ margin: "0 0 8px", color: "#f5f5f4" }}>Menu Inventory →</h3>
          <p style={{ margin: 0, color: "#a8a29e", fontSize: "0.85rem" }}>Products, sizes, modifiers &amp; image galleries</p>
        </a>
        <a href={`${djangoAdminUrl}content/sitesettings/`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none", background: "#1c1917", padding: "24px", borderRadius: "12px", border: "1px solid rgba(255,255,255,0.08)" }}>
          <h3 style={{ margin: "0 0 8px", color: "#f5f5f4" }}>Tax, Delivery &amp; Site Settings →</h3>
          <p style={{ margin: 0, color: "#a8a29e", fontSize: "0.85rem" }}>Dynamic meal tax, delivery radius, store hours &amp; banners</p>
        </a>
      </main>
    </div>
  );
};

export default AdminDashboard;

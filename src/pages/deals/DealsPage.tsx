import React, { useEffect, useMemo, useState } from "react";
import {
  DealCategoryData,
  DealItemData,
  getDealsPromotions,
  resolveMediaUrl,
} from "../../services/api";
import { useCart } from "../../context/CartContext";
import "../../styles/customer-pages.css";
import "../../styles/deals-page.css";

interface DealsPageProps {
  onNavigateMenu: (
    categorySlug?: string,
    productTarget?: { productId?: number; productSlug?: string }
  ) => void;
  onNavigateHome: () => void;
}

export const DealsPage: React.FC<DealsPageProps> = ({
  onNavigateMenu,
  onNavigateHome,
}) => {
  const { activePromoCode, setActivePromoCode, showToast } = useCart();
  const [categories, setCategories] = useState<DealCategoryData[]>([]);
  const [allDeals, setAllDeals] = useState<DealItemData[]>([]);
  const [selectedSubCat, setSelectedSubCat] = useState<string>("all");
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    getDealsPromotions()
      .then((payload) => {
        if (!active) return;
        setCategories(Array.isArray(payload?.categories) ? payload.categories : []);
        setAllDeals(Array.isArray(payload?.deals) ? payload.deals : []);
      })
      .catch(() => {
        if (!active) return;
        setCategories([]);
        setAllDeals([]);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleDeals = useMemo(() => {
    if (selectedSubCat === "all") return allDeals;
    return allDeals.filter((d) => d.dealCategorySlug === selectedSubCat);
  }, [allDeals, selectedSubCat]);

  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.slug === selectedSubCat) || null,
    [categories, selectedSubCat]
  );

  const handleDealAction = (deal: DealItemData) => {
    if (deal.promoCode) {
      setActivePromoCode(deal.promoCode);
      showToast(`Promo code ${deal.promoCode} selected — it will auto-apply at checkout!`);
    }
    const target =
      deal.linkedProductId || deal.linkedProductSlug
        ? {
            productId: deal.linkedProductId || undefined,
            productSlug: deal.linkedProductSlug || undefined,
          }
        : undefined;
    onNavigateMenu(deal.targetCategorySlug || "all", target);
  };

  return (
    <div className="customer-page-container" id="dealsPage">
      <div className="customer-page-inner">
        <div className="deals-header-row">
          <div className="customer-page-header" style={{ marginBottom: 0 }}>
            <div className="customer-page-badge">Promotions &amp; Deals</div>
            <h1 className="customer-page-title">Special Offers &amp; Combo Deals</h1>
            <p className="customer-page-subtitle">
              Save on South Side’s signature hoagies, crispy wings, and smash burger combos.
            </p>
          </div>

          <button
            type="button"
            className="orders-action-btn orders-action-btn--secondary"
            onClick={() => onNavigateMenu("all")}
          >
            Browse Full Menu →
          </button>
        </div>

        {/* Dynamic Sub-Category Tabs from Django Admin */}
        <div className="deals-subtabs-wrap" role="tablist" aria-label="Deal sub-categories">
          <button
            type="button"
            role="tab"
            aria-selected={selectedSubCat === "all"}
            className={`deals-subtab-btn ${selectedSubCat === "all" ? "is-active" : ""}`}
            onClick={() => setSelectedSubCat("all")}
          >
            <span>All Deals</span>
            <span className="deals-subtab-count">{allDeals.length}</span>
          </button>

          {categories.map((cat) => (
            <button
              key={cat.slug}
              type="button"
              role="tab"
              aria-selected={selectedSubCat === cat.slug}
              className={`deals-subtab-btn ${selectedSubCat === cat.slug ? "is-active" : ""}`}
              onClick={() => setSelectedSubCat(cat.slug)}
            >
              <span>{cat.name}</span>
              <span className="deals-subtab-count">{cat.dealsCount}</span>
            </button>
          ))}
        </div>

        {/* Optional Selected Sub-Category Description Banner */}
        {activeCategoryObj && (activeCategoryObj.description || activeCategoryObj.badgeText) && (
          <div className="deals-subcat-banner">
            <span>{activeCategoryObj.description || activeCategoryObj.name}</span>
            {activeCategoryObj.badgeText && (
              <span className="deals-subcat-badge">{activeCategoryObj.badgeText}</span>
            )}
          </div>
        )}

        {/* Active Promo Pill Indicator if customer already selected a code */}
        {activePromoCode && (
          <div className="deals-subcat-banner" style={{ background: "#f0fdf4", borderColor: "rgba(22, 163, 74, 0.35)", color: "#166534" }}>
            <span>
              <strong>Active Deal Promo Ready:</strong> Code <strong>{activePromoCode}</strong> will automatically apply when you go to Checkout.
            </span>
            <button
              type="button"
              onClick={() => setActivePromoCode("")}
              style={{
                background: "none",
                border: "none",
                color: "#166534",
                fontWeight: 700,
                textDecoration: "underline",
                cursor: "pointer",
              }}
            >
              Clear
            </button>
          </div>
        )}

        {/* Deals Grid / Loading / Empty State */}
        {isLoading ? (
          <div className="orders-empty-state">
            <h2 className="orders-empty-title">Loading live promotions...</h2>
            <p className="orders-empty-desc">Fetching the latest Hoagy House Chicago deals.</p>
          </div>
        ) : visibleDeals.length === 0 ? (
          <div className="orders-empty-state">
            <h2 className="orders-empty-title">No active deals in this section right now</h2>
            <p className="orders-empty-desc">
              Explore our full made-to-order menu or check back soon for new Chicago combo offers.
            </p>
            <button
              type="button"
              className="orders-action-btn orders-action-btn--primary"
              onClick={() => onNavigateMenu("all")}
            >
              Explore Our Menu
            </button>
          </div>
        ) : (
          <div className="deals-grid">
            {visibleDeals.map((deal) => {
              const imgSrc =
                resolveMediaUrl(deal.imageUrl) || "/images/hoagy_house_storefront.webp";
              return (
                <article
                  key={deal.id}
                  className={`deal-card ${deal.isFeatured ? "deal-card--featured" : ""}`}
                >
                  <div className="deal-card__media">
                    <img
                      src={imgSrc}
                      alt={deal.title}
                      className="deal-card__img"
                      loading="lazy"
                      onError={(e) => {
                        e.currentTarget.src = "/images/hoagy_house_storefront.webp";
                      }}
                    />
                    <div className="deal-card__badges">
                      {deal.discountBadge && (
                        <span className="deal-card__ribbon">{deal.discountBadge}</span>
                      )}
                      {deal.isFeatured && (
                        <span className="deal-card__featured-tag">Featured</span>
                      )}
                    </div>
                  </div>

                  <div className="deal-card__body">
                    <span className="deal-card__cat-tag">{deal.dealCategoryName}</span>
                    <h2 className="deal-card__title">{deal.title}</h2>
                    {deal.subtitle && <p className="deal-card__subtitle">{deal.subtitle}</p>}
                    {deal.description && <p className="deal-card__desc">{deal.description}</p>}

                    {(deal.dealPrice || deal.promoCode) && (
                      <div className="deal-card__meta-row">
                        {deal.dealPrice ? (
                          <div className="deal-card__price-group">
                            <span className="deal-card__price-now">{deal.dealPrice}</span>
                            {deal.originalPrice && (
                              <span className="deal-card__price-was">{deal.originalPrice}</span>
                            )}
                          </div>
                        ) : (
                          <span />
                        )}

                        {deal.promoCode && (
                          <span className="deal-card__promo-pill">
                            CODE: {deal.promoCode}
                          </span>
                        )}
                      </div>
                    )}

                    {deal.termsText && <p className="deal-card__terms">{deal.termsText}</p>}

                    {(deal.linkedProductName || deal.targetCategoryName) && (
                      <p
                        className="deal-card__terms"
                        style={{ color: "#9a4b00", fontWeight: 700, marginTop: "-2px" }}
                      >
                        {deal.linkedProductName
                          ? `Featured Dish: ${deal.linkedProductName}`
                          : `Applies to: ${deal.targetCategoryName}`}
                      </p>
                    )}

                    <button
                      type="button"
                      className="deal-card__cta"
                      onClick={() => handleDealAction(deal)}
                    >
                      {deal.promoCode
                        ? `Apply ${deal.promoCode} & Order ${
                            deal.linkedProductName || deal.targetCategoryName || "Now"
                          } →`
                        : deal.linkedProductName
                        ? `Order ${deal.linkedProductName} →`
                        : deal.targetCategoryName
                        ? `Browse ${deal.targetCategoryName} →`
                        : "Order Deal Now →"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="customer-page-back-bar">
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

export default DealsPage;

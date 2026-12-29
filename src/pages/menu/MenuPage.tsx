import React, { useEffect, useMemo, useRef, useState } from "react";
import staticCategories from "../../data/categories.json";
import staticItems from "../../data/items.json";
import { getCategories, getProductDetail, getProducts, resolveMediaUrl } from "../../services/api";
import { useCart } from "../../context/CartContext";
import { useLoyalty } from "../../context/LoyaltyContext";
import ProductDetailModal, { MenuItemData } from "../../components/menu/ProductDetailModal";
import "../../styles/main-menu.css";

interface MainMenuPageProps {
  onBackToHome: () => void;
  onNavigateDeals?: () => void;
  initialCategory?: string;
  initialSubCategory?: string;
  initialProductTarget?: { productId?: number; productSlug?: string; nonce: number } | null;
}

export interface ExtendedMenuItem extends MenuItemData {
  productId?: number;
  slug?: string;
}

export const MainMenuPage: React.FC<MainMenuPageProps> = ({
  onBackToHome: _onBackToHome,
  onNavigateDeals,
  initialCategory = "all",
  initialSubCategory = "",
  initialProductTarget = null,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>(initialCategory);
  const [activeSubCategory, setActiveSubCategory] = useState<string>(initialSubCategory);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(12);
  const [categories, setCategories] = useState(staticCategories);
  const [allItems, setAllItems] = useState<ExtendedMenuItem[]>(staticItems);
  const contentTopRef = useRef<HTMLDivElement>(null);
  const { addToCart, items: cartItems, updateQuantity } = useCart();
  const { settings: loyaltySettings, calculatePointsForDollars } = useLoyalty();

  // Synchronize live categories & 86-list in-stock products from Django backend
  useEffect(() => {
    let mounted = true;
    Promise.all([getCategories(), getProducts()])
      .then(([apiCats, apiProds]) => {
        if (!mounted) return;
        if (Array.isArray(apiCats) && apiCats.length > 0) {
          const totalCount = apiProds.length || apiCats.reduce((acc, c) => acc + (c.itemCount || 0), 0);
          const mappedCats = [
            { id: "all", name: "All Products", icon: "", count: totalCount },
            ...apiCats.map((c) => ({
              id: c.slug || c.id,
              name: c.name,
              icon: c.icon || "",
              count: c.itemCount || 0,
            })),
          ];
          setCategories(mappedCats);
        }
        if (Array.isArray(apiProds) && apiProds.length > 0) {
          const mappedItems: ExtendedMenuItem[] = apiProds.map((p) => ({
            id: p.slug || String(p.id),
            productId: p.id,
            slug: p.slug,
            name: p.name,
            category: p.categorySlug || p.category,
            subCategory: p.subCategory,
            shortDescription: p.shortDescription,
            details: p.details,
            description: p.description,
            highlights: p.highlights,
            ingredients: p.ingredients,
            dietaryNotes: p.dietaryNotes,
            prepTimeMinutes: p.prepTimeMinutes,
            isHalalCertified: p.isHalalCertified,
            price: p.price,
            numericPrice: p.numericPrice,
            img: p.img,
            images: p.images || [],
            variants: p.variants || [],
            modifierGroups: p.modifierGroups || [],
          }));
          setAllItems(mappedItems);
        }
      })
      .catch(() => {
        // Fallback silently to bundled static JSON when offline
      });
    return () => {
      mounted = false;
    };
  }, []);

  // State for Product Detail Modal
  const [modalItem, setModalItem] = useState<ExtendedMenuItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleOpenDetail = (it: ExtendedMenuItem) => {
    setModalItem(it);
    setIsModalOpen(true);

    // Fetch latest detail payload (gallery images, variants, modifiers) seamlessly
    const lookup = it.slug || it.productId;
    if (lookup) {
      getProductDetail(lookup)
        .then((fresh) => {
          setModalItem((prev) => {
            if (!prev || prev.id !== it.id) return prev;
            return {
              ...prev,
              productId: fresh.id,
              slug: fresh.slug,
              shortDescription: fresh.shortDescription,
              details: fresh.details,
              description: fresh.description,
              highlights: fresh.highlights,
              ingredients: fresh.ingredients,
              dietaryNotes: fresh.dietaryNotes,
              prepTimeMinutes: fresh.prepTimeMinutes,
              isHalalCertified: fresh.isHalalCertified,
              price: fresh.price,
              numericPrice: fresh.numericPrice,
              img: fresh.img,
              images: fresh.images || [],
              variants: fresh.variants || [],
              modifierGroups: fresh.modifierGroups || [],
            };
          });
        })
        .catch(() => {});
    }
  };

  const handleModalAddToCart = (
    it: ExtendedMenuItem,
    qty: number,
    options: string[],
    meta?: { variantId?: number; variantName?: string; modifierIds?: number[]; unitPrice?: number }
  ) => {
    const finalUnit = meta?.unitPrice ?? it.numericPrice;
    const displayName = meta?.variantName ? `${it.name} (${meta.variantName})` : it.name;
    for (let i = 0; i < qty; i++) {
      addToCart({
        id: it.id,
        productId: it.productId,
        slug: it.slug,
        variantId: meta?.variantId,
        variantName: meta?.variantName,
        name: displayName,
        price: `$${finalUnit.toFixed(2)}`,
        numericPrice: finalUnit,
        details: it.shortDescription || it.details,
        img: it.img,
        category: it.category,
        selectedOptions: options,
        modifierIds: meta?.modifierIds || [],
      });
    }
  };

  // Scroll smoothly to top of menu catalog
  const scrollMenuToTop = (smooth = true) => {
    if (contentTopRef.current) {
      contentTopRef.current.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    } else {
      window.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
    }
  };

  useEffect(() => {
    if (initialCategory) {
      setActiveCategory(initialCategory);
    }
    setActiveSubCategory(initialSubCategory || "");
  }, [initialCategory, initialSubCategory]);

  const openedNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!initialProductTarget || openedNonceRef.current === initialProductTarget.nonce) return;
    const match = allItems.find(
      (it) =>
        (initialProductTarget.productId && it.productId === initialProductTarget.productId) ||
        (initialProductTarget.productSlug &&
          (it.slug === initialProductTarget.productSlug || it.id === initialProductTarget.productSlug))
    );
    if (match) {
      openedNonceRef.current = initialProductTarget.nonce;
      handleOpenDetail(match);
    }
  }, [initialProductTarget, allItems]);

  // Reset to page 1 whenever category or search query changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeCategory, activeSubCategory, searchQuery]);

  // Filter items by category, optional sub_category filter, and search query
  const filteredItems = useMemo(() => {
    let list =
      activeCategory === "all"
        ? allItems
        : allItems.filter((it) => it.category === activeCategory);
    if (activeSubCategory) {
      const allowed = activeSubCategory
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (allowed.length > 0) {
        list = list.filter(
          (it) => it.subCategory && allowed.includes(it.subCategory.toLowerCase())
        );
      }
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (it) =>
          it.name.toLowerCase().includes(q) ||
          (it.subCategory && it.subCategory.toLowerCase().includes(q)) ||
          (it.details && it.details.toLowerCase().includes(q))
      );
    }
    return list;
  }, [activeCategory, activeSubCategory, searchQuery, allItems]);

  // Dynamic pagination calculations
  const totalItems = filteredItems.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);

  const paginatedItems = useMemo(() => {
    return filteredItems.slice(startIndex, endIndex);
  }, [filteredItems, startIndex, endIndex]);

  const handlePageChange = (newPage: number) => {
    if (newPage < 1 || newPage > totalPages || newPage === safeCurrentPage) return;
    setCurrentPage(newPage);
    scrollMenuToTop(true);
  };

  // Generate intelligent pagination range with ellipsis
  const paginationRange = useMemo(() => {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    const pages: (number | "ellipsis")[] = [];

    if (safeCurrentPage <= 4) {
      for (let i = 1; i <= 5; i++) pages.push(i);
      pages.push("ellipsis");
      pages.push(totalPages);
    } else if (safeCurrentPage >= totalPages - 3) {
      pages.push(1);
      pages.push("ellipsis");
      for (let i = totalPages - 4; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      pages.push("ellipsis");
      pages.push(safeCurrentPage - 1);
      pages.push(safeCurrentPage);
      pages.push(safeCurrentPage + 1);
      pages.push("ellipsis");
      pages.push(totalPages);
    }

    return pages;
  }, [safeCurrentPage, totalPages]);

  // Find active category label
  const currentCatObj = categories.find((c) => c.id === activeCategory);
  const activeTitle = currentCatObj ? currentCatObj.name : "All Products";

  // Quick lookup for cart quantities (accumulating across customized variants)
  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of cartItems) {
      map.set(it.id, (map.get(it.id) || 0) + it.quantity);
    }
    return map;
  }, [cartItems]);

  const handleAdd = (it: ExtendedMenuItem) => {
    // If product has multiple size variants or required options without defaults, open customization modal
    if ((it.variants && it.variants.length > 1) || (it.modifierGroups && it.modifierGroups.some((g) => g.isRequired))) {
      handleOpenDetail(it);
      return;
    }
    addToCart({
      id: it.id,
      productId: it.productId,
      slug: it.slug,
      name: it.name,
      price: it.price,
      numericPrice: it.numericPrice,
      details: it.shortDescription || it.details,
      img: it.img,
      category: it.category,
    });
  };

  return (
    <div className="main-menu-page" id="mainMenuPage">
      {/* Main Two-Column Layout */}
      <div className="menu-layout-container">
        {/* Left Column: Categories Sidebar */}
        <aside className="menu-sidebar">
          <div className="menu-sidebar__sticky">
            {onNavigateDeals && (
              <button
                type="button"
                onClick={onNavigateDeals}
                style={{
                  width: "100%",
                  marginBottom: "14px",
                  padding: "11px 14px",
                  borderRadius: "12px",
                  background: "linear-gradient(90deg, #fff5e5 0%, #ffe6bf 100%)",
                  border: "1px solid rgba(243, 146, 0, 0.45)",
                  color: "#8f3e00",
                  fontWeight: 800,
                  fontSize: "0.82rem",
                  letterSpacing: "0.03em",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  cursor: "pointer",
                  boxShadow: "0 3px 10px rgba(243, 146, 0, 0.12)",
                }}
              >
                <span>PROMOTIONS / DEALS</span>
                <span aria-hidden="true">→</span>
              </button>
            )}
            <h3 className="menu-sidebar__heading">Categories</h3>
            <ul className="menu-category-list">
              {categories.map((cat) => {
                const isActive = activeCategory === cat.id;
                return (
                  <li key={cat.id}>
                    <button
                      type="button"
                      className={`menu-category-btn ${isActive ? "is-active" : ""}`}
                      onClick={() => {
                        setActiveCategory(cat.id);
                        setActiveSubCategory("");
                        scrollMenuToTop(true);
                      }}
                    >
                      {/* Active green/gold indicator bar on the left edge */}
                      <span className="menu-category-btn__indicator" />

                      {/* Category Icon / Thumbnail */}
                      <div className="menu-category-btn__icon-wrap">
                        {cat.id === "all" ? (
                          <span className="menu-category-btn__all-badge">ALL</span>
                        ) : (
                          <img
                            src={resolveMediaUrl(cat.icon)}
                            alt={cat.name}
                            className="menu-category-btn__thumb"
                            loading="lazy"
                          />
                        )}
                      </div>

                      {/* Label & Count */}
                      <div className="menu-category-btn__text">
                        <span className="menu-category-btn__name">{cat.name}</span>
                        <span className="menu-category-btn__count">
                          {cat.count} items
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* Right Column: Products Display */}
        <main className="menu-content" ref={contentTopRef}>
          {/* Section Header + Menu Search */}
          <div className="menu-content__header" style={{ flexWrap: "wrap" }}>
            <div>
              <h1 className="menu-content__title">{activeTitle}</h1>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                flexWrap: "wrap",
                marginLeft: "auto",
              }}
            >
              {/* Search Bar */}
              <div
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  minWidth: "230px",
                  flex: "1 1 240px",
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#78716c"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  style={{ position: "absolute", left: "12px", pointerEvents: "none" }}
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="search"
                  id="menuSearchInput"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search menu items..."
                  aria-label="Search menu items"
                  style={{
                    width: "100%",
                    padding: "9px 32px 9px 36px",
                    borderRadius: "999px",
                    border: "1px solid rgba(28, 21, 16, 0.16)",
                    background: "#ffffff",
                    color: "#18120e",
                    fontSize: "0.86rem",
                    outline: "none",
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    style={{
                      position: "absolute",
                      right: "10px",
                      background: "transparent",
                      border: "none",
                      color: "#78716c",
                      fontSize: "1rem",
                      cursor: "pointer",
                      lineHeight: 1,
                      padding: "2px 4px",
                    }}
                  >
                    ×
                  </button>
                )}
              </div>

              <span className="menu-content__counter">
                {totalItems > 0 && totalPages > 1
                  ? `Showing ${startIndex + 1}–${endIndex} of ${totalItems} items`
                  : `${totalItems} ${totalItems === 1 ? "item" : "items"}`}
              </span>
            </div>
          </div>

          {/* Product Grid / Row-wise Items */}
          {filteredItems.length === 0 ? (
            <div className="menu-empty-state">
              <p className="menu-empty-state__title">No items found</p>
              <p className="menu-empty-state__sub">
                {searchQuery
                  ? `No menu items matched "${searchQuery}".`
                  : "No items available in this category."}
              </p>
              <button
                type="button"
                className="menu-empty-state__reset"
                onClick={() => {
                  setSearchQuery("");
                  setActiveCategory("all");
                  setActiveSubCategory("");
                }}
              >
                {searchQuery ? "Clear Search & View All" : "View All Items"}
              </button>
            </div>
          ) : (
            <div className="menu-products-grid">
              {paginatedItems.map((it) => {
                const inCartQty = cartQtyMap.get(it.id) || 0;
                return (
                  <article key={it.id} className="menu-card">
                    {/* Image Area with Circular '+' Button in Top-Right */}
                    <div
                      className="menu-card__media"
                      onClick={() => handleOpenDetail(it)}
                      style={{ cursor: "pointer" }}
                      role="button"
                      tabIndex={0}
                      aria-label={`View details for ${it.name}`}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleOpenDetail(it);
                      }}
                    >
                      <img
                        src={resolveMediaUrl(it.img)}
                        alt={it.name}
                        className="menu-card__img"
                        loading="lazy"
                      />
                      {/* Circular '+' Button (Reference Images 2 & 3) */}
                      <button
                        type="button"
                        className={`menu-card__add-circle ${inCartQty > 0 ? "is-in-cart" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAdd(it);
                        }}
                        aria-label={`Add ${it.name} to cart`}
                        title={`Add ${it.name} to cart`}
                      >
                        {inCartQty > 0 ? (
                          <span className="menu-card__add-qty">{inCartQty}</span>
                        ) : (
                          <svg
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <line x1="12" y1="5" x2="12" y2="19" />
                            <line x1="5" y1="12" x2="19" y2="12" />
                          </svg>
                        )}
                      </button>

                      {/* Category micro-tag */}
                      <span className="menu-card__subcat">{it.subCategory}</span>
                    </div>

                    {/* Card Content */}
                    <div
                      className="menu-card__info"
                      onClick={() => handleOpenDetail(it)}
                      style={{ cursor: "pointer" }}
                    >
                      <h3 className="menu-card__name">{it.name}</h3>
                      {(it.shortDescription || it.details) &&
                        (it.shortDescription || it.details) !== it.subCategory && (
                          <p className="menu-card__details">{it.shortDescription || it.details}</p>
                        )}
                      {loyaltySettings?.isEnabled && calculatePointsForDollars(it.numericPrice) > 0 && (
                        <div className="menu-card__loyalty-pill">
                          ★ Earn {calculatePointsForDollars(it.numericPrice).toLocaleString()} points with this order
                        </div>
                      )}

                      {/* Compact Footer Row: Price on Left, Text Button / Stepper on Right */}
                      <div className="menu-card__footer" onClick={(e) => e.stopPropagation()}>
                        <span className="menu-card__price">{it.price}</span>

                        {inCartQty > 0 ? (
                          <div className="menu-card__stepper">
                            <button
                              type="button"
                              className="menu-card__stepper-btn"
                              onClick={() => updateQuantity(it.id, inCartQty - 1)}
                              aria-label="Decrease quantity"
                            >
                              -
                            </button>
                            <span className="menu-card__stepper-val">
                              {inCartQty}
                            </span>
                            <button
                              type="button"
                              className="menu-card__stepper-btn"
                              onClick={() => updateQuantity(it.id, inCartQty + 1)}
                              aria-label="Increase quantity"
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="menu-card__text-btn"
                            onClick={() => handleAdd(it)}
                            aria-label={`Add ${it.name} to cart`}
                          >
                            <span className="menu-card__text-btn-label">Add to Cart</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Dynamic Pagination Controls */}
          {totalPages > 1 && (
            <nav className="menu-pagination" aria-label="Products pagination">
              <div className="menu-pagination__summary">
                Showing <strong>{startIndex + 1}–{endIndex}</strong> of <strong>{totalItems}</strong> items
              </div>

              <div className="menu-pagination__controls">
                {/* Previous button */}
                <button
                  type="button"
                  className="menu-pagination__btn menu-pagination__btn--nav"
                  disabled={safeCurrentPage === 1}
                  onClick={() => handlePageChange(safeCurrentPage - 1)}
                  aria-label="Previous page"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="15 18 9 12 15 6" />
                  </svg>
                  <span>Prev</span>
                </button>

                {/* Numbered buttons with ellipsis */}
                <div className="menu-pagination__pages">
                  {paginationRange.map((p, idx) => {
                    if (p === "ellipsis") {
                      return (
                        <span key={`ellipsis-${idx}`} className="menu-pagination__ellipsis" aria-hidden="true">
                          &hellip;
                        </span>
                      );
                    }
                    const isActive = p === safeCurrentPage;
                    return (
                      <button
                        key={p}
                        type="button"
                        className={`menu-pagination__btn menu-pagination__btn--num ${isActive ? "is-active" : ""}`}
                        onClick={() => handlePageChange(p)}
                        aria-current={isActive ? "page" : undefined}
                        aria-label={`Page ${p}`}
                      >
                        {p}
                      </button>
                    );
                  })}
                </div>

                {/* Next button */}
                <button
                  type="button"
                  className="menu-pagination__btn menu-pagination__btn--nav"
                  disabled={safeCurrentPage === totalPages}
                  onClick={() => handlePageChange(safeCurrentPage + 1)}
                  aria-label="Next page"
                >
                  <span>Next</span>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </button>
              </div>

              {/* Items per page selector */}
              <div className="menu-pagination__per-page">
                <span className="menu-pagination__per-page-label">Per page:</span>
                <div className="menu-pagination__per-page-pills">
                  {[12, 24, 48].map((size) => (
                    <button
                      key={size}
                      type="button"
                      className={`menu-pagination__size-pill ${itemsPerPage === size ? "is-active" : ""}`}
                      onClick={() => {
                        setItemsPerPage(size);
                        setCurrentPage(1);
                        scrollMenuToTop(true);
                      }}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            </nav>
          )}
        </main>
      </div>

      {/* Product Customization & Detail Modal */}
      <ProductDetailModal
        item={modalItem}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAddToCart={handleModalAddToCart}
      />
    </div>
  );
};

export const MenuPage = MainMenuPage;
export default MainMenuPage;

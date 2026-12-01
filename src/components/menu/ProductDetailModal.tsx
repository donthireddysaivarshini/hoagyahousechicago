import React, { useEffect, useMemo, useState } from "react";
import {
  APIModifierGroup,
  APIModifierOption,
  APIProductVariant,
  resolveMediaUrl,
} from "../../services/api";
import "../../styles/customer-pages.css";

export interface MenuItemData {
  id: string;
  productId?: number;
  slug?: string;
  name: string;
  category: string;
  subCategory?: string;
  shortDescription?: string;
  details?: string;
  description?: string;
  highlights?: string[];
  dietaryNotes?: string;
  price: string;
  numericPrice: number;
  img: string;
  images?: Array<{ id: number; url: string; altText?: string; isPrimary?: boolean }>;
  variants?: APIProductVariant[];
  modifierGroups?: APIModifierGroup[];
}

interface ProductDetailModalProps {
  item: MenuItemData | null;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart: (
    item: MenuItemData,
    quantity: number,
    selectedOptions: string[],
    meta?: {
      variantId?: number;
      variantName?: string;
      modifierIds?: number[];
      unitPrice?: number;
    }
  ) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  item,
  isOpen,
  onClose,
  onAddToCart,
}) => {
  const [quantity, setQuantity] = useState(1);
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(null);
  const [selectedModsByGroup, setSelectedModsByGroup] = useState<Record<number, number[]>>({});
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

  // Offline fallback state ONLY when API modifierGroups are not loaded
  const [selectedBread, setSelectedBread] = useState("French Hoagy Roll");
  const [selectedPeppers, setSelectedPeppers] = useState<string[]>(["Sweet Peppers"]);
  const [selectedExtras, setSelectedExtras] = useState<string[]>([]);
  const [activeImageUrl, setActiveImageUrl] = useState<string>("");

  const hasApiModifiers = Boolean(item && Array.isArray(item.modifierGroups));
  const hasVariants = Boolean(item && item.variants && item.variants.length > 0);

  // Bulletproof lock of background scroll & Escape key listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) {
        onClose();
      }
    };

    if (isOpen && item) {
      setQuantity(1);
      setValidationMsg(null);
      setActiveImageUrl(item.img || "");

      // Pre-select default available variant
      if (item.variants && item.variants.length > 0) {
        const defVar =
          item.variants.find((v) => v.isDefault && v.isAvailable) ||
          item.variants.find((v) => v.isAvailable) ||
          item.variants[0];
        setSelectedVariantId(defVar ? defVar.id : null);
      } else {
        setSelectedVariantId(null);
      }

      // Pre-select default available modifier options per group
      if (Array.isArray(item.modifierGroups)) {
        const initMap: Record<number, number[]> = {};
        for (const grp of item.modifierGroups) {
          const availOpts = grp.options.filter((o) => o.isAvailable);
          const defaults = availOpts.filter((o) => o.isDefault).map((o) => o.id);
          if (grp.selectionType === "SINGLE") {
            initMap[grp.id] =
              defaults.length > 0
                ? [defaults[0]]
                : grp.isRequired && availOpts.length > 0
                ? [availOpts[0].id]
                : [];
          } else {
            initMap[grp.id] = defaults;
          }
        }
        setSelectedModsByGroup(initMap);
      } else {
        setSelectedModsByGroup({});
      }

      setSelectedBread("French Hoagy Roll");
      setSelectedPeppers(["Sweet Peppers"]);
      setSelectedExtras([]);
      document.body.style.overflow = "hidden";
      window.addEventListener("keydown", handleKeyDown);
    } else {
      document.body.style.overflow = "";
    }

    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, item, onClose]);

  const activeVariant = useMemo(() => {
    if (!item || !item.variants || item.variants.length === 0) return null;
    return item.variants.find((v) => v.id === selectedVariantId) || item.variants[0];
  }, [item, selectedVariantId]);

  if (!isOpen || !item) return null;

  const toggleGroupOption = (grp: APIModifierGroup, opt: APIModifierOption) => {
    if (!opt.isAvailable) return;
    setValidationMsg(null);
    setSelectedModsByGroup((prev) => {
      const current = prev[grp.id] || [];
      if (grp.selectionType === "SINGLE") {
        return { ...prev, [grp.id]: [opt.id] };
      }
      if (current.includes(opt.id)) {
        return { ...prev, [grp.id]: current.filter((id) => id !== opt.id) };
      }
      if (grp.maxAllowed > 0 && current.length >= grp.maxAllowed) {
        setValidationMsg(`You may select up to ${grp.maxAllowed} options for ${grp.name}.`);
        return prev;
      }
      return { ...prev, [grp.id]: [...current, opt.id] };
    });
  };

  // Offline fallback toggles
  const togglePepper = (option: string) => {
    setSelectedPeppers((prev) =>
      prev.includes(option) ? prev.filter((p) => p !== option) : [...prev, option]
    );
  };

  const toggleExtra = (extra: string) => {
    setSelectedExtras((prev) =>
      prev.includes(extra) ? prev.filter((e) => e !== extra) : [...prev, extra]
    );
  };

  // Price calculations (dynamic variant + modifier sum OR offline fallback)
  let basePrice = activeVariant ? activeVariant.numericPrice : item.numericPrice || 0;
  let extraCost = 0;

  if (hasApiModifiers && item.modifierGroups) {
    for (const grp of item.modifierGroups) {
      const selectedIds = selectedModsByGroup[grp.id] || [];
      for (const opt of grp.options) {
        if (selectedIds.includes(opt.id)) {
          extraCost += opt.priceAdjustment || 0;
        }
      }
    }
  } else {
    if (selectedBread === "Toasted Garlic Brioche") extraCost += 0.75;
    if (selectedExtras.includes("Provolone Cheese (+$1.00)")) extraCost += 1.0;
    if (selectedExtras.includes("Melted Cheddar (+$1.00)")) extraCost += 1.0;
    if (selectedExtras.includes("Extra Angus Patty (+$3.50)")) extraCost += 3.5;
    if (selectedExtras.includes("Extra Philly Meat (+$3.50)")) extraCost += 3.5;
  }

  const unitTotal = basePrice + extraCost;
  const lineTotal = unitTotal * quantity;

  const handleAdd = () => {
    if (hasApiModifiers && item.modifierGroups) {
      const optionLabels: string[] = [];
      const allModIds: number[] = [];

      for (const grp of item.modifierGroups) {
        const chosenIds = selectedModsByGroup[grp.id] || [];
        const effMin = grp.isRequired ? Math.max(1, grp.minRequired || 1) : grp.minRequired || 0;
        if (effMin > 0 && chosenIds.length < effMin) {
          setValidationMsg(`Please choose at least ${effMin} option for ${grp.name}.`);
          return;
        }
        if (grp.maxAllowed > 0 && chosenIds.length > grp.maxAllowed) {
          setValidationMsg(`Maximum ${grp.maxAllowed} option(s) allowed for ${grp.name}.`);
          return;
        }
        const chosenOpts = grp.options.filter((o) => chosenIds.includes(o.id));
        if (chosenOpts.length > 0) {
          optionLabels.push(
            `${grp.name}: ${chosenOpts
              .map((o) => (o.priceAdjustment > 0 ? `${o.name} (+$${o.priceAdjustment.toFixed(2)})` : o.name))
              .join(", ")}`
          );
          allModIds.push(...chosenOpts.map((o) => o.id));
        }
      }

      onAddToCart(item, quantity, optionLabels, {
        variantId: activeVariant?.id,
        variantName: activeVariant?.name,
        modifierIds: allModIds,
        unitPrice: unitTotal,
      });
      onClose();
      return;
    }

    // Offline static fallback
    const options: string[] = [];
    if (item.category === "sandwiches" || item.category === "burgers") {
      options.push(`Bread: ${selectedBread}`);
      if (selectedPeppers.length > 0) options.push(`Peppers: ${selectedPeppers.join(", ")}`);
      if (selectedExtras.length > 0) options.push(`Extras: ${selectedExtras.join(", ")}`);
    }

    onAddToCart(item, quantity, options, { unitPrice: unitTotal });
    onClose();
  };

  return (
    <div
      className={`product-modal-backdrop ${isOpen ? "is-open" : ""}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
    >
      <div className="product-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="product-modal-sheet-handle" aria-hidden="true" />

        {/* Header Media */}
        <div className="product-modal-header">
          <img
            src={resolveMediaUrl(activeImageUrl || item.img)}
            alt={item.name}
            className="product-modal-img"
          />
          <div className="product-modal-gradient" />
          {item.images && item.images.length > 1 && (
            <div
              style={{
                position: "absolute",
                bottom: "10px",
                left: "16px",
                zIndex: 3,
                display: "flex",
                gap: "6px",
              }}
            >
              {item.images.map((im) => {
                const isSelected = (activeImageUrl || item.img) === im.url;
                return (
                  <button
                    key={im.id}
                    type="button"
                    onClick={() => setActiveImageUrl(im.url)}
                    aria-label={im.altText || `View image ${im.id}`}
                    style={{
                      width: "36px",
                      height: "36px",
                      padding: 0,
                      borderRadius: "6px",
                      overflow: "hidden",
                      border: isSelected ? "2px solid #ffb834" : "1px solid rgba(255,255,255,0.4)",
                      cursor: "pointer",
                      background: "#000",
                    }}
                  >
                    <img
                      src={resolveMediaUrl(im.url)}
                      alt=""
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            className="product-modal-close-btn"
            onClick={onClose}
            aria-label="Close product modal"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="product-modal-body">
          <div className="product-modal-meta">
            <div className="product-modal-info-col">
              <span className="product-modal-tag">{item.subCategory || item.category}</span>
              <h2 className="product-modal-title" id="product-modal-title">
                {item.name}
              </h2>
            </div>
            <div className="product-modal-price" aria-label={`Price $${unitTotal.toFixed(2)}`}>
              ${unitTotal.toFixed(2)}
            </div>
          </div>

          <p className="product-modal-desc">
            {item.description ||
              item.shortDescription ||
              item.details ||
              "Flame-seared and seasoned fresh to order on Chicago's South Side. Crafted with authentic grill flavors."}
          </p>

          {item.highlights && item.highlights.length > 0 && (
            <ul
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "6px",
                listStyle: "none",
                padding: 0,
                margin: "0 0 14px",
              }}
            >
              {item.highlights.map((hl) => (
                <li
                  key={hl}
                  style={{
                    fontSize: "0.75rem",
                    background: "rgba(34, 197, 94, 0.1)",
                    color: "#15803d",
                    padding: "3px 8px",
                    borderRadius: "999px",
                    fontWeight: 600,
                  }}
                >
                  ✓ {hl}
                </li>
              ))}
            </ul>
          )}

          {validationMsg && (
            <div
              role="alert"
              style={{
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#b91c1c",
                padding: "8px 12px",
                borderRadius: "8px",
                fontSize: "0.82rem",
                marginBottom: "12px",
              }}
            >
              {validationMsg}
            </div>
          )}

          {/* Dynamic Size / Piece Variants */}
          {hasVariants && item.variants && (
            <div className="product-options-section">
              <div className="product-options-group">
                <div className="product-options-title">
                  <span>Select Size / Portion</span>
                  <span className="product-options-req">Required</span>
                </div>
                <div className="product-options-grid">
                  {item.variants.map((v) => (
                    <label
                      key={v.id}
                      className={`product-option-pill ${activeVariant?.id === v.id ? "is-selected" : ""}`}
                      style={!v.isAvailable ? { opacity: 0.45, cursor: "not-allowed" } : undefined}
                    >
                      <input
                        type="radio"
                        name="product-variant"
                        disabled={!v.isAvailable}
                        checked={activeVariant?.id === v.id}
                        onChange={() => v.isAvailable && setSelectedVariantId(v.id)}
                      />
                      <span className="product-option-text">{v.name}</span>
                      <span className="product-option-addon">{v.formattedPrice}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Dynamic Modifier Groups from Django */}
          {hasApiModifiers && item.modifierGroups && item.modifierGroups.length > 0 && (
            <div className="product-options-section">
              {item.modifierGroups.map((grp) => {
                const chosenIds = selectedModsByGroup[grp.id] || [];
                return (
                  <div key={grp.id} className="product-options-group">
                    <div className="product-options-title">
                      <span>{grp.name}</span>
                      <span className="product-options-req">
                        {grp.isRequired ? "Required" : "Optional"}
                      </span>
                    </div>
                    <div className="product-options-grid">
                      {grp.options.map((opt) => {
                        const isSelected = chosenIds.includes(opt.id);
                        return (
                          <label
                            key={opt.id}
                            className={`product-option-pill ${isSelected ? "is-selected" : ""}`}
                            style={!opt.isAvailable ? { opacity: 0.45, cursor: "not-allowed" } : undefined}
                          >
                            <input
                              type={grp.selectionType === "SINGLE" ? "radio" : "checkbox"}
                              name={`mod-group-${grp.id}`}
                              disabled={!opt.isAvailable}
                              checked={isSelected}
                              onChange={() => toggleGroupOption(grp, opt)}
                            />
                            <span className="product-option-text">
                              {opt.name}
                              {!opt.isAvailable ? " (Sold Out)" : ""}
                            </span>
                            {opt.priceAdjustment > 0 && (
                              <span className="product-option-addon">
                                +${opt.priceAdjustment.toFixed(2)}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Offline fallback customization ONLY when no API modifierGroups loaded */}
          {!hasApiModifiers && (item.category === "sandwiches" || item.category === "burgers") && (
            <div className="product-options-section">
              <div className="product-options-group">
                <div className="product-options-title">
                  <span>Choice of Bread / Roll</span>
                  <span className="product-options-req">Required</span>
                </div>
                <div className="product-options-grid">
                  {["French Hoagy Roll", "Warm Pita", "Toasted Garlic Brioche"].map((bread) => (
                    <label
                      key={bread}
                      className={`product-option-pill ${selectedBread === bread ? "is-selected" : ""}`}
                    >
                      <input
                        type="radio"
                        name="bread"
                        checked={selectedBread === bread}
                        onChange={() => setSelectedBread(bread)}
                      />
                      <span className="product-option-text">{bread}</span>
                      {bread === "Toasted Garlic Brioche" && (
                        <span className="product-option-addon">+$0.75</span>
                      )}
                    </label>
                  ))}
                </div>
              </div>

              <div className="product-options-group">
                <div className="product-options-title">
                  <span>Peppers &amp; Heat</span>
                  <span className="product-options-req">Optional</span>
                </div>
                <div className="product-options-grid">
                  {["Sweet Peppers", "Hot Giardiniera", "Jalapeño Slices", "No Peppers"].map((opt) => (
                    <label
                      key={opt}
                      className={`product-option-pill ${selectedPeppers.includes(opt) ? "is-selected" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedPeppers.includes(opt)}
                        onChange={() => togglePepper(opt)}
                      />
                      <span className="product-option-text">{opt}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="product-options-group">
                <div className="product-options-title">
                  <span>Cheeses &amp; Extra Protein</span>
                  <span className="product-options-req">Optional</span>
                </div>
                <div className="product-options-grid">
                  {[
                    "Provolone Cheese (+$1.00)",
                    "Melted Cheddar (+$1.00)",
                    "Caramelized Onions",
                    item.category === "burgers"
                      ? "Extra Angus Patty (+$3.50)"
                      : "Extra Philly Meat (+$3.50)",
                  ].map((extra) => (
                    <label
                      key={extra}
                      className={`product-option-pill ${selectedExtras.includes(extra) ? "is-selected" : ""}`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedExtras.includes(extra)}
                        onChange={() => toggleExtra(extra)}
                      />
                      <span className="product-option-text">{extra}</span>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="product-modal-footer">
          <div className="modal-qty-stepper" role="group" aria-label="Quantity selector">
            <button
              type="button"
              className="modal-qty-btn"
              onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Decrease quantity"
            >
              −
            </button>
            <span className="modal-qty-val" aria-live="polite">{quantity}</span>
            <button
              type="button"
              className="modal-qty-btn"
              onClick={() => setQuantity((q) => q + 1)}
              aria-label="Increase quantity"
            >
              +
            </button>
          </div>

          <button
            type="button"
            className="modal-add-cart-btn"
            onClick={handleAdd}
            aria-label={`Add to Basket, total $${lineTotal.toFixed(2)}`}
          >
            <span className="modal-add-text">Add to Basket</span>
            <span className="modal-add-price">${lineTotal.toFixed(2)}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProductDetailModal;

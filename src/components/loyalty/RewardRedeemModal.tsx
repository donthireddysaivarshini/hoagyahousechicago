import React, { useEffect, useState } from "react";
import { APIModifierGroup, APIModifierOption, LoyaltyRewardData, resolveMediaUrl } from "../../services/api";

interface RewardRedeemModalProps {
  reward: LoyaltyRewardData | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    rewardId: number;
    name: string;
    productName: string;
    variantName?: string;
    imageUrl: string;
    pointsRequired: number;
    modifierIds: number[];
    selectedOptions: string[];
    paidExtraPrice: number;
  }) => void;
  freeIncludesPaidModifiers?: boolean;
}

export const RewardRedeemModal: React.FC<RewardRedeemModalProps> = ({
  reward,
  isOpen,
  onClose,
  onConfirm,
  freeIncludesPaidModifiers = false,
}) => {
  const [selectedMods, setSelectedMods] = useState<Record<number, number[]>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !reward) return;
    setErrorMsg(null);
    const init: Record<number, number[]> = {};
    for (const grp of reward.modifierGroups || []) {
      const avail = grp.options.filter((o) => o.isAvailable);
      const defs = avail.filter((o) => o.isDefault).map((o) => o.id);
      if (grp.selectionType === "SINGLE") {
        init[grp.id] = defs.length > 0 ? [defs[0]] : grp.isRequired && avail.length > 0 ? [avail[0].id] : [];
      } else {
        init[grp.id] = defs;
      }
    }
    setSelectedMods(init);
  }, [isOpen, reward?.id]);

  if (!isOpen || !reward) return null;

  const toggleOpt = (grp: APIModifierGroup, opt: APIModifierOption) => {
    if (!opt.isAvailable) return;
    setErrorMsg(null);
    setSelectedMods((prev) => {
      const current = prev[grp.id] || [];
      if (grp.selectionType === "SINGLE") return { ...prev, [grp.id]: [opt.id] };
      if (current.includes(opt.id)) return { ...prev, [grp.id]: current.filter((id) => id !== opt.id) };
      if (grp.maxAllowed > 0 && current.length >= grp.maxAllowed) {
        setErrorMsg(`Max ${grp.maxAllowed} selection(s) allowed for ${grp.name}.`);
        return prev;
      }
      return { ...prev, [grp.id]: [...current, opt.id] };
    });
  };

  let paidExtraPrice = 0;
  if (!freeIncludesPaidModifiers) {
    for (const grp of reward.modifierGroups || []) {
      const chosen = selectedMods[grp.id] || [];
      for (const opt of grp.options) {
        if (chosen.includes(opt.id)) paidExtraPrice += opt.priceAdjustment || 0;
      }
    }
  }

  const handleConfirm = () => {
    const labels: string[] = [];
    const modIds: number[] = [];
    for (const grp of reward.modifierGroups || []) {
      const chosen = selectedMods[grp.id] || [];
      const minReq = grp.isRequired ? Math.max(1, grp.minRequired || 1) : grp.minRequired || 0;
      if (minReq > 0 && chosen.length < minReq) {
        setErrorMsg(`Please select at least ${minReq} option for ${grp.name}.`);
        return;
      }
      const chosenOpts = grp.options.filter((o) => chosen.includes(o.id));
      if (chosenOpts.length > 0) {
        labels.push(
          `${grp.name}: ${chosenOpts
            .map((o) =>
              o.priceAdjustment > 0 && !freeIncludesPaidModifiers
                ? `${o.name} (+$${o.priceAdjustment.toFixed(2)})`
                : o.name
            )
            .join(", ")}`
        );
        modIds.push(...chosenOpts.map((o) => o.id));
      }
    }

    onConfirm({
      rewardId: reward.id,
      name: reward.name,
      productName: reward.productName,
      variantName: reward.variantName,
      imageUrl: reward.imageUrl,
      pointsRequired: reward.pointsRequired,
      modifierIds: modIds,
      selectedOptions: labels,
      paidExtraPrice: Number(paidExtraPrice.toFixed(2)),
    });
    onClose();
  };

  return (
    <div
      className="product-modal-backdrop is-open"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Customize ${reward.name}`}
    >
      <div className="product-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="product-modal-header">
          <img
            src={resolveMediaUrl(reward.imageUrl) || "/images/italian-beef-sandwich.webp"}
            alt={reward.name}
            className="product-modal-img"
          />
          <button type="button" className="product-modal-close" onClick={onClose} aria-label="Close">
            ×
          </button>
          <span className="product-modal-badge">FREE REWARD · {reward.pointsRequired.toLocaleString()} PTS</span>
        </div>

        <div className="product-modal-body">
          <h2 className="product-modal-title">{reward.name}</h2>
          <p className="product-modal-desc">
            {reward.productName}
            {reward.variantName ? ` (${reward.variantName})` : ""} — Base item is FREE ($0.00). Optional paid extras charge normally.
          </p>

          {(reward.modifierGroups || []).map((grp) => {
            const chosen = selectedMods[grp.id] || [];
            return (
              <div key={grp.id} className="product-option-group">
                <div className="product-option-group-head">
                  <span className="product-option-group-title">{grp.name}</span>
                  <span className="product-option-group-req">
                    {grp.isRequired ? "Required" : "Optional"}
                  </span>
                </div>
                <div className="product-options-grid">
                  {grp.options.filter((o) => o.isAvailable).map((opt) => {
                    const active = chosen.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`product-option-pill ${active ? "is-selected" : ""}`}
                        onClick={() => toggleOpt(grp, opt)}
                      >
                        <span>{opt.name}</span>
                        {opt.priceAdjustment > 0 && !freeIncludesPaidModifiers && (
                          <span className="product-option-addon">+${opt.priceAdjustment.toFixed(2)}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {errorMsg && (
            <p style={{ color: "#b91c1c", fontSize: "0.84rem", fontWeight: 700, marginTop: "8px" }}>
              {errorMsg}
            </p>
          )}
        </div>

        <div className="product-modal-footer">
          <button
            type="button"
            className="modal-add-cart-btn"
            style={{ width: "100%" }}
            onClick={handleConfirm}
          >
            <span className="modal-add-text">Claim {reward.name}</span>
            <span className="modal-add-price">
              {paidExtraPrice > 0 ? `$${paidExtraPrice.toFixed(2)} extras` : "$0.00 FREE"}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export default RewardRedeemModal;

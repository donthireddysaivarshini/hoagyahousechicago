import React from "react";
import { useAuth } from "../../context/AuthContext";
import { useLoyalty } from "../../context/LoyaltyContext";
import { resolveMediaUrl } from "../../services/api";
import "../../styles/loyalty.css";

interface LoyaltyPromoSectionProps {
  onNavigateMenu: () => void;
  onNavigateAccountOrAuth: () => void;
}

export const LoyaltyPromoSection: React.FC<LoyaltyPromoSectionProps> = ({
  onNavigateMenu,
  onNavigateAccountOrAuth,
}) => {
  const { isAuthenticated } = useAuth();
  const { settings, primaryReward, accountData } = useLoyalty();

  if (settings && !settings.isEnabled) {
    return null;
  }

  const ptsPerDollar = settings?.pointsPerDollar ?? 10;
  const rewardPoints = primaryReward?.pointsRequired ?? 1000;
  const rewardName = primaryReward?.name || "Free 6-Inch Sandwich";
  const headline = settings?.heroHeadline || "EARN REWARDS WITH EVERY BITE!";
  const subheadline =
    settings?.heroSubheadline ||
    `Earn ${ptsPerDollar} points for every $1 you spend. Collect ${rewardPoints.toLocaleString()} points and enjoy a ${rewardName}!`;
  const ctaLabel = settings?.heroCtaLabel || "Start Earning Rewards";
  const imgSrc =
    resolveMediaUrl(primaryReward?.imageUrl) || "/images/italian-beef-sandwich.webp";

  return (
    <section className="loyalty-home-section" aria-label={settings?.programName || "Hoagy House Rewards"}>
      <div className="loyalty-home-card">
        <div>
          <span className="loyalty-home-eyebrow">
            ★ {settings?.programName || "Hoagy House Rewards"}
          </span>
          <h2 className="loyalty-home-title">{headline}</h2>
          <p className="loyalty-home-sub">{subheadline}</p>

          <div className="loyalty-steps-row">
            <div className="loyalty-step-pill">
              <span className="loyalty-step-val">$1 = {ptsPerDollar} Points</span>
              <span className="loyalty-step-lbl">Automatic on every signed-in order</span>
            </div>
            <div className="loyalty-step-pill">
              <span className="loyalty-step-val">{(10 * ptsPerDollar).toLocaleString()} Points</span>
              <span className="loyalty-step-lbl">Every $10 you spend</span>
            </div>
            <div className="loyalty-step-pill">
              <span className="loyalty-step-val">{rewardPoints.toLocaleString()} Points</span>
              <span className="loyalty-step-lbl">Unlock {rewardName}</span>
            </div>
          </div>

          {isAuthenticated && accountData ? (
            <div className="loyalty-progress-card loyalty-progress-card--dark" style={{ marginBottom: "18px" }}>
              <div className="loyalty-progress-top">
                <span>Your Progress: {accountData.progress.currentPoints.toLocaleString()} / {accountData.progress.pointsRequired.toLocaleString()} pts</span>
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
                  : `Just ${accountData.progress.pointsRemaining.toLocaleString()} more points until your ${accountData.progress.targetRewardName}!`}
              </p>
            </div>
          ) : null}

          <div className="loyalty-home-actions">
            <button
              type="button"
              className="loyalty-home-cta"
              onClick={isAuthenticated ? onNavigateMenu : onNavigateAccountOrAuth}
            >
              <span>{isAuthenticated ? "Order & Earn Points" : ctaLabel}</span>
              <span aria-hidden="true">→</span>
            </button>
            <button
              type="button"
              onClick={onNavigateAccountOrAuth}
              style={{
                background: "transparent",
                border: "1px solid rgba(255, 245, 224, 0.32)",
                color: "#fff5e0",
                borderRadius: "999px",
                padding: "11px 18px",
                fontSize: "0.84rem",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              {isAuthenticated ? "View My Rewards" : "Sign In to Check Points"}
            </button>
          </div>
        </div>

        <div className="loyalty-home-visual">
          <img
            src={imgSrc}
            alt={rewardName}
            className="loyalty-home-reward-img"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.src = "/images/italian-beef-sandwich.webp";
            }}
          />
          <span className="loyalty-home-reward-tag">
            Collect {rewardPoints.toLocaleString()} Points
          </span>
          <h3 className="loyalty-home-reward-name">{rewardName}</h3>
          {primaryReward?.variantName && (
            <span style={{ fontSize: "0.82rem", color: "#ffd996", marginTop: "4px" }}>
              {primaryReward.variantName} · Normally {primaryReward.normalPrice}
            </span>
          )}
        </div>
      </div>
    </section>
  );
};

export default LoyaltyPromoSection;

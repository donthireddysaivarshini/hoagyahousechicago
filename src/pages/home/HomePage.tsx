import React, { useEffect, useState } from "react";
import BurgerExplodeSection from "./BurgerExplodeSection";
import FeaturedSection from "./FeaturedSection";
import LoyaltyPromoSection from "../../components/loyalty/LoyaltyPromoSection";
import { getHomepageContent, HomepageContentPayload } from "../../services/api";

export interface HomePageProps {
  isActive: boolean;
  onNavigateToMenu: (categoryId?: string, subCategoryFilter?: string) => void;
  onNavigateAccountOrAuth?: () => void;
  onOpenOrderModal?: () => void;
  onSiteSettingsLoaded?: (settings: HomepageContentPayload["siteSettings"]) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  isActive,
  onNavigateToMenu,
  onNavigateAccountOrAuth,
  onOpenOrderModal,
  onSiteSettingsLoaded,
}) => {
  const [cmsData, setCmsData] = useState<HomepageContentPayload | null>(null);

  useEffect(() => {
    let active = true;
    getHomepageContent()
      .then((data) => {
        if (!active) return;
        setCmsData(data);
        if (onSiteSettingsLoaded && data?.siteSettings) {
          onSiteSettingsLoaded(data.siteSettings);
        }
      })
      .catch(() => {
        // Fallback smoothly to bundled homepage copy & 8 cards
      });
    return () => {
      active = false;
    };
  }, [onSiteSettingsLoaded]);

  return (
    <div
      id="homeView"
      style={{ display: isActive ? "block" : "none" }}
    >
      {/* 1st Section: Hoagy House Hero & About Section */}
      <BurgerExplodeSection
        isActive={isActive}
        onOpenOrderModal={onOpenOrderModal}
        onNavigateToMenu={onNavigateToMenu}
        heroData={cmsData?.hero}
        aboutData={cmsData?.about}
        siteSettings={cmsData?.siteSettings}
        banners={cmsData?.banners}
      />

      {/* 2nd Section: Hoagy House Rewards Promotional Spotlight */}
      <LoyaltyPromoSection
        onNavigateMenu={() => onNavigateToMenu("all")}
        onNavigateAccountOrAuth={onNavigateAccountOrAuth || (() => onNavigateToMenu("all"))}
      />

      {/* 3rd Section: Featured Signature Categories Showcase (8 Independent Cards) */}
      <FeaturedSection
        onNavigateToMenu={onNavigateToMenu}
        cards={cmsData?.homepageCategories}
      />
    </div>
  );
};

export default HomePage;

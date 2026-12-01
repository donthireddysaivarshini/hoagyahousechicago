import React from "react";
import BurgerParticles from "../../components/burger/BurgerParticles";
import { HomepageContentPayload, resolveMediaUrl } from "../../services/api";

interface BurgerExplodeSectionProps {
  isActive?: boolean;
  onOpenOrderModal?: () => void;
  heroData?: HomepageContentPayload["hero"];
  aboutData?: HomepageContentPayload["about"];
  siteSettings?: HomepageContentPayload["siteSettings"];
  banners?: HomepageContentPayload["banners"];
}

export const BurgerExplodeSection: React.FC<BurgerExplodeSectionProps> = ({
  onOpenOrderModal,
  heroData,
  aboutData,
  siteSettings,
}) => {
  const badgeText = heroData?.badge_text || "HOAGY HOUSE · CHICAGO";
  const headingLead = heroData?.heading_lead || "Home of the";
  const headingAccent = heroData?.heading_accent || "Famous Hoagies";
  const subtext =
    heroData?.subtext ||
    "Fresh hoagies, Philly steaks, wings and fish, made to order on Chicago's South Side. 100% turkey and beef. No pork.";
  const heroImg = resolveMediaUrl(heroData?.heroImageUrl || "images/italian-beef-sandwich.webp");
  const primaryLabel = heroData?.primary_cta_label || "Order Now";
  const secondaryLabel = heroData?.secondary_cta_label || "Call Us";
  const phoneDisplay = siteSettings?.phone_display || "(773) 891-2416";
  const phoneHref = siteSettings?.phone_href || "7738912416";
  const trustPills =
    heroData?.trust_pills && heroData.trust_pills.length > 0
      ? heroData.trust_pills
      : ["100% Turkey & Beef", "Strictly No Pork", "Made Fresh to Order"];

  const aboutEyebrow = aboutData?.eyebrow || "ABOUT OUR BUSINESS";
  const aboutHeading = aboutData?.heading || "20 YEARS ON THE SOUTH SIDE";
  const aboutDesc =
    aboutData?.description ||
    "For 20 years, Hoagy House has proudly served Chicago’s South Side with love, fresh food, and friendly faces. We’re back under a fresh new look with our famous made-to-order menu — hoagies, Philly steaks, Italian beef, smash burgers, chicken wings, fish & shrimp.";
  const aboutImg = resolveMediaUrl(
    aboutData?.aboutImageUrl || "products/Hoagy House Cheesesteak Feast.webp"
  );
  const aboutHighlights =
    aboutData?.highlights && aboutData.highlights.length > 0
      ? aboutData.highlights
      : ["7116 S Yates Blvd", "100% Turkey & Beef", "No Pork", "Dine In & Carry Out", "Late Night Fri–Sat"];
  const closingQuote = aboutData?.closing_quote || "“We’re glad to be serving you again.”";

  return (
    <section className="burger-hero" id="burgerHeroSection">
      {/* Authentic Storefront Background with Clean Daylight Scrim (No Muddy Tint) */}
      <div className="burger-hero__bg" aria-hidden="true">
        <div className="burger-hero__bg-img" />
        <div className="burger-hero__bg-overlay" />
      </div>

      {/* Hero Content Stage */}
      <div className="burger-hero__stage">
        {/* Ambient Hover & Floating Food Particles (Fry, Jalapeno, Lettuce, Onion, Pickle, Tomato) */}
        <BurgerParticles />

        <div className="burger-hero__inner">
          {/* Left Column: Heading, Subtext, and Two Direct CTAs */}
          <div className="burger-hero__text-col">
            {/* Brand Badge */}
            <div className="burger-hero__brand-badge">
              <span className="burger-hero__brand-badge-dot" aria-hidden="true" />
              <span className="burger-hero__brand-badge-name">{badgeText}</span>
            </div>

            {/* Main Lead Heading */}
            <h1 className="burger-hero__tagline-title">
              <span className="burger-hero__tagline-lead">{headingLead}</span>
              <span className="burger-hero__tagline-accent">{headingAccent}</span>
            </h1>

            {/* Description Subtext */}
            <p className="burger-hero__tagline-desc">{subtext}</p>

            {/* Direct Action Buttons: Order Now & Call Us */}
            <div className="burger-hero__actions">
              <button
                type="button"
                className="burger-hero__cta-primary"
                onClick={onOpenOrderModal}
                aria-label="Order Now on DoorDash or Uber Eats"
              >
                <span className="burger-hero__cta-primary-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="9" cy="21" r="1" />
                    <circle cx="20" cy="21" r="1" />
                    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                  </svg>
                </span>
                <span className="burger-hero__cta-primary-text">{primaryLabel}</span>
                <span className="burger-hero__cta-partner-badge">DoorDash · Uber Eats</span>
              </button>

              <a
                href={`tel:${phoneHref}`}
                className="burger-hero__cta-secondary"
                aria-label={`Call Hoagy House at ${phoneDisplay}`}
              >
                <span className="burger-hero__cta-secondary-icon" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                </span>
                <span className="burger-hero__cta-secondary-text">{secondaryLabel}</span>
                <span className="burger-hero__cta-phone-num">{phoneDisplay}</span>
              </a>
            </div>

            {/* Quality & Dietary Guarantee Pills */}
            <div className="burger-hero__trust-row">
              {trustPills.map((pill, idx) => (
                <React.Fragment key={pill}>
                  {idx > 0 && <span className="burger-hero__trust-divider">•</span>}
                  <span className="burger-hero__trust-item">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#22c55e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    {pill}
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Right Column: Realistic High-Quality Hoagy Sandwich Photo */}
          <div className="burger-hero__visual-col">
            <div className="burger-hero__photo-card">
              <div className="burger-hero__photo-glow" aria-hidden="true" />
              <img
                src={heroImg}
                alt="Hoagy House Signature Chicago Steak Sandwich Cut in Half with Melted Cheese"
                className="burger-hero__photo-img"
                loading="eager"
              />
            </div>
          </div>
        </div>
      </div>

      {/* SECTION 2: ABOUT OUR BUSINESS */}
      <div className="burger-plated__section" id="aboutSection">
        <div className="burger-plated__inner">
          {/* Left Column: Secondary Signature Hoagy Photo Showcase */}
          <div className="burger-plated__visual-col">
            <div className="burger-plated__photo-wrapper">
              <div className="burger-plated__photo-glow" aria-hidden="true" />
              <img
                src={aboutImg}
                alt="Hoagy House Philly Cheesesteak and Hoagy Feast"
                className="burger-plated__photo-img"
                loading="lazy"
              />
            </div>
          </div>

          {/* Right Column: Story & Business Heritage */}
          <div className="burger-plated__text-col">
            <h2 className="burger-plated__title">
              <span className="burger-plated__title-sub">{aboutEyebrow}</span>
              <span className="burger-plated__title-main">{aboutHeading}</span>
            </h2>

            <p className="burger-plated__desc">{aboutDesc}</p>

            <div className="burger-plated__highlights">
              {aboutHighlights.map((hl) => (
                <span key={hl} className="burger-plated__highlight-pill">
                  {hl}
                </span>
              ))}
            </div>

            <p className="burger-plated__closing">{closingQuote}</p>

            {/* Quick Order trigger */}
            <div className="burger-plated__order-cta">
              <button
                type="button"
                className="burger-plated__cta-btn"
                onClick={onOpenOrderModal}
              >
                <span>ORDER FOR DELIVERY OR CARRYOUT</span>
                <span className="burger-plated__cta-arrow" aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default BurgerExplodeSection;

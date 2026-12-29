import React, { useEffect, useState } from "react";
import { getHomepageContent, resolveMediaUrl } from "../../services/api";
import LoginPage from "./LoginPage";
import RegisterPage from "./RegisterPage";
import ForgotPasswordPage from "./ForgotPasswordPage";
import OtpVerificationPage from "./OtpVerificationPage";
import "../../styles/auth.css";

export type AuthMode = "login" | "register" | "forgot-password" | "otp";

export interface AuthPageProps {
  initialMode?: AuthMode;
  onSuccess?: () => void;
  onBackToStore?: () => void;
  onTrackGuestOrder?: () => void;
}

const DEFAULT_LOGIN_BANNER = "/images/hoagy_house_storefront.webp";

export const AuthPage: React.FC<AuthPageProps> = ({
  initialMode = "login",
  onSuccess,
  onBackToStore,
  onTrackGuestOrder,
}) => {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [otpTarget, setOtpTarget] = useState<string>("your email");
  const [bannerImage, setBannerImage] = useState<string>(DEFAULT_LOGIN_BANNER);
  const [storeAddress, setStoreAddress] = useState<string>("7116 S Yates Blvd, Chicago, IL 60649");

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let active = true;
    getHomepageContent()
      .then((payload) => {
        if (!active) return;
        const dynamicImg = resolveMediaUrl(payload?.siteSettings?.loginBannerImageUrl);
        if (dynamicImg) setBannerImage(dynamicImg);
        if (payload?.siteSettings?.address_line) {
          setStoreAddress(payload.siteSettings.address_line);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleForgotTarget = (target: string) => {
    setOtpTarget(target || "your email");
    setMode("otp");
  };

  return (
    <div className="auth-wrapper" id="authPage">
      <div className="auth-split-visual">
        <img
          src={bannerImage}
          alt="Hoagy House Chicago Storefront"
          className="auth-split-visual__img"
          onError={(e) => {
            if (e.currentTarget.src !== window.location.origin + DEFAULT_LOGIN_BANNER) {
              e.currentTarget.src = DEFAULT_LOGIN_BANNER;
            }
          }}
        />
        <div className="auth-split-visual__overlay" aria-hidden="true" />

        <div className="auth-split-visual__content">
          <div>
            {onBackToStore && (
              <button
                type="button"
                className="auth-store-pill"
                onClick={onBackToStore}
              >
                ← Back to Storefront
              </button>
            )}
          </div>

          <div className="auth-visual-caption">
            <span className="auth-visual-badge">100% TURKEY &amp; BEEF · NO PORK</span>
            <h2 className="auth-visual-title">South Side’s Famous Hoagies &amp; Grill</h2>
            <p className="auth-visual-meta">{storeAddress}</p>
          </div>
        </div>
      </div>

      <div className="auth-split-pane">
        <div className="auth-pane-stack">
          {onTrackGuestOrder && (
            <div className="auth-guest-track-banner">
              <span>Ordered without signing in?</span>
              <button
                type="button"
                className="auth-guest-track-btn"
                onClick={onTrackGuestOrder}
              >
                Track Guest Order →
              </button>
            </div>
          )}

          {mode === "login" && (
            <LoginPage
              onSuccess={onSuccess}
              onNavigateRegister={() => setMode("register")}
              onNavigateForgotPassword={() => setMode("forgot-password")}
              onBackToStore={onBackToStore}
            />
          )}

          {mode === "register" && (
            <RegisterPage
              onSuccess={() => setMode("otp")}
              onNavigateLogin={() => setMode("login")}
              onBackToStore={onBackToStore}
            />
          )}

          {mode === "forgot-password" && (
            <ForgotPasswordPage
              onSubmitTarget={handleForgotTarget}
              onNavigateLogin={() => setMode("login")}
              onBackToStore={onBackToStore}
            />
          )}

          {mode === "otp" && (
            <OtpVerificationPage
              destination={otpTarget}
              onSuccess={onSuccess}
              onNavigateLogin={() => setMode("login")}
              onBackToStore={onBackToStore}
            />
          )}
        </div>
      </div>
    </div>
  );
};

export default AuthPage;

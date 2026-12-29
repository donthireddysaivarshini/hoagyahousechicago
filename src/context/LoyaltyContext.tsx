import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  getLoyaltyAccount,
  getLoyaltyConfig,
  LoyaltyAccountPayload,
  LoyaltyConfigPayload,
  LoyaltyRewardData,
  LoyaltySettingsData,
} from "../services/api";
import { useAuth } from "./AuthContext";

interface LoyaltyContextType {
  settings: LoyaltySettingsData | null;
  primaryReward: LoyaltyRewardData | null;
  rewards: LoyaltyRewardData[];
  accountData: LoyaltyAccountPayload | null;
  isLoading: boolean;
  refreshLoyalty: () => Promise<void>;
  calculatePointsForDollars: (dollars: number) => number;
}

const LoyaltyContext = createContext<LoyaltyContextType | undefined>(undefined);

export const LoyaltyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  const [config, setConfig] = useState<LoyaltyConfigPayload | null>(null);
  const [accountData, setAccountData] = useState<LoyaltyAccountPayload | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const refreshLoyalty = useCallback(async () => {
    setIsLoading(true);
    try {
      if (isAuthenticated) {
        const payload = await getLoyaltyAccount();
        setAccountData(payload);
        setConfig({
          settings: payload.settings,
          primaryReward: payload.primaryReward,
          rewards: payload.rewards,
        });
      } else {
        setAccountData(null);
        const cfg = await getLoyaltyConfig();
        setConfig(cfg);
      }
    } catch {
      // Keep last known loyalty state cleanly
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    refreshLoyalty();
  }, [refreshLoyalty, user?.id]);

  const settings = accountData?.settings || config?.settings || null;
  const primaryReward = accountData?.primaryReward || config?.primaryReward || null;
  const rewards = accountData?.rewards || config?.rewards || [];

  const calculatePointsForDollars = useCallback(
    (dollars: number): number => {
      if (!settings || !settings.isEnabled) return 0;
      const cents = Math.max(0, Math.round((dollars || 0) * 100));
      if (cents <= 0 || cents < (settings.minimumPurchaseCents || 0)) return 0;
      const raw = (cents * settings.pointsPerDollar) / 100;
      if (settings.roundingPolicy === "FLOOR") return Math.floor(raw);
      if (settings.roundingPolicy === "CEIL") return Math.ceil(raw);
      return Math.round(raw);
    },
    [settings]
  );

  return (
    <LoyaltyContext.Provider
      value={{
        settings,
        primaryReward,
        rewards,
        accountData,
        isLoading,
        refreshLoyalty,
        calculatePointsForDollars,
      }}
    >
      {children}
    </LoyaltyContext.Provider>
  );
};

export const useLoyalty = (): LoyaltyContextType => {
  const ctx = useContext(LoyaltyContext);
  if (!ctx) {
    throw new Error("useLoyalty must be used within a LoyaltyProvider");
  }
  return ctx;
};

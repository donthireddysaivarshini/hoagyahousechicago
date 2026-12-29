import React, { createContext, useContext, useEffect, useState } from "react";

export interface CartItem {
  id: string;
  cartKey?: string;
  productId?: number;
  slug?: string;
  variantId?: number;
  variantName?: string;
  name: string;
  price: string;
  numericPrice: number;
  details?: string;
  img: string;
  category?: string;
  quantity: number;
  selectedOptions?: string[];
  modifierIds?: number[];
}

export function buildCartLineKey(item: {
  id: string;
  variantId?: number;
  modifierIds?: number[];
  selectedOptions?: string[];
}): string {
  const mods =
    item.modifierIds && item.modifierIds.length > 0
      ? [...item.modifierIds].sort((a, b) => a - b).join(",")
      : (item.selectedOptions || []).slice().sort().join("|");
  return `${item.id}::v=${item.variantId ?? 0}::m=${mods}`;
}

export interface CartRewardRedemption {
  rewardId: number;
  name: string;
  productName: string;
  variantName?: string;
  imageUrl: string;
  pointsRequired: number;
  modifierIds?: number[];
  selectedOptions?: string[];
  paidExtraPrice?: number;
}

interface CartContextType {
  items: CartItem[];
  addToCart: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeFromCart: (cartKeyOrId: string) => void;
  updateQuantity: (cartKeyOrId: string, qty: number) => void;
  clearCart: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;
  totalCount: number;
  subtotal: number;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  activePromoCode: string;
  setActivePromoCode: (code: string) => void;
  rewardRedemptions: CartRewardRedemption[];
  addRewardRedemption: (reward: CartRewardRedemption, maxRewardsPerOrder?: number) => boolean;
  removeRewardRedemption: (rewardId: number) => void;
  clearRewardRedemptions: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const STORAGE_KEY = "hoagy_house_cart_v1";
const PROMO_STORAGE_KEY = "hoagy_active_promo_v1";
const REWARD_STORAGE_KEY = "hoagy_reward_redemptions_v1";

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return [];
      const parsed: CartItem[] = JSON.parse(saved);
      return parsed.map((it) => ({
        ...it,
        cartKey: it.cartKey || buildCartLineKey(it),
      }));
    } catch {
      return [];
    }
  });

  const [isCartOpen, setIsCartOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [activePromoCode, setActivePromoCodeState] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return localStorage.getItem(PROMO_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [rewardRedemptions, setRewardRedemptions] = useState<CartRewardRedemption[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = localStorage.getItem(REWARD_STORAGE_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(REWARD_STORAGE_KEY, JSON.stringify(rewardRedemptions));
    } catch {
      // ignore storage errors
    }
  }, [rewardRedemptions]);

  const setActivePromoCode = (code: string) => {
    const clean = code.trim().toUpperCase();
    setActivePromoCodeState(clean);
    try {
      if (clean) {
        localStorage.setItem(PROMO_STORAGE_KEY, clean);
      } else {
        localStorage.removeItem(PROMO_STORAGE_KEY);
      }
    } catch {
      // ignore storage failure
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // localStorage may fail in private mode
    }
  }, [items]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 2500);
  };

  const addToCart = (newItem: Omit<CartItem, "quantity">, addQty: number = 1) => {
    const key = newItem.cartKey || buildCartLineKey(newItem);
    setItems((prev) => {
      const existing = prev.find((it) => (it.cartKey || it.id) === key);
      if (existing) {
        return prev.map((it) =>
          (it.cartKey || it.id) === key ? { ...it, quantity: it.quantity + addQty } : it
        );
      }
      return [...prev, { ...newItem, cartKey: key, quantity: addQty }];
    });
    showToast(`Added ${newItem.name} to cart`);
  };

  const removeFromCart = (cartKeyOrId: string) => {
    setItems((prev) =>
      prev.filter((it) => it.cartKey !== cartKeyOrId && it.id !== cartKeyOrId)
    );
  };

  const updateQuantity = (cartKeyOrId: string, qty: number) => {
    if (qty <= 0) {
      removeFromCart(cartKeyOrId);
      return;
    }
    setItems((prev) => {
      const matchByKey = prev.some((it) => it.cartKey === cartKeyOrId);
      return prev.map((it) => {
        const matches = matchByKey ? it.cartKey === cartKeyOrId : it.id === cartKeyOrId;
        return matches ? { ...it, quantity: qty } : it;
      });
    });
  };

  const clearCart = () => {
    setItems([]);
    setActivePromoCode("");
    setRewardRedemptions([]);
  };

  const addRewardRedemption = (reward: CartRewardRedemption, maxRewardsPerOrder = 1): boolean => {
    if (rewardRedemptions.some((r) => r.rewardId === reward.rewardId)) {
      showToast(`${reward.name} is already added to your basket.`);
      return false;
    }
    if (rewardRedemptions.length >= maxRewardsPerOrder) {
      showToast(`Only ${maxRewardsPerOrder} reward redemption is allowed per order.`);
      return false;
    }
    setRewardRedemptions((prev) => [...prev, reward]);
    showToast(`Redeemed ${reward.name} ($0.00 FREE REWARD)!`);
    return true;
  };

  const removeRewardRedemption = (rewardId: number) => {
    setRewardRedemptions((prev) => prev.filter((r) => r.rewardId !== rewardId));
  };

  const clearRewardRedemptions = () => {
    setRewardRedemptions([]);
  };

  const totalCount =
    items.reduce((sum, it) => sum + it.quantity, 0) + rewardRedemptions.length;
  const subtotal =
    items.reduce((sum, it) => sum + (it.numericPrice || 0) * it.quantity, 0) +
    rewardRedemptions.reduce((sum, r) => sum + (r.paidExtraPrice || 0), 0);

  return (
    <CartContext.Provider
      value={{
        items,
        addToCart,
        removeFromCart,
        updateQuantity,
        clearCart,
        isCartOpen,
        setIsCartOpen,
        totalCount,
        subtotal,
        toastMessage,
        showToast,
        activePromoCode,
        setActivePromoCode,
        rewardRedemptions,
        addRewardRedemption,
        removeRewardRedemption,
        clearRewardRedemptions,
      }}
    >
      {children}
    </CartContext.Provider>
  );
};

export const useCart = (): CartContextType => {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return ctx;
};

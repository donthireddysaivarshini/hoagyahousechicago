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
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const STORAGE_KEY = "hoagy_house_cart_v1";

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
  };

  const totalCount = items.reduce((sum, it) => sum + it.quantity, 0);
  const subtotal = items.reduce(
    (sum, it) => sum + (it.numericPrice || 0) * it.quantity,
    0
  );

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

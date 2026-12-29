import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  authenticateWithGoogle,
  clearGuestOrderNumbers,
  getCurrentUser,
  loginWithEmailAPI,
  logoutUser,
  registerWithEmailAPI,
} from "../services/api";

export interface SavedAddressItem {
  id: number;
  label: string;
  street_address: string;
  apartment_suite?: string;
  city: string;
  state: string;
  postal_code: string;
  delivery_notes?: string;
  latitude?: number | null;
  longitude?: number | null;
  is_default: boolean;
}

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  phone_number: string;
  avatar_url?: string;
  is_staff?: boolean;
  saved_addresses?: SavedAddressItem[];
  order_count?: number;
  loyalty?: {
    currentBalance: number;
    lifetimeEarned: number;
    lifetimeRedeemed: number;
  } | null;
}

interface AuthContextType {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  loginWithGoogle: (token: string) => Promise<AuthUser>;
  loginWithEmail: (email: string, password: string) => Promise<AuthUser>;
  registerWithEmail: (
    email: string,
    password: string,
    fullName?: string,
    phone?: string
  ) => Promise<AuthUser>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshUser = useCallback(async () => {
    try {
      const res = await getCurrentUser();
      if (res && res.authenticated && res.user) {
        setUser(res.user);
        if (res.user.email && typeof window !== "undefined") {
          localStorage.setItem("hoagy_user_email", res.user.email);
        }
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const loginWithGoogle = async (token: string): Promise<AuthUser> => {
    const res = await authenticateWithGoogle(token);
    if (res?.user) {
      setUser(res.user);
      return res.user;
    }
    throw new Error(res?.error || "Google authentication failed.");
  };

  const loginWithEmail = async (email: string, password: string): Promise<AuthUser> => {
    const res = await loginWithEmailAPI(email, password);
    if (res?.user) {
      setUser(res.user);
      return res.user;
    }
    throw new Error(res?.error || "Invalid email or password.");
  };

  const registerWithEmail = async (
    email: string,
    password: string,
    fullName = "",
    phone = ""
  ): Promise<AuthUser> => {
    const res = await registerWithEmailAPI({
      email,
      password,
      full_name: fullName,
      phone_number: phone,
    });
    if (res?.user) {
      setUser(res.user);
      return res.user;
    }
    throw new Error("Registration failed.");
  };

  const logout = async () => {
    try {
      await logoutUser();
    } catch {
      // Clear client state even if server call fails
    } finally {
      if (typeof window !== "undefined") {
        localStorage.removeItem("hoagy_access_token");
        localStorage.removeItem("hoagy_refresh_token");
        localStorage.removeItem("hoagy_user_email");
        localStorage.removeItem("hoagy_pending_clover_order");
        clearGuestOrderNumbers();
      }
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        loginWithGoogle,
        loginWithEmail,
        registerWithEmail,
        refreshUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
};

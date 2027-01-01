"use client";

import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { authStorage, SESSION_ENDED } from "@/lib/api/auth-storage";
import { deleteLocalDraftsOf } from "@/lib/drafts/local-drafts";
import { forgetAll } from "@/lib/reading/memory";
import type { AuthUser } from "@/lib/api/auth";

type AuthContextValue = {
  user: AuthUser | null;
  token: string | null;
  isLoading: boolean;
  login: (token: string, user: AuthUser) => void;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storedToken = authStorage.getToken();
    if (!storedToken) {
      setIsLoading(false);
      return;
    }
    const storedUser = authStorage.getUserCache<AuthUser>();
    if (storedUser) {
      setToken(storedToken);
      setUser(storedUser);
    } else {
      // Token exists but cached user is missing or corrupted — clear stale token
      // so the user lands on a clean login page rather than a half-broken state.
      authStorage.clear();
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const ended = () => { setToken(null); setUser(null); };
    // A guest tab picks up a sign in made in another tab (the user is saved after the token).
    const elsewhere = (e: StorageEvent) => {
      if (e.key !== "bs.user" || !e.newValue) return;
      const storedToken = authStorage.getToken();
      const storedUser = authStorage.getUserCache<AuthUser>();
      if (!storedToken || !storedUser) return;
      setToken((now) => now ?? storedToken);
      setUser((now) => now ?? storedUser);
    };
    window.addEventListener(SESSION_ENDED, ended);
    window.addEventListener("storage", elsewhere);
    return () => { window.removeEventListener(SESSION_ENDED, ended); window.removeEventListener("storage", elsewhere); };
  }, []);

  const login = (newToken: string, newUser: AuthUser) => {
    authStorage.setToken(newToken);
    authStorage.setUserCache(newUser);
    setToken(newToken);
    setUser(newUser);
  };

  const logout = () => {
    // The next person at this device must not find unsaved texts. An expired session does not come
    // through here: its texts are offered again after the next sign in.
    if (user) void deleteLocalDraftsOf(user._id);
    forgetAll();
    authStorage.clear();
    setToken(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, token, isLoading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

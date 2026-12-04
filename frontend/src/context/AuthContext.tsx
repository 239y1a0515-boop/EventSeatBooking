import React, { createContext, useContext, useEffect, useState } from "react";
import api from "../api/client";
import type { User } from "../types";

type AccountType = "user" | "organiser";

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, accountType?: AccountType) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
    accountType?: AccountType,
  ) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    if (!token) {
      setLoading(false);
      return;
    }
    api
      .get<User>("/auth/me")
      .then((res) => setUser(res.data))
      .catch(() => localStorage.removeItem("access_token"))
      .finally(() => setLoading(false));
  }, []);

  async function login(email: string, password: string, accountType: AccountType = "user") {
    const form = new URLSearchParams();
    form.set("username", email);
    form.set("password", password);
    const loginPath = accountType === "organiser" ? "/auth/organiser/login" : "/auth/login";
    const res = await api.post(loginPath, form, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
    localStorage.setItem("access_token", res.data.access_token);
    const me = await api.get<User>("/auth/me");
    setUser(me.data);
  }

  async function register(
    name: string,
    email: string,
    password: string,
    accountType: AccountType = "user",
  ) {
    const registerPath =
      accountType === "organiser" ? "/auth/organiser/register" : "/auth/register";
    await api.post(registerPath, { name, email, password });
    await login(email, password, accountType);
  }

  function logout() {
    localStorage.removeItem("access_token");
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}

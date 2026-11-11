import { createContext, useContext } from "react";
import type { User } from "./api";

export type Session = { token: string; user: User };
export type Auth = { session: Session | null; setSession: (value: Session) => void; logout: () => void };

export const AuthContext = createContext<Auth | null>(null);

export function useAuth(): Auth {
  const context = useContext(AuthContext);
  if (!context) throw new Error("AuthProvider is required.");
  return context;
}

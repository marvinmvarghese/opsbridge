import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { User } from "./api";

type Session = { token: string; user: User };
type Auth = { session: Session | null; setSession: (value: Session) => void; logout: () => void };
const AuthContext = createContext<Auth | null>(null);
// Browser bearer tokens are intentionally memory-only: this reduces persistence but cannot defend against in-page XSS.
export function AuthProvider({ children }: { children: ReactNode }) { const [session, setSession] = useState<Session | null>(null); const value = useMemo(() => ({ session, setSession, logout: () => setSession(null) }), [session]); return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>; }
export function useAuth() { const context = useContext(AuthContext); if (!context) throw new Error("AuthProvider is required."); return context; }

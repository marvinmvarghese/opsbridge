import { useMemo, useState, type ReactNode } from "react";
import { AuthContext, type Session } from "./auth-context";

// Browser bearer tokens are intentionally memory-only: this reduces persistence but cannot defend against in-page XSS.
export function AuthProvider({ children, initialSession = null }: { children: ReactNode; initialSession?: Session | null }) {
  const [session, setSession] = useState<Session | null>(initialSession);
  const value = useMemo(() => ({ session, setSession, logout: () => setSession(null) }), [session]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

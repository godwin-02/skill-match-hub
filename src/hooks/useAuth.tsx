import { createContext, useContext, useEffect, useState, ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "student" | "company" | "admin";

interface AuthCtx {
  user: User | null;
  session: Session | null;
  role: AppRole | null;
  loading: boolean;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthCtx>({
  user: null, session: null, role: null, loading: true, signOut: async () => {},
});

/**
 * Resolve role with a hard timeout so a slow/unreachable Supabase never
 * blocks the UI forever.
 *
 * Priority:
 *  1. user_roles table (authoritative)
 *  2. user_metadata.role (set at sign-up, works offline)
 *  3. null (after timeout)
 */
const ROLE_TIMEOUT_MS = 4000;

const resolveRole = async (user: User): Promise<AppRole | null> => {
  // Always try metadata first — it's synchronous and works when DB is down
  const metaRole = user.user_metadata?.role as AppRole | undefined;
  const validMeta =
    metaRole === "student" || metaRole === "company" || metaRole === "admin"
      ? metaRole
      : null;

  // Race the DB lookup against a timeout
  const dbRace = Promise.race<AppRole | null>([
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => (data?.role as AppRole) ?? null),
    new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), ROLE_TIMEOUT_MS)
    ),
  ]);

  const dbRole = await dbRace;
  // DB wins if it answered; fall back to metadata
  return dbRole ?? validMeta;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    // ── 1. Subscribe to future auth-state changes ──────────────────────────
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, sess) => {
        if (!mounted) return;
        setSession(sess);
        setUser(sess?.user ?? null);

        if (sess?.user) {
          setLoading(true);
          const r = await resolveRole(sess.user);
          if (mounted) {
            setRole(r);
            setLoading(false);
          }
        } else {
          setRole(null);
          setLoading(false);
        }
      }
    );

    // ── 2. Hydrate from existing session on mount ──────────────────────────
    // Also wrap in a hard cap so a completely dead network doesn't spin forever
    const MAX_INIT_MS = 6000;
    const initTimer = setTimeout(() => {
      if (mounted) setLoading(false); // give up waiting — show UI anyway
    }, MAX_INIT_MS);

    supabase.auth.getSession().then(async ({ data: { session: sess } }) => {
      if (!mounted) return;
      clearTimeout(initTimer);
      setSession(sess);
      setUser(sess?.user ?? null);

      if (sess?.user) {
        const r = await resolveRole(sess.user);
        if (mounted) setRole(r);
      }
      if (mounted) setLoading(false);
    });

    return () => {
      mounted = false;
      clearTimeout(initTimer);
      subscription.unsubscribe();
    };
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setRole(null);
    setUser(null);
    setSession(null);
  };

  return (
    <Ctx.Provider value={{ user, session, role, loading, signOut }}>
      {children}
    </Ctx.Provider>
  );
};

export const useAuth = () => useContext(Ctx);

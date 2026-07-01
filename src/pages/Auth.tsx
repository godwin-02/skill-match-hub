import { useEffect, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { GraduationCap, Building2, Loader2, AlertTriangle, WifiOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";

const signupSchema = z.object({
  full_name: z.string().trim().min(1, "Required").max(100),
  email: z.string().trim().email("Invalid email").max(255),
  password: z.string().min(6, "Min 6 characters").max(72),
});
const loginSchema = z.object({
  email: z.string().trim().email("Invalid email").max(255),
  password: z.string().min(1, "Required").max(72),
});

// ── Connectivity check ────────────────────────────────────────────────────────
type ConnStatus = "checking" | "ok" | "error";

const useSupabaseConnectivity = () => {
  const [status, setStatus] = useState<ConnStatus>("checking");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const check = async () => {
      try {
        // A lightweight health ping — just hitting the auth endpoint
        const url = `${import.meta.env.VITE_SUPABASE_URL}/auth/v1/health`;
        const res = await fetch(url, {
          headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok || res.status === 401 || res.status === 405) {
          // 401/405 still means the server is reachable
          setStatus("ok");
        } else {
          setStatus("error");
          setErrorMsg(`Server returned ${res.status}`);
        }
      } catch (err: any) {
        setStatus("error");
        const isOffline = err?.message?.includes("ERR_NAME_NOT_RESOLVED")
          || err?.message?.includes("Failed to fetch")
          || err?.name === "AbortError"
          || err?.name === "TimeoutError";
        setErrorMsg(
          isOffline
            ? "Cannot reach Supabase. The project may be paused — go to supabase.com/dashboard and restore it."
            : err?.message ?? "Unknown connectivity error"
        );
      }
    };
    check();
  }, []);

  return { status, errorMsg };
};

// ── Component ─────────────────────────────────────────────────────────────────
const Auth = () => {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { user, role, loading: authLoading } = useAuth();
  const { status: connStatus, errorMsg: connError } = useSupabaseConnectivity();

  const mode = params.get("mode") === "signup" ? "signup" : "login";
  const initialRole = (params.get("role") === "company" ? "company" : "student") as "student" | "company";

  const [pickedRole, setPickedRole] = useState<"student" | "company">(initialRole);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  // Redirect if already logged in
  useEffect(() => {
    if (!authLoading && user) {
      const destination = (role ?? pickedRole) === "company" ? "/company" : "/student";
      nav(destination, { replace: true });
    }
  }, [user, role, authLoading, nav, pickedRole]);

  const switchMode = (next: "signup" | "login") => {
    const np = new URLSearchParams(params);
    np.set("mode", next);
    setParams(np, { replace: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connStatus === "error") {
      toast({
        title: "Server unreachable",
        description: connError || "Check your Supabase project status.",
        variant: "destructive",
      });
      return;
    }

    setLoading(true);
    try {
      if (mode === "signup") {
        const parsed = signupSchema.safeParse({ full_name: name, email, password });
        if (!parsed.success) {
          toast({
            title: "Check your details",
            description: parsed.error.issues[0].message,
            variant: "destructive",
          });
          return;
        }
        const { data: signUpData, error } = await supabase.auth.signUp({
          email: parsed.data.email,
          password: parsed.data.password,
          options: {
            emailRedirectTo: `${window.location.origin}/`,
            data: {
              full_name: parsed.data.full_name,
              role: pickedRole,
              company_name: pickedRole === "company" ? parsed.data.full_name : undefined,
            },
          },
        });
        if (error) throw error;
        if (!signUpData.session) {
          toast({
            title: "Check your email 📬",
            description: "We sent a confirmation link. Click it to activate your account, then sign in.",
          });
          return;
        }
        toast({ title: "Welcome to SkillSync 🎉", description: "Your account is ready." });
      } else {
        const parsed = loginSchema.safeParse({ email, password });
        if (!parsed.success) {
          toast({
            title: "Check your details",
            description: parsed.error.issues[0].message,
            variant: "destructive",
          });
          return;
        }
        const { error } = await supabase.auth.signInWithPassword({
          email: parsed.data.email,
          password: parsed.data.password,
        });
        if (error) throw error;
      }
    } catch (err: any) {
      const isNetwork =
        err.message?.toLowerCase().includes("failed to fetch") ||
        err.message?.toLowerCase().includes("err_name_not_resolved") ||
        err.message?.toLowerCase().includes("network");
      const isNotConfirmed = err.message?.toLowerCase().includes("email not confirmed");
      const isInvalid = err.message?.toLowerCase().includes("invalid login credentials");

      toast({
        title: "Couldn't sign you in",
        description: isNetwork
          ? "Server is unreachable. Visit supabase.com/dashboard and make sure your project is active."
          : isNotConfirmed
          ? "Please confirm your email first. Check your inbox for the confirmation link."
          : isInvalid
          ? "Wrong email or password. Please try again."
          : (err.message ?? "Something went wrong"),
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Nav */}
      <header className="container py-5">
        <Link to="/">
          <Logo size={36} />
        </Link>
      </header>

      {/* Connectivity warning banner */}
      {connStatus === "checking" && (
        <div className="container mb-2">
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-muted text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            Checking server connection…
          </div>
        </div>
      )}
      {connStatus === "error" && (
        <div className="container mb-2">
          <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
            <WifiOff className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold">Server unreachable. </span>
              {connError}
              <a
                href="https://supabase.com/dashboard"
                target="_blank"
                rel="noopener noreferrer"
                className="ml-1.5 underline font-medium"
              >
                Open Dashboard →
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Auth card */}
      <div className="flex-1 flex items-center justify-center p-4">
        <Card className="w-full max-w-md p-8 shadow-lift glass-card">
          <h1 className="font-display text-3xl font-bold mb-1">
            {mode === "signup" ? "Create your account" : "Welcome back"}
          </h1>
          <p className="text-sm text-muted-foreground mb-6">
            {mode === "signup" ? "Join SkillSync in seconds." : "Sign in to continue."}
          </p>

          {/* Role picker (signup only) */}
          {mode === "signup" && (
            <div className="grid grid-cols-2 gap-2 mb-5 p-1 rounded-xl bg-secondary">
              {([
                { v: "student", icon: GraduationCap, label: "Student" },
                { v: "company", icon: Building2,     label: "Company" },
              ] as const).map(({ v, icon: Icon, label }) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setPickedRole(v)}
                  className={cn(
                    "flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-smooth",
                    pickedRole === v
                      ? "bg-card shadow-sm text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>
          )}

          {/* Form */}
          <form onSubmit={submit} className="space-y-4">
            {mode === "signup" && (
              <div className="space-y-1.5">
                <Label htmlFor="name">
                  {pickedRole === "company" ? "Company name" : "Full name"}
                </Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  maxLength={100}
                  placeholder={pickedRole === "company" ? "Acme Corp" : "Jane Smith"}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                maxLength={255}
                placeholder="you@example.com"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                maxLength={72}
                placeholder="••••••••"
              />
              {mode === "signup" && (
                <p className="text-xs text-muted-foreground">Minimum 6 characters</p>
              )}
            </div>

            {connStatus === "error" && (
              <div className="flex items-center gap-2 text-xs text-destructive bg-destructive/5 rounded-lg px-3 py-2">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Fix the server connection above before signing in.
              </div>
            )}

            <Button
              type="submit"
              disabled={loading || connStatus === "checking"}
              className="w-full gradient-primary text-primary-foreground border-0 h-11 shadow-soft hover:shadow-glow transition-smooth"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : connStatus === "checking" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Connecting…
                </>
              ) : mode === "signup" ? (
                "Create account"
              ) : (
                "Sign in"
              )}
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground mt-6">
            {mode === "signup" ? "Already have an account?" : "New to SkillSync?"}{" "}
            <button
              onClick={() => switchMode(mode === "signup" ? "login" : "signup")}
              className="text-primary font-medium hover:underline"
            >
              {mode === "signup" ? "Sign in" : "Create one"}
            </button>
          </p>
        </Card>
      </div>
    </div>
  );
};

export default Auth;

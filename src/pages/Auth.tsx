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
import {
  GraduationCap, Building2, Loader2, AlertTriangle,
  WifiOff, Eye, EyeOff, CheckCircle2, XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";
import { Progress } from "@/components/ui/progress";

/* ── Schemas ─────────────────────────────────────────────────── */
const signupSchema = z.object({
  full_name: z.string().trim().min(1, "Name is required").max(100),
  email: z.string().trim().email("Please enter a valid email address").max(255),
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
});
const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(255),
  password: z.string().min(1, "Password is required").max(72),
});
const forgotSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(255),
});
const resetSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters").max(72),
  confirm: z.string().min(1, "Please confirm your password"),
});

/* ── Password strength ───────────────────────────────────────── */
type StrengthLevel = "Weak" | "Fair" | "Strong" | "Very Strong";

function getPasswordStrength(pw: string): { level: StrengthLevel; score: number; color: string } {
  if (!pw) return { level: "Weak", score: 0, color: "bg-destructive" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  if (score <= 2) return { level: "Weak", score: 25, color: "bg-destructive" };
  if (score <= 3) return { level: "Fair", score: 50, color: "bg-amber-500" };
  if (score <= 4) return { level: "Strong", score: 75, color: "bg-blue-500" };
  return { level: "Very Strong", score: 100, color: "bg-green-500" };
}

/* ── Connectivity check ──────────────────────────────────────── */
type ConnStatus = "checking" | "ok" | "error";

const useSupabaseConnectivity = () => {
  const [status, setStatus] = useState<ConnStatus>("checking");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const check = async () => {
      try {
        const url = `${import.meta.env.VITE_SUPABASE_URL}/auth/v1/health`;
        const res = await fetch(url, {
          headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
          signal: AbortSignal.timeout(6000),
        });
        if (res.ok || res.status === 401 || res.status === 405) {
          setStatus("ok");
        } else {
          setStatus("error");
          setErrorMsg(`Server returned ${res.status}`);
        }
      } catch (err: any) {
        setStatus("error");
        setErrorMsg(
          err?.message?.includes("ERR_NAME_NOT_RESOLVED") ||
          err?.message?.includes("Failed to fetch") ||
          err?.name === "AbortError" ||
          err?.name === "TimeoutError"
            ? "Cannot reach Supabase. The project may be paused — go to supabase.com/dashboard and restore it."
            : (err?.message ?? "Unknown connectivity error")
        );
      }
    };
    check();
  }, []);

  return { status, errorMsg };
};

/* ── Validation requirement row ──────────────────────────────── */
const Req = ({ ok, label }: { ok: boolean; label: string }) => (
  <div className={cn("flex items-center gap-1.5 text-xs", ok ? "text-green-600" : "text-muted-foreground")}>
    {ok ? <CheckCircle2 className="h-3 w-3 shrink-0" /> : <XCircle className="h-3 w-3 shrink-0 opacity-50" />}
    {label}
  </div>
);

/* ── Main component ──────────────────────────────────────────── */
const Auth = () => {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const { user, role, loading: authLoading } = useAuth();
  const { status: connStatus, errorMsg: connError } = useSupabaseConnectivity();

  const rawMode = params.get("mode") ?? "login";
  const mode: "signup" | "login" | "forgot" | "reset" =
    rawMode === "signup" ? "signup"
    : rawMode === "forgot" ? "forgot"
    : rawMode === "reset-password" ? "reset"
    : "login";

  const initialRole = (params.get("role") === "company" ? "company" : "student") as "student" | "company";

  const [pickedRole, setPickedRole] = useState<"student" | "company">(initialRole);
  const [name, setName]             = useState("");
  const [email, setEmail]           = useState("");
  const [password, setPassword]     = useState("");
  const [confirm, setConfirm]       = useState("");
  const [showPw, setShowPw]         = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading]       = useState(false);
  const [forgotSent, setForgotSent] = useState(false);

  // Field-level errors
  const [nameErr, setNameErr]   = useState("");
  const [emailErr, setEmailErr] = useState("");
  const [pwErr, setPwErr]       = useState("");
  const [confirmErr, setConfirmErr] = useState("");

  const strength = getPasswordStrength(password);

  // Redirect if already logged in — admin → /admin/dashboard, company → /company, student → /student
  useEffect(() => {
    if (!authLoading && user && mode !== "reset") {
      const resolvedRole = role ?? pickedRole;
      const destination =
        resolvedRole === "admin" ? "/admin/dashboard" :
        resolvedRole === "company" ? "/company" :
        "/student";
      nav(destination, { replace: true });
    }
  }, [user, role, authLoading, nav, pickedRole, mode]);

  const switchMode = (next: string) => {
    const np = new URLSearchParams(params);
    np.set("mode", next);
    setParams(np, { replace: true });
    // Reset errors
    setNameErr(""); setEmailErr(""); setPwErr(""); setConfirmErr("");
    setForgotSent(false);
  };

  /* ── Real-time validation ── */
  const validateEmail = (val: string) => {
    if (!val) { setEmailErr(""); return; }
    const r = z.string().email().safeParse(val);
    setEmailErr(r.success ? "" : "Please enter a valid email address");
  };
  const validateName = (val: string) => {
    setNameErr(val.trim() ? "" : "Name is required");
  };
  const validateConfirm = (val: string) => {
    setConfirmErr(val === password ? "" : "Passwords do not match");
  };

  /* ── Submit handlers ── */
  const submitSignup = async () => {
    // Validate all requirements before submitting
    const pwOk = password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password);
    if (!pwOk) {
      setPwErr("Password must have 8+ chars, uppercase, lowercase, number, and special character.");
      return;
    }
    if (password !== confirm) {
      setConfirmErr("Passwords do not match");
      return;
    }
    const parsed = signupSchema.safeParse({ full_name: name, email, password });
    if (!parsed.success) {
      const msg = parsed.error.issues[0].message;
      toast({ title: "Check your details", description: msg, variant: "destructive" });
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
  };

  const submitLogin = async () => {
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      toast({ title: "Check your details", description: parsed.error.issues[0].message, variant: "destructive" });
      return;
    }
    const { error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email,
      password: parsed.data.password,
    });
    if (error) throw error;
  };

  const submitForgot = async () => {
    const parsed = forgotSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailErr("Please enter a valid email address");
      return;
    }
    await supabase.auth.resetPasswordForEmail(parsed.data.email, {
      redirectTo: `${window.location.origin}/auth?mode=reset-password`,
    });
    setForgotSent(true);
  };

  const submitReset = async () => {
    if (password !== confirm) {
      setConfirmErr("Passwords do not match");
      return;
    }
    const parsed = resetSchema.safeParse({ password, confirm });
    if (!parsed.success) {
      setPwErr(parsed.error.issues[0].message);
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (error) throw error;
    toast({ title: "Password updated ✓", description: "Please sign in with your new password." });
    nav("/auth?mode=login", { replace: true });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (connStatus === "error" && mode !== "forgot" && mode !== "reset") {
      toast({ title: "Server unreachable", description: connError || "Check your Supabase project status.", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      if (mode === "signup") await submitSignup();
      else if (mode === "login") await submitLogin();
      else if (mode === "forgot") await submitForgot();
      else if (mode === "reset") await submitReset();
    } catch (err: any) {
      const msg = err.message ?? "";
      const friendly =
        msg.toLowerCase().includes("failed to fetch") || msg.toLowerCase().includes("network")
          ? "Server is unreachable. Visit supabase.com/dashboard and make sure your project is active."
          : msg.toLowerCase().includes("email not confirmed")
          ? "Please confirm your email first. Check your inbox for the confirmation link."
          : msg.toLowerCase().includes("invalid login credentials")
          ? "Wrong email or password. Please try again."
          : msg || "Something went wrong";
      toast({ title: "Error", description: friendly, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  /* ── Render ── */
  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Nav */}
      <header className="container py-5">
        <Link to="/"><Logo size={36} /></Link>
      </header>

      {/* Connectivity banner */}
      {connStatus === "checking" && mode !== "reset" && (
        <div className="container mb-2">
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-muted text-muted-foreground text-sm">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            Checking server connection…
          </div>
        </div>
      )}
      {connStatus === "error" && mode !== "reset" && (
        <div className="container mb-2">
          <div className="flex items-start gap-3 px-4 py-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-sm">
            <WifiOff className="h-4 w-4 mt-0.5 shrink-0" />
            <div>
              <span className="font-semibold">Server unreachable. </span>
              {connError}
              <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="ml-1.5 underline font-medium">
                Open Dashboard →
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Card */}
      <div className="flex-1 flex items-center justify-center p-4">
        <Card className="w-full max-w-md p-8 shadow-lift glass-card">

          {/* ── Forgot password ── */}
          {mode === "forgot" && (
            <>
              <h1 className="font-display text-2xl font-bold mb-1">Reset your password</h1>
              <p className="text-sm text-muted-foreground mb-6">
                Enter your email and we'll send a reset link.
              </p>
              {forgotSent ? (
                <div className="rounded-lg bg-green-50 border border-green-200 text-green-700 px-4 py-4 text-sm text-center space-y-2">
                  <CheckCircle2 className="h-8 w-8 mx-auto text-green-500" />
                  <div className="font-semibold">Check your email</div>
                  <div>We sent a password reset link to <strong>{email}</strong>.</div>
                  <Button variant="outline" size="sm" className="mt-2" onClick={() => setForgotSent(false)}>
                    Send again
                  </Button>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email address</Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => { setEmail(e.target.value); setEmailErr(""); }}
                      onBlur={(e) => validateEmail(e.target.value)}
                      placeholder="you@example.com"
                      required
                    />
                    {emailErr && <p className="text-xs text-destructive">{emailErr}</p>}
                  </div>
                  <Button type="submit" disabled={loading} className="w-full gradient-primary text-primary-foreground border-0 h-11">
                    {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send reset link"}
                  </Button>
                </form>
              )}
              <p className="text-center text-sm text-muted-foreground mt-6">
                <button onClick={() => switchMode("login")} className="text-primary font-medium hover:underline">
                  Back to sign in
                </button>
              </p>
            </>
          )}

          {/* ── Reset password ── */}
          {mode === "reset" && (
            <>
              <h1 className="font-display text-2xl font-bold mb-1">Set new password</h1>
              <p className="text-sm text-muted-foreground mb-6">Choose a strong password for your account.</p>
              <form onSubmit={submit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="password">New password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPw ? "text" : "password"}
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setPwErr(""); }}
                      placeholder="••••••••"
                      required
                      className="pr-10"
                    />
                    <button type="button" onClick={() => setShowPw(!showPw)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label={showPw ? "Hide password" : "Show password"}>
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {password && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Strength</span>
                        <span className={cn("font-medium", strength.level === "Weak" && "text-destructive", strength.level === "Fair" && "text-amber-500", strength.level === "Strong" && "text-blue-500", strength.level === "Very Strong" && "text-green-600")}>
                          {strength.level}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                        <div className={cn("h-full rounded-full transition-all duration-300", strength.color)} style={{ width: `${strength.score}%` }} />
                      </div>
                    </div>
                  )}
                  {pwErr && <p className="text-xs text-destructive">{pwErr}</p>}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="confirm">Confirm password</Label>
                  <div className="relative">
                    <Input
                      id="confirm"
                      type={showConfirm ? "text" : "password"}
                      value={confirm}
                      onChange={(e) => { setConfirm(e.target.value); validateConfirm(e.target.value); }}
                      placeholder="••••••••"
                      required
                      className="pr-10"
                    />
                    <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground" aria-label={showConfirm ? "Hide password" : "Show password"}>
                      {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {confirmErr && <p className="text-xs text-destructive">{confirmErr}</p>}
                </div>
                <Button type="submit" disabled={loading} className="w-full gradient-primary text-primary-foreground border-0 h-11">
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update password"}
                </Button>
              </form>
            </>
          )}

          {/* ── Login / Signup ── */}
          {(mode === "login" || mode === "signup") && (
            <>
              <h1 className="font-display text-3xl font-bold mb-1">
                {mode === "signup" ? "Create your account" : "Welcome back"}
              </h1>
              <p className="text-sm text-muted-foreground mb-6">
                {mode === "signup" ? "Join SkillSync in seconds." : "Sign in to continue."}
              </p>

              {/* Role picker */}
              {mode === "signup" && (
                <div className="grid grid-cols-2 gap-2 mb-5 p-1 rounded-xl bg-secondary">
                  {([
                    { v: "student", icon: GraduationCap, label: "Candidate" },
                    { v: "company", icon: Building2, label: "Recruiter" },
                  ] as const).map(({ v, icon: Icon, label }) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setPickedRole(v)}
                      className={cn(
                        "flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-smooth",
                        pickedRole === v ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <Icon className="h-4 w-4" /> {label}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={submit} className="space-y-4">
                {/* Full name */}
                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="name">{pickedRole === "company" ? "Company name" : "Full name"}</Label>
                    <Input
                      id="name"
                      value={name}
                      onChange={(e) => { setName(e.target.value); setNameErr(""); }}
                      onBlur={(e) => validateName(e.target.value)}
                      required
                      maxLength={100}
                      placeholder={pickedRole === "company" ? "Acme Corp" : "Jane Smith"}
                    />
                    {nameErr && <p className="text-xs text-destructive">{nameErr}</p>}
                  </div>
                )}

                {/* Email */}
                <div className="space-y-1.5">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setEmailErr(""); }}
                    onBlur={(e) => validateEmail(e.target.value)}
                    required
                    maxLength={255}
                    placeholder="you@example.com"
                    style={{ fontSize: "16px" }}
                  />
                  {emailErr && <p className="text-xs text-destructive">{emailErr}</p>}
                </div>

                {/* Password */}
                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPw ? "text" : "password"}
                      value={password}
                      onChange={(e) => { setPassword(e.target.value); setPwErr(""); }}
                      required
                      maxLength={72}
                      placeholder="••••••••"
                      className="pr-10"
                      style={{ fontSize: "16px" }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPw(!showPw)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      aria-label={showPw ? "Hide password" : "Show password"}
                    >
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>

                  {/* Strength meter — signup only */}
                  {mode === "signup" && password.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-muted-foreground">Password strength</span>
                        <span className={cn("font-semibold",
                          strength.level === "Weak" && "text-destructive",
                          strength.level === "Fair" && "text-amber-500",
                          strength.level === "Strong" && "text-blue-500",
                          strength.level === "Very Strong" && "text-green-600",
                        )}>
                          {strength.level}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                        <div
                          className={cn("h-full rounded-full transition-all duration-300", strength.color)}
                          style={{ width: `${strength.score}%` }}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 pt-0.5">
                        <Req ok={password.length >= 8} label="8+ characters" />
                        <Req ok={/[A-Z]/.test(password)} label="Uppercase letter" />
                        <Req ok={/[a-z]/.test(password)} label="Lowercase letter" />
                        <Req ok={/[0-9]/.test(password)} label="Number" />
                        <Req ok={/[^A-Za-z0-9]/.test(password)} label="Special character" />
                      </div>
                      {strength.level === "Weak" && (
                        <p className="text-xs text-amber-600">Consider using 8+ characters with mixed case, numbers, and symbols.</p>
                      )}
                    </div>
                  )}
                  {pwErr && <p className="text-xs text-destructive">{pwErr}</p>}
                </div>

                {/* Confirm password — signup only */}
                {mode === "signup" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="confirm">Confirm password</Label>
                    <div className="relative">
                      <Input
                        id="confirm"
                        type={showConfirm ? "text" : "password"}
                        value={confirm}
                        onChange={(e) => { setConfirm(e.target.value); validateConfirm(e.target.value); }}
                        required
                        maxLength={72}
                        placeholder="••••••••"
                        className="pr-10"
                        style={{ fontSize: "16px" }}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm(!showConfirm)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      >
                        {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    {confirmErr && <p className="text-xs text-destructive">{confirmErr}</p>}
                    {confirm && !confirmErr && <p className="text-xs text-green-600 flex items-center gap-1"><CheckCircle2 className="h-3 w-3"/>Passwords match</p>}
                  </div>
                )}

                {/* Remember me (login) */}
                {mode === "login" && (
                  <div className="flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                      Remember me
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode("forgot")}
                      className="text-sm text-primary hover:underline font-medium"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}

                {connStatus === "error" && (
                  <div className="flex items-center gap-2 text-xs text-destructive bg-destructive/5 rounded-lg px-3 py-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Fix the server connection above before signing in.
                  </div>
                )}

                <Button
                  type="submit"
                  disabled={loading || connStatus === "checking" || (mode === "signup" && (
                    !name.trim() || !email || password.length < 8 ||
                    !/[A-Z]/.test(password) || !/[a-z]/.test(password) ||
                    !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password) ||
                    password !== confirm || !!confirmErr
                  ))}
                  className="w-full gradient-primary text-primary-foreground border-0 h-11 shadow-soft hover:shadow-glow transition-smooth"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : connStatus === "checking" ? (
                    <><Loader2 className="h-4 w-4 animate-spin mr-2" />Connecting…</>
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
            </>
          )}
        </Card>
      </div>
    </div>
  );
};

export default Auth;

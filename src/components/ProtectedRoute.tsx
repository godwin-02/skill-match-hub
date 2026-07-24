import { Navigate, useLocation } from "react-router-dom";
import { useAuth, type AppRole } from "@/hooks/useAuth";
import { Loader2, WifiOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

interface Props {
  children: React.ReactNode;
  requireRole?: AppRole;
}

const LOADING_TIMEOUT_MS = 7000;

export const ProtectedRoute = ({ children, requireRole }: Props) => {
  const { user, role, loading } = useAuth();
  const location = useLocation();
  const [timedOut, setTimedOut] = useState(false);

  // If still loading after LOADING_TIMEOUT_MS, show a helpful error instead
  // of spinning forever (happens when Supabase project is paused/unreachable)
  useEffect(() => {
    if (!loading) {
      setTimedOut(false);
      return;
    }
    const t = setTimeout(() => setTimedOut(true), LOADING_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [loading]);

  if (loading && !timedOut) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (timedOut && loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <WifiOff className="h-10 w-10 text-muted-foreground" />
        <div>
          <p className="font-semibold text-lg mb-1">Can't reach the server</p>
          <p className="text-sm text-muted-foreground max-w-sm">
            The Supabase project may be paused. Visit{" "}
            <a
              href="https://supabase.com/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline"
            >
              supabase.com/dashboard
            </a>{" "}
            to restore it, then refresh this page.
          </p>
        </div>
        <Button variant="outline" onClick={() => window.location.reload()}>
          Retry
        </Button>
      </div>
    );
  }

  // Not logged in → send to auth
  if (!user) return <Navigate to="/auth" state={{ from: location }} replace />;

  // Role mismatch — only redirect when we actually know the role
  if (requireRole && role !== null && role !== requireRole) {
    // Admin can see the admin panel; redirect everything else to admin dashboard
    if (role === "admin") return <Navigate to="/admin/dashboard" replace />;
    return <Navigate to={role === "company" ? "/company" : "/student"} replace />;
  }

  return <>{children}</>;
};

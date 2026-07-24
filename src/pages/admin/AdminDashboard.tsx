import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Shield, Users, Building2, Briefcase, FileText,
  BadgeCheck, MessageSquare, Bell, BarChart2,
  Settings, ChevronRight, Clock, TrendingUp,
  AlertTriangle,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface Stats {
  totalUsers: number;
  students: number;
  companies: number;
  activeJobs: number;
  totalApplications: number;
  pendingVerifications: number;
  totalMessages: number;
  unreadNotifications: number;
}

interface RecentActivity {
  id: string;
  type: string;
  title: string;
  body: string | null;
  created_at: string;
}

const AdminDashboard = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<Stats>({
    totalUsers: 0,
    students: 0,
    companies: 0,
    activeJobs: 0,
    totalApplications: 0,
    pendingVerifications: 0,
    totalMessages: 0,
    unreadNotifications: 0,
  });
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const [
        { count: totalUsers },
        { count: students },
        { count: companies },
        { count: activeJobs },
        { count: totalApplications },
        { count: pendingVerifications },
        { count: totalMessages },
        { data: activity },
      ] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "student"),
        supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "company"),
        supabase.from("jobs").select("id", { count: "exact", head: true }).eq("is_open", true),
        supabase.from("applications").select("id", { count: "exact", head: true }),
        supabase.from("company_verification_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        supabase.from("messages").select("id", { count: "exact", head: true }),
        supabase.from("notifications").select("id, type, title, body, created_at").order("created_at", { ascending: false }).limit(8),
      ]);

      setStats({
        totalUsers: totalUsers ?? 0,
        students: students ?? 0,
        companies: companies ?? 0,
        activeJobs: activeJobs ?? 0,
        totalApplications: totalApplications ?? 0,
        pendingVerifications: pendingVerifications ?? 0,
        totalMessages: totalMessages ?? 0,
        unreadNotifications: 0,
      });

      setRecentActivity((activity ?? []) as RecentActivity[]);
      setLoading(false);
    };
    load();
  }, []);

  const statCards = [
    { label: "Total Users",           value: stats.totalUsers,           icon: Users,       color: "text-blue-600 bg-blue-50 dark:bg-blue-950 dark:text-blue-300",       href: "/admin/users" },
    { label: "Candidates",            value: stats.students,             icon: Users,       color: "text-green-600 bg-green-50 dark:bg-green-950 dark:text-green-300",    href: "/admin/users" },
    { label: "Recruiters",            value: stats.companies,            icon: Building2,   color: "text-violet-600 bg-violet-50 dark:bg-violet-950 dark:text-violet-300", href: "/admin/companies" },
    { label: "Active Jobs",           value: stats.activeJobs,           icon: Briefcase,   color: "text-amber-600 bg-amber-50 dark:bg-amber-950 dark:text-amber-300",    href: "/admin/jobs" },
    { label: "Applications",          value: stats.totalApplications,    icon: FileText,    color: "text-primary bg-primary/10",                                           href: "/admin/jobs" },
    { label: "Pending Verifications", value: stats.pendingVerifications, icon: BadgeCheck,  color: "text-destructive bg-destructive/10",                                   href: "/admin/companies" },
    { label: "Total Messages",        value: stats.totalMessages,        icon: MessageSquare, color: "text-cyan-600 bg-cyan-50 dark:bg-cyan-950 dark:text-cyan-300",      href: "/admin/messages" },
  ];

  const managementLinks = [
    { to: "/admin/users",         icon: Users,        label: "User Management",     desc: "View, search, and manage all platform users" },
    { to: "/admin/companies",     icon: Building2,    label: "Company Approvals",   desc: "Review and approve company verification requests" },
    { to: "/admin/jobs",          icon: Briefcase,    label: "Job Management",      desc: "Monitor, open, close, and remove job listings" },
    { to: "/admin/analytics",     icon: BarChart2,    label: "Platform Analytics",  desc: "Growth metrics, application funnels, engagement" },
    { to: "/admin/messages",      icon: MessageSquare, label: "Message Moderation", desc: "Review and moderate platform messages" },
    { to: "/admin/notifications", icon: Bell,         label: "Notifications",       desc: "Broadcast announcements to all users" },
    { to: "/admin/settings",      icon: Settings,     label: "Settings",            desc: "Platform configuration and admin settings" },
  ];

  return (
    <AppShell>
      <div className="space-y-8">
        {/* Header */}
        <div className="flex items-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center shrink-0">
            <Shield className="h-7 w-7 text-primary" />
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold">Admin Dashboard</h1>
            <p className="text-muted-foreground text-sm mt-0.5">
              Signed in as <span className="font-medium text-foreground">{user?.email}</span>
              <Badge className="ml-2 bg-primary/10 text-primary border-primary/30 text-[10px]">
                <Shield className="h-2.5 w-2.5 mr-1" />ADMIN
              </Badge>
            </p>
          </div>
        </div>

        {/* Pending verification alert */}
        {stats.pendingVerifications > 0 && (
          <Card className="p-4 border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800">
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-200">
                  {stats.pendingVerifications} company verification{stats.pendingVerifications > 1 ? "s" : ""} awaiting review
                </p>
                <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                  Review and approve or reject pending company verification requests.
                </p>
              </div>
              <Button asChild size="sm" variant="outline" className="shrink-0 border-amber-300 text-amber-800 hover:bg-amber-100 dark:text-amber-200 dark:border-amber-700 dark:hover:bg-amber-900/40">
                <Link to="/admin/companies">
                  Review <ChevronRight className="h-3.5 w-3.5 ml-1" />
                </Link>
              </Button>
            </div>
          </Card>
        )}

        {/* Stats grid */}
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Platform Overview</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {statCards.map(({ label, value, icon: Icon, color, href }) => (
              <Link key={label} to={href}>
                <Card className="p-4 hover:shadow-soft hover:border-primary/30 transition-smooth cursor-pointer group">
                  <div className="flex items-start gap-3">
                    <div className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display text-2xl font-bold leading-tight">{loading ? "—" : value.toLocaleString()}</div>
                      <div className="text-xs text-muted-foreground mt-0.5 truncate">{label}</div>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </div>

        {/* Management grid */}
        <div>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Management</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {managementLinks.map(({ to, icon: Icon, label, desc }) => (
              <Link key={to} to={to}>
                <Card className="p-5 hover:shadow-soft hover:border-primary/30 transition-smooth cursor-pointer group h-full">
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0 group-hover:bg-primary group-hover:text-primary-foreground transition-smooth">
                      <Icon className="h-5 w-5 text-primary group-hover:text-primary-foreground transition-smooth" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-sm flex items-center gap-1.5">
                        {label}
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground group-hover:translate-x-0.5 transition-transform" />
                      </div>
                      <div className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{desc}</div>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        </div>

        {/* Recent activity */}
        {recentActivity.length > 0 && (
          <div>
            <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-3">Recent Activity</h2>
            <Card className="divide-y divide-border">
              {recentActivity.map((a) => (
                <div key={a.id} className="px-4 py-3 flex items-start gap-3">
                  <div className="h-8 w-8 rounded-lg bg-muted flex items-center justify-center shrink-0 mt-0.5">
                    <TrendingUp className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{a.title}</p>
                    {a.body && <p className="text-xs text-muted-foreground truncate">{a.body}</p>}
                  </div>
                  <span className="text-[10px] text-muted-foreground whitespace-nowrap mt-0.5 flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatDistanceToNow(new Date(a.created_at), { addSuffix: true })}
                  </span>
                </div>
              ))}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
};

export default AdminDashboard;

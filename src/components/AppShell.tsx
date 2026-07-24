import { Link, NavLink, useNavigate } from "react-router-dom";
import { ReactNode } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard, Briefcase, FileText, User, Building2,
  PlusCircle, LogOut, Menu, Bookmark, BarChart3, Shield, MessagesSquare, Users,
  BadgeCheck, Bell, Settings, BarChart2,
} from "lucide-react";
import {
  Sheet, SheetContent, SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { NotificationsBell } from "@/components/NotificationsBell";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";
import { GlobalSearch } from "@/components/GlobalSearch";

interface NavItem { to: string; label: string; icon: typeof LayoutDashboard; end?: boolean; }

const studentNav: NavItem[] = [
  { to: "/student",       label: "Dashboard",       icon: LayoutDashboard, end: true },
  { to: "/jobs",          label: "Browse jobs",      icon: Briefcase,       end: true },
  { to: "/saved",         label: "Saved jobs",       icon: Bookmark,        end: true },
  { to: "/applications",  label: "My applications",  icon: FileText,        end: true },
  { to: "/messages",      label: "Messages",         icon: MessagesSquare,  end: false },
  { to: "/profile",       label: "My profile",       icon: User,            end: true },
];
const companyNav: NavItem[] = [
  { to: "/company",             label: "Dashboard",      icon: LayoutDashboard, end: true },
  { to: "/company/jobs",        label: "Manage jobs",    icon: Briefcase,       end: true },
  { to: "/company/jobs/new",    label: "Post a job",     icon: PlusCircle,      end: true },
  { to: "/company/applicants",  label: "All Applicants", icon: Users,           end: true },
  { to: "/messages",            label: "Messages",       icon: MessagesSquare,  end: false },
  { to: "/company/analytics",   label: "Analytics",      icon: BarChart3,       end: true },
  { to: "/company/profile",     label: "Company profile",icon: Building2,       end: true },
];
const adminNav: NavItem[] = [
  { to: "/admin/dashboard",     label: "Dashboard",      icon: LayoutDashboard, end: true },
  { to: "/admin/users",         label: "Users",          icon: Users,           end: true },
  { to: "/admin/companies",     label: "Companies",      icon: Building2,       end: true },
  { to: "/admin/jobs",          label: "Jobs",           icon: Briefcase,       end: true },
  { to: "/admin/analytics",     label: "Analytics",      icon: BarChart2,       end: true },
  { to: "/admin/messages",      label: "Messages",       icon: MessagesSquare,  end: true },
  { to: "/admin/notifications", label: "Notifications",  icon: Bell,            end: true },
  { to: "/admin/settings",      label: "Settings",       icon: Settings,        end: true },
];

const NavList = ({ items, onClick }: { items: NavItem[]; onClick?: () => void }) => (
  <nav className="flex flex-col gap-1">
    {items.map(({ to, label, icon: Icon, end }) => (
      <NavLink
        key={to}
        to={to}
        end={end ?? true}
        onClick={onClick}
        className={({ isActive }) =>
          cn(
            "flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-smooth",
            isActive
              ? "bg-primary text-primary-foreground shadow-soft"
              : "text-muted-foreground hover:bg-secondary hover:text-foreground"
          )
        }
      >
        <Icon className="h-4 w-4" />
        {label}
      </NavLink>
    ))}
  </nav>
);

export const AppShell = ({ children }: { children: ReactNode }) => {
  const { role, user, signOut } = useAuth();
  const nav = useNavigate();
  const items = role === "admin" ? adminNav : role === "company" ? companyNav : studentNav;

  const handleSignOut = async () => {
    await signOut();
    nav("/");
  };

  const Sidebar = ({ onItemClick }: { onItemClick?: () => void }) => (
    <div className="flex flex-col h-full p-4">
      <Link to="/" className="px-2 py-3 mb-4">
        <Logo size={36} />
      </Link>
      <NavList items={items} onClick={onItemClick} />
      <div className="mt-auto pt-4 border-t border-border">
        <div className="px-3 py-2 text-xs text-muted-foreground truncate">
          {user?.email} {role === "admin" && <span className="ml-1 text-primary font-semibold">· admin</span>}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-3"
          onClick={handleSignOut}
        >
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      <aside className="hidden lg:flex w-64 border-r border-border bg-sidebar shrink-0">
        <Sidebar />
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between p-4 border-b border-border bg-background/80 backdrop-blur-xl sticky top-0 z-40">
          <Link to="/" className="flex items-center gap-2 lg:invisible shrink-0">
            <Logo size={32} />
          </Link>
          {/* Global search — visible for student and admin only */}
          {role !== "company" && (
            <div className="flex-1 flex justify-center px-2 sm:px-4 max-w-lg mx-auto min-w-0">
              <GlobalSearch />
            </div>
          )}
          {/* Spacer for company so right-side icons stay aligned */}
          {role === "company" && <div className="flex-1" />}
          <div className="flex items-center gap-1 shrink-0">
            <ThemeToggle />
            <NotificationsBell />
            <Sheet>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden"><Menu className="h-5 w-5" /></Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-72">
                <Sidebar />
              </SheetContent>
            </Sheet>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};

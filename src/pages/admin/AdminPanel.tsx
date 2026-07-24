import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Loader2, Shield, BadgeCheck, Search, Trash2, Lock, Unlock, Building2, Users, Briefcase,
  CheckCircle2, XCircle, Clock, Megaphone, MessageSquare, BarChart2,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { format } from "date-fns";

const AdminPanel = ({ defaultTab = "overview" }: { defaultTab?: string }) => {
  const [tab, setTab] = useState(defaultTab);
  const [stats, setStats] = useState({ users: 0, companies: 0, students: 0, jobs: 0, applications: 0, pendingVerifications: 0 });

  useEffect(() => {
    (async () => {
      const [
        { count: users },
        { count: companies },
        { count: students },
        { count: jobs },
        { count: applications },
        { count: pendingVerifications },
      ] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }),
        supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "company"),
        supabase.from("user_roles").select("id", { count: "exact", head: true }).eq("role", "student"),
        supabase.from("jobs").select("id", { count: "exact", head: true }).eq("is_open", true),
        supabase.from("applications").select("id", { count: "exact", head: true }),
        supabase.from("company_verification_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      ]);
      setStats({
        users: users ?? 0,
        companies: companies ?? 0,
        students: students ?? 0,
        jobs: jobs ?? 0,
        applications: applications ?? 0,
        pendingVerifications: pendingVerifications ?? 0,
      });
    })();
  }, [tab]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <Shield className="h-6 w-6 text-primary"/>
          </div>
          <div>
            <h1 className="font-display text-3xl font-bold">Admin Panel</h1>
            <p className="text-sm text-muted-foreground">Platform management & moderation.</p>
          </div>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex-wrap h-auto gap-1">
            <TabsTrigger value="overview"><BarChart2 className="h-4 w-4 mr-1.5"/>Overview</TabsTrigger>
            <TabsTrigger value="verifications" className="relative">
              <BadgeCheck className="h-4 w-4 mr-1.5"/>Verifications
              {stats.pendingVerifications > 0 && (
                <span className="ml-1.5 h-4 min-w-[1rem] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
                  {stats.pendingVerifications}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="companies"><Building2 className="h-4 w-4 mr-1.5"/>Companies</TabsTrigger>
            <TabsTrigger value="jobs"><Briefcase className="h-4 w-4 mr-1.5"/>Jobs</TabsTrigger>
            <TabsTrigger value="users"><Users className="h-4 w-4 mr-1.5"/>Users</TabsTrigger>
            <TabsTrigger value="messages"><MessageSquare className="h-4 w-4 mr-1.5"/>Messages</TabsTrigger>
            <TabsTrigger value="announcements"><Megaphone className="h-4 w-4 mr-1.5"/>Announce</TabsTrigger>
          </TabsList>

          <TabsContent value="overview"><OverviewTab stats={stats}/></TabsContent>
          <TabsContent value="verifications"><VerificationsTab onAction={() => setTab("verifications")}/></TabsContent>
          <TabsContent value="companies"><CompaniesTab/></TabsContent>
          <TabsContent value="jobs"><JobsTab/></TabsContent>
          <TabsContent value="users"><UsersTab/></TabsContent>
          <TabsContent value="messages"><MessagesTab/></TabsContent>
          <TabsContent value="announcements"><AnnouncementsTab/></TabsContent>
        </Tabs>
      </div>
    </AppShell>
  );
};

/* -------- Overview -------- */
const OverviewTab = ({ stats }: { stats: any }) => (
  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
    {[
      { label: "Total users", value: stats.users, icon: Users, color: "text-blue-600 bg-blue-50" },
      { label: "Recruiters", value: stats.companies, icon: Building2, color: "text-violet-600 bg-violet-50" },
      { label: "Candidates", value: stats.students, icon: Users, color: "text-green-600 bg-green-50" },
      { label: "Active jobs", value: stats.jobs, icon: Briefcase, color: "text-amber-600 bg-amber-50" },
      { label: "Applications", value: stats.applications, icon: CheckCircle2, color: "text-primary bg-primary/10" },
      { label: "Pending verifications", value: stats.pendingVerifications, icon: Clock, color: "text-destructive bg-destructive/10" },
    ].map(({ label, value, icon: Icon, color }) => (
      <Card key={label} className="p-5 flex items-center gap-4">
        <div className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
          <Icon className="h-6 w-6"/>
        </div>
        <div>
          <div className="text-xs text-muted-foreground font-medium uppercase tracking-wide">{label}</div>
          <div className="font-display text-2xl font-bold">{value}</div>
        </div>
      </Card>
    ))}
  </div>
);

/* -------- Verifications -------- */
const VerificationsTab = ({ onAction }: { onAction: () => void }) => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("company_verification_requests")
      .select("id, company_id, status, requested_at, reviewed_at, company_profiles(company_name, industry, website, logo_url)")
      .order("requested_at", { ascending: false });
    if (error) console.error("[Admin] verifications load:", error.message);
    setRows(data ?? []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const approve = async (row: any) => {
    const { error: reqErr } = await supabase
      .from("company_verification_requests")
      .update({ status: "approved", reviewed_at: new Date().toISOString() })
      .eq("id", row.id);
    if (reqErr) { toast({ title: "Failed", description: reqErr.message, variant: "destructive" }); return; }

    const { error: cpErr } = await supabase
      .from("company_profiles")
      .update({ verified: true, approved_at: new Date().toISOString() } as any)
      .eq("user_id", row.company_id);
    if (cpErr) { toast({ title: "Failed to set verified", description: cpErr.message, variant: "destructive" }); return; }

    await supabase.from("notifications").insert({
      user_id: row.company_id,
      type: "verification_approved",
      title: "Your company has been verified ✓",
      body: "Congratulations! Your company now has a verified badge on SkillSync.",
      link: "/company/profile",
    });
    toast({ title: "Company verified ✓" });
    load();
    onAction();
  };

  const reject = async (row: any) => {
    const { error } = await supabase
      .from("company_verification_requests")
      .update({ status: "rejected", reviewed_at: new Date().toISOString() })
      .eq("id", row.id);
    if (error) { toast({ title: "Failed", description: error.message, variant: "destructive" }); return; }

    await supabase.from("notifications").insert({
      user_id: row.company_id,
      type: "verification_rejected",
      title: "Verification request was not approved",
      body: "Your company verification request was reviewed and not approved at this time.",
      link: "/company/profile",
    });
    toast({ title: "Request rejected" });
    load();
    onAction();
  };

  const statusBadge = (s: string) => {
    if (s === "pending")  return <Badge className="bg-amber-50 text-amber-700 border-amber-200"><Clock className="h-3 w-3 mr-1"/>Pending</Badge>;
    if (s === "approved") return <Badge className="bg-green-50 text-green-700 border-green-200"><CheckCircle2 className="h-3 w-3 mr-1"/>Approved</Badge>;
    return <Badge className="bg-red-50 text-red-700 border-red-200"><XCircle className="h-3 w-3 mr-1"/>Rejected</Badge>;
  };

  if (loading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin"/></div>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{rows.filter(r => r.status === "pending").length} pending request(s).</p>
      <Card className="divide-y divide-border">
        {rows.length === 0 && <div className="p-12 text-center text-muted-foreground">No verification requests.</div>}
        {rows.map((r) => (
          <div key={r.id} className="p-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-muted/40 border border-border overflow-hidden shrink-0 flex items-center justify-center">
              {r.company_profiles?.logo_url
                ? <img src={r.company_profiles.logo_url} alt="" className="h-full w-full object-cover"/>
                : <Building2 className="h-5 w-5 text-muted-foreground"/>
              }
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{r.company_profiles?.company_name || "(no name)"}</div>
              <div className="text-xs text-muted-foreground truncate">
                {r.company_profiles?.industry || "—"} · {r.company_profiles?.website || "no website"} · requested {format(new Date(r.requested_at), "MMM d, yyyy")}
              </div>
            </div>
            {statusBadge(r.status)}
            {r.status === "pending" && (
              <div className="flex gap-2 shrink-0">
                <Button size="sm" className="gap-1.5 bg-green-600 hover:bg-green-700 text-white border-0" onClick={() => approve(r)}>
                  <CheckCircle2 className="h-3.5 w-3.5"/>Approve
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/5" onClick={() => reject(r)}>
                  <XCircle className="h-3.5 w-3.5"/>Reject
                </Button>
              </div>
            )}
          </div>
        ))}
      </Card>
    </div>
  );
};

/* -------- Companies -------- */
const CompaniesTab = () => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState("");

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("company_profiles")
      .select("user_id, company_name, industry, location, verified, logo_url, created_at")
      .order("created_at", { ascending: false });
    setRows(data ?? []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const toggleVerify = async (uid: string, cur: boolean) => {
    const update: any = { verified: !cur };
    if (!cur) update.approved_at = new Date().toISOString();
    else update.approved_at = null;
    const { error } = await supabase.from("company_profiles").update(update).eq("user_id", uid);
    if (error) toast({ title: "Failed", description: error.message, variant: "destructive" });
    else {
      if (!cur) {
        await supabase.from("notifications").insert({
          user_id: uid, type: "verification_approved",
          title: "Your company has been verified ✓",
          body: "Congratulations! Your company now has a verified badge on SkillSync.",
          link: "/company/profile",
        });
      }
      toast({ title: !cur ? "Company verified ✓" : "Verification removed" });
      load();
    }
  };

  const filtered = rows.filter((r) =>
    !q.trim() ||
    r.company_name?.toLowerCase().includes(q.toLowerCase()) ||
    r.industry?.toLowerCase().includes(q.toLowerCase()),
  );

  if (loading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin"/></div>;

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/>
        <Input className="pl-10" placeholder="Search companies…" value={q} onChange={(e) => setQ(e.target.value)}/>
      </div>
      <Card className="divide-y divide-border">
        {filtered.map((c) => (
          <div key={c.user_id} className="p-4 flex items-center gap-4">
            <div className="h-10 w-10 rounded-lg bg-muted/40 border border-border overflow-hidden shrink-0 flex items-center justify-center">
              {c.logo_url ? <img src={c.logo_url} alt="" className="h-full w-full object-cover"/> :
                <Building2 className="h-5 w-5 text-muted-foreground"/>}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate flex items-center gap-2">
                {c.company_name || "(no name)"}
                {c.verified && <Badge className="bg-primary/10 text-primary border-primary/30 gap-1"><BadgeCheck className="h-3 w-3"/>Verified</Badge>}
              </div>
              <div className="text-xs text-muted-foreground truncate">
                {c.industry || "—"} · {c.location || "—"} · {format(new Date(c.created_at), "MMM d, yyyy")}
              </div>
            </div>
            <Button size="sm" variant={c.verified ? "outline" : "default"} onClick={() => toggleVerify(c.user_id, c.verified)}>
              {c.verified ? "Unverify" : "Verify"}
            </Button>
          </div>
        ))}
        {filtered.length === 0 && <div className="p-12 text-center text-muted-foreground">No companies.</div>}
      </Card>
    </div>
  );
};

/* -------- Jobs -------- */
const JobsTab = () => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState("");

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("jobs")
      .select("id, title, is_open, created_at, location, company_profiles(company_name)")
      .order("created_at", { ascending: false })
      .limit(200);
    setRows(data ?? []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const toggleOpen = async (id: string, cur: boolean) => {
    const { error } = await supabase.from("jobs").update({ is_open: !cur }).eq("id", id);
    if (error) toast({ title: "Failed", description: error.message, variant: "destructive" });
    else { toast({ title: !cur ? "Job opened" : "Job closed" }); load(); }
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("jobs").delete().eq("id", id);
    if (error) toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    else { toast({ title: "Job deleted" }); load(); }
  };

  const filtered = rows.filter((r) =>
    !q.trim() ||
    r.title?.toLowerCase().includes(q.toLowerCase()) ||
    r.company_profiles?.company_name?.toLowerCase().includes(q.toLowerCase()),
  );

  if (loading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin"/></div>;

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/>
        <Input className="pl-10" placeholder="Search jobs…" value={q} onChange={(e) => setQ(e.target.value)}/>
      </div>
      <Card className="divide-y divide-border">
        {filtered.map((j) => (
          <div key={j.id} className="p-4 flex items-center gap-4">
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{j.title}</div>
              <div className="text-xs text-muted-foreground truncate">
                {j.company_profiles?.company_name ?? "—"} · {j.location ?? "Remote"} · {format(new Date(j.created_at), "MMM d, yyyy")}
              </div>
            </div>
            <Badge className={j.is_open ? "bg-success/15 text-success border-success/30" : "bg-muted text-muted-foreground"}>
              {j.is_open ? "Open" : "Closed"}
            </Badge>
            <Button size="sm" variant="outline" onClick={() => toggleOpen(j.id, j.is_open)} className="gap-1.5">
              {j.is_open ? <><Lock className="h-3.5 w-3.5"/>Close</> : <><Unlock className="h-3.5 w-3.5"/>Open</>}
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Delete">
                  <Trash2 className="h-4 w-4 text-destructive"/>
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete job?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This permanently removes "{j.title}" and all its applications. This cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => remove(j.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ))}
        {filtered.length === 0 && <div className="p-12 text-center text-muted-foreground">No jobs.</div>}
      </Card>
    </div>
  );
};

/* -------- Users -------- */
const UsersTab = () => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState("");

  const load = async () => {
    const [{ data: profs }, { data: roles }] = await Promise.all([
      supabase.from("profiles").select("id, full_name, email, created_at").order("created_at", { ascending: false }).limit(200),
      supabase.from("user_roles").select("user_id, role"),
    ]);
    const roleMap = new Map<string, string>();
    (roles ?? []).forEach((r: any) => roleMap.set(r.user_id, r.role));
    setRows((profs ?? []).map((p: any) => ({ ...p, role: roleMap.get(p.id) ?? "—" })));
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const filtered = rows.filter((r) =>
    !q.trim() ||
    r.full_name?.toLowerCase().includes(q.toLowerCase()) ||
    r.email?.toLowerCase().includes(q.toLowerCase()),
  );

  if (loading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin"/></div>;

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/>
        <Input className="pl-10" placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)}/>
      </div>
      <Card className="divide-y divide-border">
        {filtered.map((u) => (
          <div key={u.id} className="p-4 flex items-center gap-4">
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{u.full_name || "(no name)"}</div>
              <div className="text-xs text-muted-foreground truncate">
                {u.email} · joined {format(new Date(u.created_at), "MMM d, yyyy")}
              </div>
            </div>
            <Badge variant="outline" className="capitalize">{u.role}</Badge>
          </div>
        ))}
        {filtered.length === 0 && <div className="p-12 text-center text-muted-foreground">No users.</div>}
      </Card>
    </div>
  );
};

/* -------- Messages moderation -------- */
const MessagesTab = () => {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState("");

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("messages")
      .select("id, body, created_at, sender_id, application_id, profiles:sender_id(full_name, email)")
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) console.error("[Admin] messages load:", error.message);
    setRows(data ?? []);
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const remove = async (id: string) => {
    const { error } = await supabase.from("messages").delete().eq("id", id);
    if (error) toast({ title: "Delete failed", description: error.message, variant: "destructive" });
    else { toast({ title: "Message deleted" }); load(); }
  };

  const filtered = rows.filter((r) =>
    !q.trim() ||
    r.body?.toLowerCase().includes(q.toLowerCase()) ||
    (r.profiles as any)?.email?.toLowerCase().includes(q.toLowerCase()) ||
    r.application_id?.toLowerCase().includes(q.toLowerCase()),
  );

  if (loading) return <div className="flex justify-center p-12"><Loader2 className="h-6 w-6 animate-spin"/></div>;

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/>
        <Input className="pl-10" placeholder="Search by content or email…" value={q} onChange={(e) => setQ(e.target.value)}/>
      </div>
      <Card className="divide-y divide-border">
        {filtered.length === 0 && <div className="p-12 text-center text-muted-foreground">No messages found.</div>}
        {filtered.map((m) => (
          <div key={m.id} className="p-4 flex items-start gap-4">
            <div className="flex-1 min-w-0">
              <div className="text-xs text-muted-foreground mb-1">
                From: {(m.profiles as any)?.email || m.sender_id} · {format(new Date(m.created_at), "MMM d, yyyy HH:mm")}
              </div>
              <div className="text-sm truncate">{m.body}</div>
              <div className="text-[10px] text-muted-foreground mt-1">Application: {m.application_id}</div>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Delete message">
                  <Trash2 className="h-4 w-4 text-destructive"/>
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete message?</AlertDialogTitle>
                  <AlertDialogDescription>This removes the message permanently and cannot be undone.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={() => remove(m.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        ))}
      </Card>
    </div>
  );
};

/* -------- Announcements -------- */
const AnnouncementsTab = () => {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const broadcast = async () => {
    if (!title.trim()) { toast({ title: "Title required", variant: "destructive" }); return; }
    setSending(true);
    try {
      // Fetch all user IDs
      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("id");
      if (pErr) throw pErr;
      const ids = (profiles ?? []).map((p: any) => p.id);
      if (ids.length === 0) { toast({ title: "No users found" }); return; }

      // Insert notifications in batches of 100
      const batch = 100;
      for (let i = 0; i < ids.length; i += batch) {
        const chunk = ids.slice(i, i + batch);
        const rows = chunk.map((uid: string) => ({
          user_id: uid,
          type: "announcement",
          title: title.trim(),
          body: body.trim() || null,
          link: null,
        }));
        const { error } = await supabase.from("notifications").insert(rows);
        if (error) throw error;
      }
      toast({ title: `Announcement sent to ${ids.length} users ✓` });
      setTitle("");
      setBody("");
    } catch (err: any) {
      toast({ title: "Failed to broadcast", description: err.message, variant: "destructive" });
    } finally {
      setSending(false);
    }
  };

  return (
    <Card className="p-6 max-w-xl space-y-4">
      <div>
        <h2 className="font-display font-bold text-lg">Broadcast Announcement</h2>
        <p className="text-sm text-muted-foreground">Sends a notification to every registered user.</p>
      </div>
      <div className="space-y-1.5">
        <Label>Title <span className="text-muted-foreground text-xs">(max 100 characters)</span></Label>
        <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Platform maintenance on July 10…"/>
      </div>
      <div className="space-y-1.5">
        <Label>Message <span className="text-muted-foreground text-xs">(optional, max 500 characters)</span></Label>
        <Textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={500} rows={4} placeholder="Additional details…"/>
      </div>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button disabled={!title.trim() || sending} className="gap-2">
            {sending ? <Loader2 className="h-4 w-4 animate-spin"/> : <Megaphone className="h-4 w-4"/>}
            Send to all users
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send announcement?</AlertDialogTitle>
            <AlertDialogDescription>
              This will create a notification for every registered user. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={broadcast}>Send</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
};

export default AdminPanel;

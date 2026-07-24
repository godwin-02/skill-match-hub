import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { InterviewDialog } from "@/components/InterviewDialog";
import { CandidateCard, type Status } from "@/components/CandidateCard";
import { Input } from "@/components/ui/input";
import { Loader2, Users, Search, SlidersHorizontal } from "lucide-react";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";

type SortKey = "applied_at" | "match_score" | "ats_score" | "name";

const AllApplicantsPage = () => {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [apps, setApps] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [interviewsByApp, setInterviewsByApp] = useState<Record<string, any>>({});

  // Filters & sort
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterJob, setFilterJob] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("applied_at");

  const [iv, setIv] = useState<{
    open: boolean; appId: string; existing: any | null; name?: string; jobTitle?: string;
  } | null>(null);

  const load = async () => {
    if (!user) return;
    setLoading(true);

    const { data: jobsData } = await supabase
      .from("jobs")
      .select("id, title, required_skills")
      .eq("company_id", user.id);

    if (!jobsData || jobsData.length === 0) {
      setJobs([]);
      setApps([]);
      setLoading(false);
      return;
    }

    setJobs(jobsData);
    const jobIds = jobsData.map((j) => j.id);
    const jobMap: Record<string, any> = {};
    jobsData.forEach((j) => { jobMap[j.id] = j; });

    const { data: appsData } = await supabase
      .from("applications")
      .select("*")
      .in("job_id", jobIds)
      .order("applied_at", { ascending: false });

    if (appsData && appsData.length > 0) {
      const studentIds = [...new Set(appsData.map((a: any) => a.student_id))];
      const [{ data: profilesData }, { data: spData }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, email")
          .in("id", studentIds),
        supabase
          .from("student_profiles")
          .select("user_id, headline, skills, education, location, experience_level, projects, bio, phone, resume_url, avatar_url, open_to_work")
          .in("user_id", studentIds),
      ]);

      const profileMap: Record<string, any> = {};
      (profilesData ?? []).forEach((p: any) => { profileMap[p.id] = p; });
      const spMap: Record<string, any> = {};
      (spData ?? []).forEach((sp: any) => { spMap[sp.user_id] = sp; });

      const merged = appsData.map((a: any) => ({
        ...a,
        job: jobMap[a.job_id] ?? null,
        profiles: profileMap[a.student_id] ?? null,
        student_profiles: spMap[a.student_id] ?? null,
      }));
      setApps(merged);

      // Fetch interviews
      const appIds = appsData.map((a: any) => a.id);
      const { data: ints } = await supabase
        .from("interviews")
        .select("*")
        .in("application_id", appIds)
        .neq("status", "cancelled")
        .order("scheduled_at", { ascending: true });
      const map: Record<string, any> = {};
      (ints ?? []).forEach((i: any) => { if (!map[i.application_id]) map[i.application_id] = i; });
      setInterviewsByApp(map);
    } else {
      setApps([]);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [user]);

  const setStatus = async (appId: string, status: Status) => {
    const app = apps.find((a) => a.id === appId);
    const { error } = await supabase.from("applications").update({ status }).eq("id", appId);
    if (error) {
      toast({ title: "Update failed", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: `Marked as ${status}` });
    if (app?.student_id) {
      const jobTitle = app.job?.title ?? "a job";
      const msgs: Record<Status, { title: string; body: string }> = {
        shortlisted: { title: "You have been shortlisted",  body: `Congratulations! You have been shortlisted for "${jobTitle}".` },
        interview:   { title: "Interview invitation",       body: `You have been invited to interview for "${jobTitle}".` },
        accepted:    { title: "You have been hired!",       body: `Great news! You have been accepted for "${jobTitle}".` },
        rejected:    { title: "Application update",         body: `Your application for "${jobTitle}" was not selected this time.` },
        applied:     { title: "Application updated",        body: `Your application for "${jobTitle}" has been updated.` },
      };
      await supabase.from("notifications").insert({
        user_id: app.student_id,
        type: "application_status",
        title: msgs[status].title,
        body: msgs[status].body,
        link: "/applications",
      });
    }
    load();
  };

  const openInterviewDialog = (appId: string, existing: any | null, name?: string) => {
    const app = apps.find((a) => a.id === appId);
    setIv({ open: true, appId, existing, name, jobTitle: app?.job?.title });
  };

  // ── Filtered + sorted list ──────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = [...apps];

    // Status filter
    if (filterStatus !== "all") list = list.filter((a) => a.status === filterStatus);

    // Job filter
    if (filterJob !== "all") list = list.filter((a) => a.job_id === filterJob);

    // Search (name, email, headline, skills)
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((a) => {
        const name = (a.profiles?.full_name ?? "").toLowerCase();
        const email = (a.profiles?.email ?? "").toLowerCase();
        const headline = (a.student_profiles?.headline ?? "").toLowerCase();
        const skills = ((a.student_profiles?.skills ?? []) as string[]).join(" ").toLowerCase();
        return name.includes(q) || email.includes(q) || headline.includes(q) || skills.includes(q);
      });
    }

    // Sort
    list.sort((a, b) => {
      if (sortBy === "match_score") return (b.match_score ?? 0) - (a.match_score ?? 0);
      if (sortBy === "ats_score")   return (b.ats_score ?? 0) - (a.ats_score ?? 0);
      if (sortBy === "name") {
        const na = (a.profiles?.full_name ?? "").toLowerCase();
        const nb = (b.profiles?.full_name ?? "").toLowerCase();
        return na.localeCompare(nb);
      }
      // applied_at (default — newest first)
      return new Date(b.applied_at).getTime() - new Date(a.applied_at).getTime();
    });

    return list;
  }, [apps, filterStatus, filterJob, search, sortBy]);

  // ── Status counts for badges ────────────────────────────────────────────
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: apps.length };
    apps.forEach((a) => { counts[a.status] = (counts[a.status] ?? 0) + 1; });
    return counts;
  }, [apps]);

  if (loading) {
    return (
      <AppShell>
        <div className="flex justify-center p-20">
          <Loader2 className="h-6 w-6 animate-spin"/>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        {/* ── Header ── */}
        <div>
          <h1 className="font-display text-3xl md:text-4xl font-bold">All Applicants</h1>
          <p className="text-muted-foreground mt-1 flex items-center gap-2">
            <Users className="h-4 w-4"/>
            {filtered.length} of {apps.length} applicant{apps.length !== 1 ? "s" : ""}
            {jobs.length > 0 && (
              <span className="text-xs">· across {jobs.length} job{jobs.length !== 1 ? "s" : ""}</span>
            )}
          </p>
        </div>

        {/* ── Status quick-filter pills ── */}
        {apps.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {(["all", "applied", "shortlisted", "interview", "accepted", "rejected"] as const).map((s) => {
              const count = statusCounts[s] ?? 0;
              if (s !== "all" && count === 0) return null;
              const active = filterStatus === s;
              return (
                <button
                  key={s}
                  onClick={() => setFilterStatus(s)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                    active
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
                  }`}
                >
                  <span className="capitalize">{s === "all" ? "All" : s}</span>
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px] rounded-full">
                    {count}
                  </Badge>
                </button>
              );
            })}
          </div>
        )}

        {/* ── Search + filters bar ── */}
        <Card className="p-3 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none"/>
            <Input
              placeholder="Search by name, email, skill…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex gap-2 shrink-0 flex-wrap">
            {/* Job filter */}
            <Select value={filterJob} onValueChange={setFilterJob}>
              <SelectTrigger className="w-[180px] h-9">
                <SelectValue placeholder="All jobs"/>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All jobs</SelectItem>
                {jobs.map((j) => (
                  <SelectItem key={j.id} value={j.id}>{j.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Sort */}
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
              <SelectTrigger className="w-[160px] h-9">
                <SlidersHorizontal className="h-3.5 w-3.5 mr-1.5 text-muted-foreground"/>
                <SelectValue placeholder="Sort by"/>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="applied_at">Newest first</SelectItem>
                <SelectItem value="match_score">Match score ↓</SelectItem>
                <SelectItem value="ats_score">ATS score ↓</SelectItem>
                <SelectItem value="name">Name A–Z</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </Card>

        {/* ── Applicant list ── */}
        {filtered.length === 0 ? (
          <Card className="p-12 text-center text-muted-foreground">
            <Users className="h-10 w-10 mx-auto mb-3 opacity-50"/>
            {apps.length === 0
              ? "No applicants yet. Share your job postings to start receiving applications."
              : "No applicants match your current filters."}
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((a) => (
              <CandidateCard
                key={a.id}
                app={a}
                jobTitle={a.job?.title}
                jobId={a.job_id}
                requiredSkills={a.job?.required_skills ?? []}
                interview={interviewsByApp[a.id]}
                onStatusChange={setStatus}
                onOpenInterview={openInterviewDialog}
                chatPath={`/messages/${a.id}`}
              />
            ))}
          </div>
        )}
      </div>

      {iv && (
        <InterviewDialog
          open={iv.open}
          onOpenChange={(v) => setIv((cur) => cur ? { ...cur, open: v } : cur)}
          applicationId={iv.appId}
          existing={iv.existing}
          candidateName={iv.name}
          jobTitle={iv.jobTitle}
          onSaved={load}
          onInterviewCreated={() => load()}
        />
      )}
    </AppShell>
  );
};

export default AllApplicantsPage;

import { useEffect, useMemo, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { MatchBar } from "@/components/MatchBar";
import { StatusBadge } from "@/components/StatusBadge";
import { InterviewDialog } from "@/components/InterviewDialog";
import {
  Loader2, ArrowLeft, Users, Mail, MapPin, GraduationCap, ChevronDown, ChevronUp,
  Download, CalendarPlus, CalendarClock, FileText, Brain, AlertCircle, Phone, MessageSquare,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toCsv, downloadCsv } from "@/lib/csv";
import { format } from "date-fns";
import { cn } from "@/lib/utils";

type Status = "applied" | "shortlisted" | "interview" | "accepted" | "rejected";

// ── ATS score pill ────────────────────────────────────────────────────────────
const AtsDisplay = ({ score }: { score: number }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const tone =
    clamped >= 75 ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : clamped >= 50 ? "bg-blue-50 text-blue-700 border-blue-200"
    : clamped >= 25 ? "bg-amber-50 text-amber-700 border-amber-200"
    : "bg-slate-50 text-slate-500 border-slate-200";
  return (
    <div className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border", tone)}>
      <Brain className="h-3 w-3 shrink-0" />
      ATS {clamped}%
    </div>
  );
};

const ApplicantsPage = () => {
  const { id } = useParams();
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<any>(null);
  const [apps, setApps] = useState<any[]>([]);
  const [interviewsByApp, setInterviewsByApp] = useState<Record<string, any>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<Status | "">("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [resumeLoading, setResumeLoading] = useState<string | null>(null);

  const [iv, setIv] = useState<{ open: boolean; appId: string; existing: any | null; name?: string } | null>(null);

  const load = async () => {
    if (!id) return;
    const { data: j, error: jobErr } = await supabase.from("jobs").select("*").eq("id", id).maybeSingle();
    if (jobErr) console.error("[ApplicantsPage] job fetch error:", jobErr.message);
    setJob(j);

    const { data: appsData, error: appsErr } = await supabase
      .from("applications")
      .select("*")
      .eq("job_id", id)
      .order("match_score", { ascending: false });

    if (appsErr) console.error("[ApplicantsPage] applications fetch error:", appsErr.message);

    if (appsData && appsData.length > 0) {
      const studentIds = [...new Set(appsData.map((a: any) => a.student_id))];
      const [{ data: profilesData }, { data: spData }] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email").in("id", studentIds),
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
        profiles: profileMap[a.student_id] ?? null,
        student_profiles: spMap[a.student_id] ?? null,
      }));
      setApps(merged);
    } else {
      setApps([]);
    }
    setSelected(new Set());

    const ids = (appsData ?? []).map((a: any) => a.id);
    if (ids.length) {
      const { data: ints } = await supabase
        .from("interviews")
        .select("*")
        .in("application_id", ids)
        .neq("status", "cancelled")
        .order("scheduled_at", { ascending: true });
      const map: Record<string, any> = {};
      (ints ?? []).forEach((i: any) => { if (!map[i.application_id]) map[i.application_id] = i; });
      setInterviewsByApp(map);
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [id]);

  const setStatus = async (appId: string, status: Status) => {
    const { error } = await supabase.from("applications").update({ status }).eq("id", appId);
    if (error) toast({ title: "Update failed", description: error.message, variant: "destructive" });
    else { toast({ title: `Marked as ${status}` }); load(); }
  };

  const openResume = async (appId: string, resumeUrl: string | null | undefined) => {
    if (!resumeUrl) {
      toast({ title: "No resume uploaded", description: "This candidate hasn't uploaded a resume yet." });
      return;
    }
    if (resumeUrl.startsWith("http://") || resumeUrl.startsWith("https://")) {
      window.open(resumeUrl, "_blank", "noopener,noreferrer");
      return;
    }
    setResumeLoading(appId);
    const { data, error } = await supabase.storage.from("resumes").createSignedUrl(resumeUrl, 120);
    setResumeLoading(null);
    if (error || !data?.signedUrl) {
      toast({ title: "Couldn't open resume", description: "The file may have been removed.", variant: "destructive" });
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const allChecked = useMemo(() => apps.length > 0 && selected.size === apps.length, [apps, selected]);

  const toggleAll = () => {
    setSelected(allChecked ? new Set() : new Set(apps.map((a) => a.id)));
  };

  const toggleOne = (appId: string) => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(appId)) next.delete(appId); else next.add(appId);
      return next;
    });
  };

  const applyBulk = async () => {
    if (!bulkStatus || selected.size === 0) return;
    setBulkBusy(true);
    const ids = Array.from(selected);
    const { error } = await supabase.from("applications").update({ status: bulkStatus }).in("id", ids);
    setBulkBusy(false);
    if (error) toast({ title: "Bulk update failed", description: error.message, variant: "destructive" });
    else { toast({ title: `${ids.length} updated to ${bulkStatus}` }); setBulkStatus(""); load(); }
  };

  const exportCsv = () => {
    if (apps.length === 0) { toast({ title: "No applicants to export" }); return; }
    const rows = apps.map((a) => ({
      name: a.profiles?.full_name ?? "",
      email: a.profiles?.email ?? "",
      phone: a.student_profiles?.phone ?? "",
      headline: a.student_profiles?.headline ?? "",
      location: a.student_profiles?.location ?? "",
      experience_level: a.student_profiles?.experience_level ?? "",
      education: a.student_profiles?.education ?? "",
      skills: (a.student_profiles?.skills ?? []).join("; "),
      match_score: a.match_score ?? 0,
      ats_score: a.ats_score ?? 0,
      status: a.status,
      applied_at: a.applied_at ? format(new Date(a.applied_at), "yyyy-MM-dd HH:mm") : "",
    }));
    const csv = toCsv(rows, [
      "name", "email", "phone", "headline", "location", "experience_level",
      "education", "skills", "match_score", "ats_score", "status", "applied_at",
    ]);
    const safe = (job?.title ?? "applicants").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    downloadCsv(`${safe}-applicants-${format(new Date(), "yyyyMMdd")}.csv`, csv);
    toast({ title: `Exported ${rows.length} applicants` });
  };

  if (loading) return <AppShell><div className="flex justify-center p-20"><Loader2 className="h-6 w-6 animate-spin" /></div></AppShell>;
  if (!job) return <AppShell><div className="text-center p-12">Job not found.</div></AppShell>;

  return (
    <AppShell>
      <div className="space-y-6">
        <Button variant="ghost" asChild className="-ml-3">
          <Link to="/company/jobs"><ArrowLeft className="h-4 w-4 mr-1" />All jobs</Link>
        </Button>

        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div>
            <div className="text-xs text-muted-foreground uppercase tracking-wide font-medium mb-1">Applicants for</div>
            <h1 className="font-display text-3xl md:text-4xl font-bold">{job.title}</h1>
            <p className="text-muted-foreground inline-flex items-center gap-2 mt-1">
              <Users className="h-4 w-4" />{apps.length} applicant{apps.length !== 1 && "s"} · sorted by match
            </p>
          </div>
          <Button onClick={exportCsv} variant="outline" className="gap-2" disabled={apps.length === 0}>
            <Download className="h-4 w-4" /> Export CSV
          </Button>
        </div>

        {/* ── Bulk actions bar ── */}
        {apps.length > 0 && (
          <Card className="p-3 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Checkbox checked={allChecked} onCheckedChange={toggleAll} aria-label="Select all" />
              <span className="text-sm text-muted-foreground">
                {selected.size > 0 ? `${selected.size} selected` : "Select all"}
              </span>
            </div>
            <div className="flex items-center gap-2 ml-auto">
              <Select value={bulkStatus} onValueChange={(v) => setBulkStatus(v as Status)} disabled={selected.size === 0}>
                <SelectTrigger className="w-[180px]"><SelectValue placeholder="Bulk action…" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="shortlisted">Shortlist</SelectItem>
                  <SelectItem value="interview">Move to interview</SelectItem>
                  <SelectItem value="accepted">Accept / hire</SelectItem>
                  <SelectItem value="rejected">Reject</SelectItem>
                </SelectContent>
              </Select>
              <Button onClick={applyBulk} disabled={!bulkStatus || selected.size === 0 || bulkBusy} size="sm">
                {bulkBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Apply"}
              </Button>
            </div>
          </Card>
        )}

        {/* ── Applicant cards ── */}
        {apps.length === 0 ? (
          <Card className="p-12 text-center text-muted-foreground">
            <Users className="h-10 w-10 mx-auto mb-3 opacity-50" />
            No applicants yet.
          </Card>
        ) : (
          <div className="space-y-3">
            {apps.map((a) => {
              const open = expanded === a.id;
              const sp = a.student_profiles;
              const interview = interviewsByApp[a.id];
              const hasResume = !!sp?.resume_url;

              return (
                <Card key={a.id} className="p-5 hover:shadow-md transition-shadow">
                  {/* ── Row 1: identity + scores + actions ── */}
                  <div className="flex flex-col md:flex-row md:items-start gap-3">
                    <Checkbox
                      checked={selected.has(a.id)}
                      onCheckedChange={() => toggleOne(a.id)}
                      aria-label="Select applicant"
                      className="shrink-0 mt-1"
                    />

                    {/* Candidate info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display font-bold text-lg leading-tight">
                          {a.profiles?.full_name || "Unnamed"}
                        </span>
                        <StatusBadge status={a.status} />
                      </div>
                      <div className="text-sm text-muted-foreground flex items-center gap-3 flex-wrap mt-1">
                        {a.profiles?.email && (
                          <span className="inline-flex items-center gap-1">
                            <Mail className="h-3 w-3" />{a.profiles.email}
                          </span>
                        )}
                        {sp?.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />{sp.location}
                          </span>
                        )}
                        {sp?.experience_level && (
                          <span className="capitalize">{sp.experience_level}</span>
                        )}
                      </div>
                      {sp?.headline && (
                        <div className="text-sm text-muted-foreground mt-0.5">{sp.headline}</div>
                      )}
                    </div>

                    {/* Scores column */}
                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <div className="w-32">
                        <MatchBar score={a.match_score} />
                      </div>
                      {a.ats_score > 0 && <AtsDisplay score={a.ats_score} />}
                    </div>

                    {/* Expand toggle */}
                    <Button
                      size="icon" variant="ghost" className="h-8 w-8 shrink-0 self-start"
                      onClick={() => setExpanded(open ? null : a.id)}
                      aria-label={open ? "Collapse" : "Expand"}
                    >
                      {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                  </div>

                  {/* ── Row 2: status + schedule + resume ── */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Select value={a.status} onValueChange={(v) => setStatus(a.id, v as Status)}>
                      <SelectTrigger className="w-[150px] h-8 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="applied">Applied</SelectItem>
                        <SelectItem value="shortlisted">Shortlist</SelectItem>
                        <SelectItem value="interview">Interview</SelectItem>
                        <SelectItem value="accepted">Accept</SelectItem>
                        <SelectItem value="rejected">Reject</SelectItem>
                      </SelectContent>
                    </Select>

                    <Button
                      size="sm"
                      variant={interview ? "secondary" : "outline"}
                      onClick={() => setIv({ open: true, appId: a.id, existing: interview ?? null, name: a.profiles?.full_name })}
                      className="gap-1.5 h-8 px-3 text-xs"
                    >
                      {interview
                        ? <><CalendarClock className="h-3.5 w-3.5" />{format(new Date(interview.scheduled_at), "MMM d, h:mm a")}</>
                        : <><CalendarPlus className="h-3.5 w-3.5" />Schedule</>
                      }
                    </Button>

                    {/* Resume button — always visible */}
                    <Button
                      size="sm"
                      variant="outline"
                      className={cn(
                        "gap-1.5 h-8 px-3 text-xs",
                        hasResume
                          ? "text-primary border-primary/30 hover:bg-primary/5"
                          : "text-muted-foreground opacity-60 cursor-not-allowed"
                      )}
                      onClick={() => openResume(a.id, sp?.resume_url)}
                      disabled={resumeLoading === a.id || !hasResume}
                      title={hasResume ? "Open resume PDF" : "No resume uploaded"}
                    >
                      {resumeLoading === a.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <FileText className="h-3.5 w-3.5" />
                      }
                      {hasResume ? "View Resume" : "No Resume"}
                    </Button>

                    {/* Message button — opens conversation with this applicant */}
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 h-8 px-3 text-xs border-primary/30 text-primary hover:bg-primary/5"
                      asChild
                    >
                      <Link to={`/messages/${a.id}`}>
                        <MessageSquare className="h-3.5 w-3.5" />
                        Message
                      </Link>
                    </Button>
                  </div>

                  {/* ── Interview badge ── */}
                  {interview && (
                    <div className="mt-3 flex justify-end">
                      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-3 py-1">
                        <CalendarClock className="h-3 w-3 shrink-0" />
                        Interview · {format(new Date(interview.scheduled_at), "MMM d, h:mm a")}
                        {interview.type && <span className="capitalize text-amber-500">· {interview.type}</span>}
                      </div>
                    </div>
                  )}

                  {/* ── Expanded detail ── */}
                  {open && (
                    <div className="mt-4 pt-4 border-t border-border space-y-4 text-sm">
                      {sp?.bio && <p className="text-muted-foreground leading-relaxed">{sp.bio}</p>}

                      <div className="flex flex-wrap gap-4">
                        {sp?.education && (
                          <div className="inline-flex items-center gap-2 text-muted-foreground">
                            <GraduationCap className="h-4 w-4 shrink-0 text-primary/60" />{sp.education}
                          </div>
                        )}
                        {sp?.phone && (
                          <div className="inline-flex items-center gap-2 text-muted-foreground">
                            <Phone className="h-4 w-4 shrink-0 text-primary/60" />{sp.phone}
                          </div>
                        )}
                      </div>

                      {/* Skills with match highlighting */}
                      {sp?.skills?.length > 0 && (
                        <div>
                          <div className="font-semibold mb-2 text-foreground">Skills</div>
                          <div className="flex flex-wrap gap-1.5">
                            {sp.skills.map((s: string) => {
                              const has = (job.required_skills ?? [])
                                .map((x: string) => x.toLowerCase())
                                .includes(s.toLowerCase());
                              return (
                                <Badge key={s} variant="outline"
                                  className={has
                                    ? "bg-green-50 text-green-700 border-green-200"
                                    : "bg-muted/40 text-muted-foreground"}>
                                  {s}
                                </Badge>
                              );
                            })}
                          </div>
                          {job.required_skills?.length > 0 && (
                            <p className="text-xs text-muted-foreground mt-1.5">
                              Green = matches required skills for this role
                            </p>
                          )}
                        </div>
                      )}

                      {sp?.projects && (
                        <div>
                          <div className="font-semibold mb-1 text-foreground">Projects</div>
                          <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">{sp.projects}</p>
                        </div>
                      )}

                      {a.cover_note && (
                        <div>
                          <div className="font-semibold mb-1 text-foreground">Cover note</div>
                          <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">{a.cover_note}</p>
                        </div>
                      )}

                      {/* ── ATS Analysis panel ── */}
                      {a.ats_score > 0 && (
                        <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
                          <div className="flex items-center gap-3 flex-wrap">
                            <div className="font-semibold text-foreground flex items-center gap-1.5">
                              <Brain className="h-4 w-4 text-primary/70" />ATS Analysis
                            </div>
                            <AtsDisplay score={a.ats_score} />
                            <div className="w-28">
                              <MatchBar score={a.match_score} />
                            </div>
                          </div>

                          {a.missing_skills?.length > 0 && (
                            <div>
                              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1">
                                <AlertCircle className="h-3 w-3 text-amber-500" />Missing skills
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {a.missing_skills.map((s: string) => (
                                  <Badge key={s} variant="outline" className="bg-red-50 text-red-700 border-red-200 text-xs">
                                    {s}
                                  </Badge>
                                ))}
                              </div>
                            </div>
                          )}

                          {a.suggestions && (
                            <div>
                              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                                Suggestions
                              </div>
                              <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">
                                {a.suggestions}
                              </p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {iv && (
        <InterviewDialog
          open={iv.open}
          onOpenChange={(v) => setIv((cur) => (cur ? { ...cur, open: v } : cur))}
          applicationId={iv.appId}
          existing={iv.existing}
          candidateName={iv.name}
          jobTitle={job.title}
          onSaved={load}
        />
      )}
    </AppShell>
  );
};

export default ApplicantsPage;

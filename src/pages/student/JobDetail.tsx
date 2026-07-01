import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { MatchBar } from "@/components/MatchBar";
import { Loader2, MapPin, ArrowLeft, CheckCircle2, Building2, Sparkles, Bookmark, BookmarkCheck, AlertCircle, BadgeCheck, MessageSquare } from "lucide-react";
import { computeMatchScore, matchBreakdown, type StudentMatchInput, type ExperienceLevel } from "@/lib/match";
import { toast } from "@/hooks/use-toast";
import { useSavedJobs } from "@/hooks/useSavedJobs";
import { pushRecentJob } from "@/lib/recentJobs";
import { ReviewsSection } from "@/components/ReviewsSection";
import { FollowButton } from "@/components/FollowButton";

const JobDetail = () => {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const { isSaved, toggle } = useSavedJobs();
  const [loading, setLoading] = useState(true);
  const [job, setJob] = useState<any>(null);
  const [student, setStudent] = useState<StudentMatchInput | null>(null);
  const [resumeText, setResumeText] = useState<string>("");
  const [applied, setApplied] = useState(false);
  const [applicationId, setApplicationId] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [coverNote, setCoverNote] = useState("");
  const [ats, setAts] = useState<{ ats_score: number; missing_skills: string[]; matched_skills: string[]; suggestions: string; summary: string } | null>(null);
  const [scoring, setScoring] = useState(false);

  useEffect(() => {
    if (!id || !user) return;
    pushRecentJob(id);
    (async () => {
      const [{ data: j }, { data: sp }, { data: app }] = await Promise.all([
        supabase.from("jobs").select("*").eq("id", id).maybeSingle(),
        supabase.from("student_profiles").select("*").eq("user_id", user.id).maybeSingle(),
        supabase.from("applications").select("id, ats_score, missing_skills, suggestions").eq("job_id", id).eq("student_id", user.id).maybeSingle(),
      ]);
      // Fetch company profile separately — avoids FK join dependency
      let jobWithCompany = j;
      if (j?.company_id) {
        const { data: cp } = await supabase
          .from("company_profiles")
          .select("company_name, industry, location, description, logo_url, verified")
          .eq("user_id", j.company_id)
          .maybeSingle();
        jobWithCompany = { ...j, company_profiles: cp ?? null };
      }
      console.log("[JobDetail] job:", jobWithCompany?.title, "| applied:", !!app);
      setJob(jobWithCompany);
      setStudent({
        skills: sp?.skills ?? [],
        preferred_roles: sp?.preferred_roles ?? [],
        experience_level: (sp?.experience_level ?? "entry") as ExperienceLevel,
        location: sp?.location ?? null,
      });
      setResumeText(sp?.resume_text ?? "");
      setApplied(!!app);
      if (app?.id) setApplicationId(app.id);
      if (app?.ats_score) {
        setAts({
          ats_score: app.ats_score,
          missing_skills: app.missing_skills ?? [],
          matched_skills: [],
          suggestions: app.suggestions ?? "",
          summary: "",
        });
      }
      setLoading(false);
    })();
  }, [id, user]);

  const breakdown = useMemo(() => {
    if (!job || !student) return null;
    return matchBreakdown(student, {
      required_skills: job.required_skills ?? [],
      preferred_roles: job.preferred_roles ?? [],
      experience_level: job.experience_level,
      location: job.location,
      title: job.title,
    });
  }, [job, student]);

  const runAts = async () => {
    if (!resumeText) {
      toast({ title: "Upload your resume first", description: "Go to your profile and upload a PDF.", variant: "destructive" });
      return;
    }
    setScoring(true);

    // Client-side ATS scoring (no API key needed)
    try {
      const { skillsOverlap } = await import("@/lib/match");
      const requiredSkills: string[] = job.required_skills ?? [];
      const resumeLower = resumeText.toLowerCase();

      const matched_skills = requiredSkills.filter((s) => {
        const norm = (x: string) => x.toLowerCase().replace(/[.\-_]/g, "");
        const ns = norm(s);
        return resumeLower.includes(ns) || resumeLower.includes(s.toLowerCase());
      });

      const missing_skills = requiredSkills.filter((s) => !matched_skills.includes(s));

      // Score: skill coverage (70%) + experience level match (20%) + role mention (10%)
      const skillScore = requiredSkills.length > 0 ? (matched_skills.length / requiredSkills.length) * 70 : 70;
      const expKeywords: Record<string, string[]> = {
        entry: ["fresher", "entry", "graduate", "intern", "junior", "0-1", "0 year"],
        junior: ["junior", "1-2", "1 year", "2 year"],
        mid: ["mid", "3-5", "3 year", "4 year", "5 year", "senior"],
        senior: ["senior", "lead", "5+", "6 year", "7 year", "8 year"],
      };
      const expHit = (expKeywords[job.experience_level] ?? []).some((k) => resumeLower.includes(k));
      const expScore = expHit ? 20 : 10;
      const roleHit = (job.preferred_roles ?? []).some((r: string) => resumeLower.includes(r.toLowerCase())) ||
        resumeLower.includes(job.title.toLowerCase().split(" ")[0]);
      const roleScore = roleHit ? 10 : 5;

      const ats_score = Math.min(100, Math.round(skillScore + expScore + roleScore));

      const suggestions = [
        missing_skills.length > 0 ? `• Add these skills to your resume: ${missing_skills.slice(0, 3).join(", ")}` : null,
        !expHit ? `• Highlight your ${job.experience_level}-level experience more clearly` : null,
        !roleHit ? `• Mention the role "${job.title}" or related titles in your resume` : null,
      ].filter(Boolean).join("\n") || "• Your resume looks well-matched for this role!";

      setAts({ ats_score, matched_skills, missing_skills, suggestions, summary: `${ats_score >= 70 ? "Strong" : ats_score >= 40 ? "Moderate" : "Weak"} match — ${matched_skills.length}/${requiredSkills.length} required skills found.` });
    } catch (e: any) {
      toast({ title: "ATS scoring failed", description: e.message, variant: "destructive" });
    }
    setScoring(false);
  };

  const apply = async () => {
    if (!user || !job || !student) return;
    setApplying(true);
    const score = computeMatchScore(student, {
      required_skills: job.required_skills ?? [],
      preferred_roles: job.preferred_roles ?? [],
      experience_level: job.experience_level,
      location: job.location,
      title: job.title,
    });
    const { data: inserted, error } = await supabase
      .from("applications")
      .insert({
        job_id: job.id,
        student_id: user.id,
        match_score: score,
        status: "applied",
        cover_note: coverNote.trim() || null,
        ats_score: ats?.ats_score ?? 0,
        missing_skills: ats?.missing_skills ?? [],
        suggestions: ats?.suggestions ?? null,
      })
      .select("id")
      .single();
    setApplying(false);
    if (error) {
      toast({ title: "Couldn't apply", description: error.message, variant: "destructive" });
    } else {
      setApplied(true);
      if (inserted?.id) setApplicationId(inserted.id);
      toast({ title: "Application sent ✨", description: "Track its status from My applications." });
    }
  };

  if (loading) return <AppShell><div className="flex justify-center p-20"><Loader2 className="h-6 w-6 animate-spin"/></div></AppShell>;
  if (!job) return <AppShell><div className="text-center p-12">Job not found.</div></AppShell>;

  const saved = isSaved(job.id);
  const logo = job.company_profiles?.logo_url;
  const verified = job.company_profiles?.verified;

  return (
    <AppShell>
      <div className="max-w-4xl space-y-6">
        <Button variant="ghost" onClick={() => nav(-1)} className="-ml-3"><ArrowLeft className="h-4 w-4 mr-1"/>Back</Button>

        <Card className="p-7">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-5">
            <div className="flex gap-4 min-w-0">
              <div className="h-16 w-16 rounded-2xl bg-muted/40 border border-border overflow-hidden shrink-0 flex items-center justify-center">
                {logo ? (
                  <img src={logo} alt="" className="h-full w-full object-cover"/>
                ) : (
                  <Building2 className="h-7 w-7 text-muted-foreground"/>
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide mb-1 inline-flex items-center gap-1.5">
                  {job.company_profiles?.company_name ?? "Company"}
                  {verified && <BadgeCheck className="h-3.5 w-3.5 text-primary"/>}
                </div>
                <h1 className="font-display text-3xl md:text-4xl font-bold">{job.title}</h1>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted-foreground mt-2">
                  {job.location && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4"/>{job.location}</span>}
                  <span className="capitalize">{job.experience_level}</span>
                  {job.work_mode && <span className="capitalize">{job.work_mode}</span>}
                  {job.job_type && <span className="capitalize">{String(job.job_type).replace("_"," ")}</span>}
                  {(job.salary_min || job.salary_max) && (
                    <span>${(job.salary_min ?? 0).toLocaleString()}–${(job.salary_max ?? 0).toLocaleString()}</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" onClick={() => toggle(job.id)} aria-label={saved ? "Unsave" : "Save"}>
                {saved ? <BookmarkCheck className="h-4 w-4 text-primary"/> : <Bookmark className="h-4 w-4"/>}
              </Button>
              <div className="text-center px-5 py-3 rounded-xl gradient-card border-2 border-primary/20">
                <div className="text-xs text-muted-foreground">Your match</div>
                <div className="font-display font-bold text-4xl text-gradient">{breakdown?.total ?? 0}%</div>
              </div>
            </div>
          </div>

          {!applied && (
            <div className="space-y-3 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="cover">Cover note (optional)</Label>
                <Textarea id="cover" value={coverNote} onChange={(e) => setCoverNote(e.target.value)} rows={3} maxLength={1500} placeholder="Why are you a great fit?"/>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={apply} disabled={applying} size="lg" className="gradient-primary text-primary-foreground border-0 shadow-soft hover:shadow-glow transition-smooth">
                  {applying ? <Loader2 className="h-4 w-4 animate-spin"/> : "Apply now"}
                </Button>
                <Button onClick={runAts} disabled={scoring} variant="outline" size="lg" className="gap-2">
                  {scoring ? <Loader2 className="h-4 w-4 animate-spin"/> : <Sparkles className="h-4 w-4 text-primary"/>}
                  {ats ? "Re-run AI ATS check" : "Check my ATS score"}
                </Button>
              </div>
            </div>
          )}
          {applied && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button disabled className="bg-success text-success-foreground">
                <CheckCircle2 className="h-4 w-4 mr-2"/> Applied
              </Button>
              {applicationId && (
                <Button
                  asChild
                  variant="outline"
                  className="gap-2 border-primary/40 text-primary hover:bg-primary/5"
                >
                  <Link to={`/messages/${applicationId}`}>
                    <MessageSquare className="h-4 w-4" />
                    Message Recruiter
                  </Link>
                </Button>
              )}
            </div>
          )}
        </Card>

        {ats && (
          <Card className="p-6 border-2 border-primary/30">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display font-bold text-xl inline-flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary"/>AI ATS evaluation
                </h2>
                {ats.summary && <p className="text-sm text-muted-foreground mt-1">{ats.summary}</p>}
              </div>
              <div className="text-center px-4 py-2 rounded-xl gradient-primary text-primary-foreground shrink-0">
                <div className="text-[10px] uppercase tracking-wide opacity-80">ATS</div>
                <div className="font-display font-bold text-3xl">{ats.ats_score}</div>
              </div>
            </div>
            {ats.missing_skills.length > 0 && (
              <div className="mb-4">
                <div className="text-sm font-semibold mb-2 inline-flex items-center gap-1.5"><AlertCircle className="h-4 w-4 text-warning"/>Missing skills</div>
                <div className="flex flex-wrap gap-1.5">
                  {ats.missing_skills.map((s) => (
                    <Badge key={s} variant="outline" className="bg-warning/10 text-warning border-warning/30">{s}</Badge>
                  ))}
                </div>
              </div>
            )}
            {ats.suggestions && (
              <div>
                <div className="text-sm font-semibold mb-1">Suggestions</div>
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">{ats.suggestions}</p>
              </div>
            )}
          </Card>
        )}

        {breakdown && (
          <Card className="p-6">
            <h2 className="font-display font-bold text-xl mb-4">Match breakdown</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              {[
                { k: "Skills", v: breakdown.skills, w: "60%" },
                { k: "Role fit", v: breakdown.role, w: "20%" },
                { k: "Experience", v: breakdown.experience, w: "10%" },
                { k: "Location", v: breakdown.location, w: "10%" },
              ].map((b) => (
                <div key={b.k}>
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="font-medium">{b.k}</span>
                    <span className="text-muted-foreground">weight {b.w}</span>
                  </div>
                  <MatchBar score={b.v} showLabel={false}/>
                  <div className="text-xs text-muted-foreground mt-1">{b.v}%</div>
                </div>
              ))}
            </div>
          </Card>
        )}

        <Card className="p-6">
          <h2 className="font-display font-bold text-xl mb-3">Required skills</h2>
          <div className="flex flex-wrap gap-2">
            {(job.required_skills ?? []).map((s: string) => {
              const has = student?.skills.some((x) => x.toLowerCase().replace(/[.\-_js$ts$]/g, "") === s.toLowerCase().replace(/[.\-_js$ts$]/g, "") || x.toLowerCase() === s.toLowerCase() || x.toLowerCase().includes(s.toLowerCase()) || s.toLowerCase().includes(x.toLowerCase()));
              return (
                <Badge key={s} variant="outline" className={has
                  ? "bg-success/10 text-success border-success/30"
                  : "bg-muted text-muted-foreground"}>
                  {has && <CheckCircle2 className="h-3 w-3 mr-1"/>}{s}
                </Badge>
              );
            })}
          </div>
        </Card>

        <Card className="p-6">
          <h2 className="font-display font-bold text-xl mb-3">About the role</h2>
          <p className="whitespace-pre-wrap text-muted-foreground leading-relaxed">{job.description || "No description provided."}</p>
        </Card>

        {job.company_profiles && (
          <Card className="p-6">
            <div className="flex items-start justify-between gap-3 flex-wrap mb-3">
              <h2 className="font-display font-bold text-xl flex items-center gap-2"><Building2 className="h-5 w-5"/>About the company</h2>
              <div className="flex items-center gap-2">
                <FollowButton companyId={job.company_id} />
                <Button asChild variant="outline" size="sm"><Link to={`/c/${job.company_id}`}>View page</Link></Button>
              </div>
            </div>
            <div className="text-sm text-muted-foreground space-y-1">
              {job.company_profiles.industry && <div>{job.company_profiles.industry}</div>}
              {job.company_profiles.location && <div>{job.company_profiles.location}</div>}
              {job.company_profiles.description && <p className="mt-2 whitespace-pre-wrap">{job.company_profiles.description}</p>}
            </div>
          </Card>
        )}

        {job.company_id && <ReviewsSection companyId={job.company_id} />}
      </div>
    </AppShell>
  );
};

export default JobDetail;

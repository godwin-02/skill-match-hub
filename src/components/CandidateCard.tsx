import { useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import {
  Star, X, CheckCheck, CalendarDays, CalendarPlus, CalendarClock,
  MessageSquare, ChevronDown, ChevronUp,
  Mail, MapPin, GraduationCap, Phone, FileText, Loader2, Brain, AlertCircle, User,
} from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

export type Status = "applied" | "shortlisted" | "interview" | "accepted" | "rejected";

// ── Status badge with improved contrast colours ──────────────────────────────
const STATUS_STYLES: Record<Status, { label: string; cls: string }> = {
  applied:     { label: "Applied",     cls: "bg-blue-50   text-blue-700   border-blue-200"   },
  shortlisted: { label: "Shortlisted", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  interview:   { label: "Interview",   cls: "bg-amber-50  text-amber-700  border-amber-200"  },
  accepted:    { label: "Hired",       cls: "bg-green-50  text-green-700  border-green-200"  },
  rejected:    { label: "Rejected",    cls: "bg-red-50    text-red-700    border-red-200"    },
};

const InlineStatus = ({ status }: { status: Status }) => {
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.applied;
  return (
    <span className={cn("inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border", s.cls)}>
      {s.label}
    </span>
  );
};

// ── Match bar ────────────────────────────────────────────────────────────────
const MatchDisplay = ({ score }: { score: number }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const tone =
    clamped >= 75 ? "from-emerald-400 to-teal-400"
    : clamped >= 50 ? "from-blue-400 to-indigo-400"
    : clamped >= 25 ? "from-amber-400 to-orange-400"
    : "from-slate-300 to-slate-400";
  return (
    <div className="flex flex-col items-end gap-1 w-28 shrink-0">
      <span className="font-display font-bold text-base text-foreground leading-none">
        Match {clamped}%
      </span>
      <div className="w-full h-2 rounded-full bg-secondary overflow-hidden">
        <div
          className={cn("h-full rounded-full bg-gradient-to-r transition-all duration-700", tone)}
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
};

// ── ATS score pill ───────────────────────────────────────────────────────────
const AtsDisplay = ({ score }: { score: number }) => {
  const clamped = Math.max(0, Math.min(100, score));
  const tone =
    clamped >= 75 ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : clamped >= 50 ? "bg-blue-50 text-blue-700 border-blue-200"
    : clamped >= 25 ? "bg-amber-50 text-amber-700 border-amber-200"
    : "bg-slate-50 text-slate-500 border-slate-200";
  return (
    <div className={cn("inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border", tone)}>
      <Brain className="h-3 w-3 shrink-0"/>
      ATS {clamped}%
    </div>
  );
};

// ── Props ────────────────────────────────────────────────────────────────────
interface Props {
  app: any;
  jobTitle?: string;
  jobId?: string;
  requiredSkills?: string[];
  interview?: any;
  selectable?: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onStatusChange: (appId: string, status: Status) => void;
  onOpenInterview: (appId: string, existing: any | null, name?: string) => void;
  chatPath: string;
}

// ── Component ────────────────────────────────────────────────────────────────
export const CandidateCard = ({
  app, jobTitle, jobId, requiredSkills = [], interview,
  selectable = false, selected = false, onSelect,
  onStatusChange, onOpenInterview, chatPath,
}: Props) => {
  const [expanded, setExpanded] = useState(false);
  const [resumeLoading, setResumeLoading] = useState(false);
  const sp = app.student_profiles;
  const score = app.match_score ?? 0;

  // ── Resume open — handles both storage paths and full URLs ──────────────
  const openResume = async () => {
    const raw: string | null | undefined = sp?.resume_url;
    if (!raw) {
      toast({ title: "Resume not uploaded", description: "This candidate hasn't uploaded a resume yet." });
      return;
    }
    // If it's already a full URL (http/https), open directly
    if (raw.startsWith("http://") || raw.startsWith("https://")) {
      window.open(raw, "_blank", "noopener,noreferrer");
      return;
    }
    // Otherwise treat as a Supabase storage path → get signed URL
    setResumeLoading(true);
    const { data, error } = await supabase.storage.from("resumes").createSignedUrl(raw, 120);
    setResumeLoading(false);
    if (error || !data?.signedUrl) {
      toast({ title: "Couldn't open resume", description: "The file may have been removed.", variant: "destructive" });
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <Card className="p-5 hover:shadow-md transition-shadow">

      {/* ── ROW 1: identity + match + status + fixed icons ── */}
      <div className="flex flex-col md:flex-row md:items-start gap-3">

        {selectable && (
          <Checkbox checked={selected} onCheckedChange={onSelect}
            aria-label="Select applicant" className="shrink-0 mt-1.5"/>
        )}

        {/* Candidate info */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <Avatar className="h-12 w-12 border-2 border-border">
              <AvatarImage src={sp?.avatar_url || ""} alt={app.profiles?.full_name || "Applicant"} />
              <AvatarFallback className="bg-gradient-to-br from-indigo-500 to-purple-600 text-white font-semibold">
                {app.profiles?.full_name?.charAt(0).toUpperCase() || <User className="h-5 w-5" />}
              </AvatarFallback>
            </Avatar>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-display font-bold text-lg leading-tight">
                {app.profiles?.full_name || "Unnamed"}
              </span>
              <InlineStatus status={app.status}/>
              {sp?.open_to_work && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-green-50 text-green-700 border border-green-200">
                  🟢 Open to Work
                </span>
              )}
            </div>
          </div>

          <div className="text-sm text-muted-foreground flex items-center gap-3 flex-wrap mt-1">
            {app.profiles?.email && (
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3 w-3"/>{app.profiles.email}
              </span>
            )}
            {sp?.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3"/>{sp.location}
              </span>
            )}
            {sp?.experience_level && (
              <span className="capitalize">{sp.experience_level}</span>
            )}
          </div>

          {sp?.headline && (
            <div className="text-sm text-muted-foreground mt-0.5">{sp.headline}</div>
          )}

          {jobTitle && jobId && (
            <div className="text-xs text-primary font-medium mt-1">
              Applied to:{" "}
              <Link to={`/company/jobs/${jobId}/applicants`} className="hover:underline font-semibold">
                {jobTitle}
              </Link>
            </div>
          )}
        </div>

        {/* Match % + ATS score — right-aligned */}
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <MatchDisplay score={score}/>
          {app.ats_score > 0 && <AtsDisplay score={app.ats_score}/>}
        </div>

        {/* Fixed right: Chat + Expand — always same position */}
        <div className="flex items-center gap-1 shrink-0 self-start">
          <Button size="sm" variant="outline" asChild className="gap-1.5 h-8">
            <Link to={chatPath}><MessageSquare className="h-3.5 w-3.5"/>Chat</Link>
          </Button>
          <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? "Collapse" : "Expand"}>
            {expanded ? <ChevronUp className="h-4 w-4"/> : <ChevronDown className="h-4 w-4"/>}
          </Button>
        </div>
      </div>

      {/* ── ROW 2: action buttons + status dropdown ── */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {/* Shortlist */}
        <Button size="sm"
          variant={app.status === "shortlisted" ? "default" : "outline"}
          className="gap-1.5 h-8 px-3 text-xs"
          onClick={() => onStatusChange(app.id, "shortlisted")}
          disabled={app.status === "shortlisted"}>
          <Star className="h-3.5 w-3.5"/>Shortlist
        </Button>

        {/* Interview — opens dialog */}
        <Button size="sm"
          variant={app.status === "interview" ? "default" : "outline"}
          className="gap-1.5 h-8 px-3 text-xs"
          onClick={() => onOpenInterview(app.id, interview ?? null, app.profiles?.full_name)}>
          <CalendarDays className="h-3.5 w-3.5"/>Interview
        </Button>

        {/* Hire */}
        <Button size="sm"
          variant="outline"
          className={cn("gap-1.5 h-8 px-3 text-xs border",
            app.status === "accepted"
              ? "bg-green-600 text-white border-green-600 hover:bg-green-700"
              : "bg-green-50 text-green-700 border-green-200 hover:bg-green-600 hover:text-white hover:border-green-600"
          )}
          onClick={() => onStatusChange(app.id, "accepted")}
          disabled={app.status === "accepted"}>
          <CheckCheck className="h-3.5 w-3.5"/>Hire
        </Button>

        {/* Reject */}
        <Button size="sm"
          variant="outline"
          className={cn("gap-1.5 h-8 px-3 text-xs border",
            app.status === "rejected"
              ? "bg-red-600 text-white border-red-600 hover:bg-red-700"
              : "bg-red-50 text-red-700 border-red-200 hover:bg-red-600 hover:text-white hover:border-red-600"
          )}
          onClick={() => onStatusChange(app.id, "rejected")}
          disabled={app.status === "rejected"}>
          <X className="h-3.5 w-3.5"/>Reject
        </Button>

        {/* Status dropdown */}
        <Select value={app.status} onValueChange={(v) => onStatusChange(app.id, v as Status)}>
          <SelectTrigger className="w-[130px] h-8 text-xs"><SelectValue/></SelectTrigger>
          <SelectContent>
            <SelectItem value="applied">Applied</SelectItem>
            <SelectItem value="shortlisted">Shortlist</SelectItem>
            <SelectItem value="interview">Interview</SelectItem>
            <SelectItem value="accepted">Accept</SelectItem>
            <SelectItem value="rejected">Reject</SelectItem>
          </SelectContent>
        </Select>

        {/* Schedule button */}
        <Button size="sm"
          variant={interview ? "secondary" : "outline"}
          onClick={() => onOpenInterview(app.id, interview ?? null, app.profiles?.full_name)}
          className="gap-1.5 h-8 px-3 text-xs">
          {interview ? <CalendarClock className="h-3.5 w-3.5"/> : <CalendarPlus className="h-3.5 w-3.5"/>}
          {interview ? format(new Date(interview.scheduled_at), "MMM d, h:mm a") : "Schedule"}
        </Button>
      </div>

      {/* ── Interview badge — bottom corner, never overlaps ── */}
      {interview && (
        <div className="mt-3 flex justify-end">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-3 py-1">
            <CalendarClock className="h-3 w-3 shrink-0"/>
            Interview · {format(new Date(interview.scheduled_at), "MMM d, h:mm a")}
            {interview.type && <span className="capitalize text-amber-500">· {interview.type}</span>}
          </div>
        </div>
      )}

      {/* ── EXPANDED DETAIL ── */}
      {expanded && (
        <div className="mt-4 pt-4 border-t border-border space-y-4 text-sm">
          {sp?.bio && <p className="text-muted-foreground leading-relaxed">{sp.bio}</p>}

          <div className="flex flex-wrap gap-4">
            {sp?.education && (
              <div className="inline-flex items-center gap-2 text-muted-foreground">
                <GraduationCap className="h-4 w-4 shrink-0 text-primary/60"/>{sp.education}
              </div>
            )}
            {sp?.phone && (
              <div className="inline-flex items-center gap-2 text-muted-foreground">
                <Phone className="h-4 w-4 shrink-0 text-primary/60"/>{sp.phone}
              </div>
            )}
          </div>

          {/* Resume — always shown */}
          <div>
            <Button
              size="sm"
              variant="outline"
              className="gap-2"
              onClick={openResume}
              disabled={resumeLoading || !sp?.resume_url}
              title={sp?.resume_url ? "Open resume" : "No resume uploaded"}
            >
              {resumeLoading
                ? <Loader2 className="h-4 w-4 animate-spin"/>
                : <FileText className="h-4 w-4"/>
              }
              {sp?.resume_url ? "View Resume" : "No Resume"}
            </Button>
          </div>

          {sp?.skills?.length > 0 && (
            <div>
              <div className="font-semibold mb-2 text-foreground">Skills</div>
              <div className="flex flex-wrap gap-1.5">
                {sp.skills.map((s: string) => {
                  const has = requiredSkills.map((x) => x.toLowerCase()).includes(s.toLowerCase());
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
            </div>
          )}

          {sp?.projects && (
            <div>
              <div className="font-semibold mb-1 text-foreground">Projects</div>
              <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">{sp.projects}</p>
            </div>
          )}

          {app.cover_note && (
            <div>
              <div className="font-semibold mb-1 text-foreground">Cover note</div>
              <p className="text-muted-foreground whitespace-pre-wrap leading-relaxed">{app.cover_note}</p>
            </div>
          )}

          {app.ats_score > 0 && (
            <div className="rounded-lg border border-border bg-muted/30 p-4 space-y-3">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="font-semibold text-foreground flex items-center gap-1.5">
                  <Brain className="h-4 w-4 text-primary/70"/>ATS Analysis
                </div>
                <AtsDisplay score={app.ats_score}/>
                <MatchDisplay score={score}/>
              </div>

              {app.missing_skills?.length > 0 && (
                <div>
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1.5 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3 text-amber-500"/>Missing skills
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {app.missing_skills.map((s: string) => (
                      <Badge key={s} variant="outline" className="bg-red-50 text-red-700 border-red-200 text-xs">
                        {s}
                      </Badge>
                    ))}
                  </div>
                </div>
              )}

              {app.suggestions && (
                <div>
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">Suggestions</div>
                  <p className="text-xs text-muted-foreground leading-relaxed whitespace-pre-wrap">{app.suggestions}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Card>
  );
};

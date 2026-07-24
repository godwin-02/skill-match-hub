import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { TagInput } from "@/components/TagInput";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Loader2, Save, Upload, FileText, CheckCircle2, Camera, Share2, BadgeCheck, Sparkles, AlertCircle, TrendingUp, Wand2 } from "lucide-react";
import { extractPdfText } from "@/lib/pdfText";
import { scoreResume, type ResumeScoreResult } from "@/lib/resumeScore";
import { parseResume } from "@/lib/parseResume";

type Level = "entry" | "junior" | "mid" | "senior";

const StudentProfilePage = () => {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const avatarRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [fullName, setFullName] = useState("");
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [education, setEducation] = useState("");
  const [projects, setProjects] = useState("");
  const [level, setLevel] = useState<Level>("entry");
  const [roles, setRoles] = useState<string[]>([]);
  const [location, setLocation] = useState("");
  const [phone, setPhone] = useState("");
  const [resumeUrl, setResumeUrl] = useState<string | null>(null);
  const [resumeText, setResumeText] = useState<string>("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [openToWork, setOpenToWork] = useState(false);
  const [atsResult, setAtsResult] = useState<ResumeScoreResult | null>(null);
  const [scoring, setScoring] = useState(false);
  const [parsedPreview, setParsedPreview] = useState<ReturnType<typeof parseResume> | null>(null);
  const [showParsed, setShowParsed] = useState(false);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const [{ data: prof }, { data: sp }] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
        supabase.from("student_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      ]);
      setFullName(prof?.full_name ?? "");
      if (sp) {
        setHeadline(sp.headline ?? "");
        setBio(sp.bio ?? "");
        setSkills(sp.skills ?? []);
        setEducation(sp.education ?? "");
        setProjects(sp.projects ?? "");
        setLevel((sp.experience_level ?? "entry") as Level);
        setRoles(sp.preferred_roles ?? []);
        setLocation(sp.location ?? "");
        setPhone((sp as any).phone ?? "");
        setResumeUrl((sp as any).resume_url ?? null);
        setResumeText((sp as any).resume_text ?? "");
        setAvatarUrl((sp as any).avatar_url ?? null);
        setOpenToWork(!!(sp as any).open_to_work);
        // Auto-score existing resume
        if ((sp as any).resume_text) {
          setTimeout(() => {
            const result = scoreResume((sp as any).resume_text);
            setAtsResult(result);
          }, 200);
        }
      }
      setLoading(false);
    })();
  }, [user]);

  const onAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Image only", variant: "destructive" });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "Max 2MB", variant: "destructive" });
      return;
    }
    setUploadingAvatar(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `${user.id}/avatar.${ext}`;
      const { error } = await supabase.storage.from("avatars").upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
      const url = `${pub.publicUrl}?t=${Date.now()}`;
      await supabase.from("student_profiles").upsert({ user_id: user.id, avatar_url: url });
      setAvatarUrl(url);
      toast({ title: "Photo updated ✨" });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploadingAvatar(false);
      if (avatarRef.current) avatarRef.current.value = "";
    }
  };

  const toggleOpenToWork = async (val: boolean) => {
    if (!user) return;
    setOpenToWork(val);
    await supabase.from("student_profiles").upsert({ user_id: user.id, open_to_work: val });
    toast({ title: val ? "You're open to work 🟢" : "Open-to-work disabled" });
  };

  const copyShareLink = async () => {
    if (!user) return;
    const url = `${window.location.origin}/u/${user.id}`;
    await navigator.clipboard.writeText(url);
    toast({ title: "Link copied!", description: url });
  };

  const runAtsScore = (text: string) => {
    setScoring(true);
    // Small timeout so UI updates before heavy computation
    setTimeout(() => {
      const result = scoreResume(text);
      setAtsResult(result);
      // Save global_ats_score to DB
      if (user) {
        supabase.from("student_profiles").upsert({ user_id: user.id, global_ats_score: result.ats_score });
      }
      setScoring(false);
    }, 100);
  };

  const applyParsed = () => {
    if (!parsedPreview) return;
    if (!fullName && parsedPreview.name) setFullName(parsedPreview.name);
    if (!headline && parsedPreview.headline) setHeadline(parsedPreview.headline);
    if (!bio && parsedPreview.bio) setBio(parsedPreview.bio);
    if (!location && parsedPreview.location) setLocation(parsedPreview.location);
    if (!phone && parsedPreview.phone) setPhone(parsedPreview.phone);
    if (!education && parsedPreview.education) setEducation(parsedPreview.education);
    if (skills.length === 0 && parsedPreview.skills.length > 0) setSkills(parsedPreview.skills);
    if (!projects && parsedPreview.projects.length > 0) setProjects(parsedPreview.projects.join("\n\n"));
    setShowParsed(false);
    toast({ title: "Profile auto-filled ✨", description: "Review and save the extracted details." });
  };

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (file.type !== "application/pdf") {
      toast({ title: "PDF only", description: "Please upload a PDF resume.", variant: "destructive" });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 5MB.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const text = await extractPdfText(file);
      const path = `${user.id}/resume.pdf`;
      const { error: upErr } = await supabase.storage.from("resumes").upload(path, file, { upsert: true, contentType: "application/pdf" });
      if (upErr) throw upErr;
      const { error: updErr } = await supabase.from("student_profiles").upsert({
        user_id: user.id, resume_url: path, resume_text: text,
      });
      if (updErr) throw updErr;
      setResumeUrl(path);
      setResumeText(text);

      // Auto-parse and offer to fill profile fields
      const parsed = parseResume(text);
      setParsedPreview(parsed);
      setShowParsed(true);

      toast({ title: "Resume uploaded ✨", description: "We extracted your info — review the suggestions below." });
      runAtsScore(text);
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const downloadResume = async () => {
    if (!resumeUrl) return;
    const { data, error } = await supabase.storage.from("resumes").createSignedUrl(resumeUrl, 60);
    if (error || !data) {
      toast({ title: "Couldn't open file", variant: "destructive" });
      return;
    }
    window.open(data.signedUrl, "_blank");
  };

  const save = async () => {
    if (!user) return;
    setSaving(true);
    const [a, b] = await Promise.all([
      supabase.from("profiles").update({ full_name: fullName }).eq("id", user.id),
      supabase.from("student_profiles").upsert({
        user_id: user.id,
        headline, bio, skills, education, projects, phone,
        experience_level: level, preferred_roles: roles, location,
      }),
    ]);
    setSaving(false);
    if (a.error || b.error) {
      toast({ title: "Save failed", description: (a.error ?? b.error)?.message, variant: "destructive" });
    } else {
      toast({ title: "Profile saved 🎉" });
    }
  };

  if (loading) return <AppShell><div className="flex justify-center p-20"><Loader2 className="h-6 w-6 animate-spin"/></div></AppShell>;

  return (
    <AppShell>
      <div className="max-w-3xl space-y-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="font-display text-3xl font-bold">My profile</h1>
            <p className="text-muted-foreground">The richer your profile, the better your matches.</p>
          </div>
          <Button variant="outline" onClick={copyShareLink} className="gap-2">
            <Share2 className="h-4 w-4" /> Share profile
          </Button>
        </div>

        <Card className="p-6">
          <div className="flex items-center gap-5 flex-wrap">
            <div className="relative">
              <div className="h-20 w-20 rounded-2xl bg-muted overflow-hidden border-2 border-border flex items-center justify-center">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  <span className="font-display text-2xl font-bold text-muted-foreground">
                    {(fullName || "?").slice(0, 1).toUpperCase()}
                  </span>
                )}
              </div>
              <input ref={avatarRef} type="file" accept="image/*" hidden onChange={onAvatarUpload} />
              <button
                onClick={() => avatarRef.current?.click()}
                disabled={uploadingAvatar}
                className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-soft hover:scale-105 transition-smooth"
                aria-label="Change photo"
              >
                {uploadingAvatar ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
              </button>
            </div>
            <div className="flex-1 min-w-[200px]">
              <div className="font-display font-semibold">Profile photo</div>
              <p className="text-sm text-muted-foreground">A friendly face boosts response rates. Max 2MB.</p>
            </div>
            <div className="flex items-center gap-3 px-4 py-3 rounded-xl bg-muted/40 border border-border">
              <BadgeCheck className={openToWork ? "h-5 w-5 text-success" : "h-5 w-5 text-muted-foreground"} />
              <div>
                <div className="text-sm font-semibold">Open to work</div>
                <div className="text-xs text-muted-foreground">Show a green badge to companies</div>
              </div>
              <Switch checked={openToWork} onCheckedChange={toggleOpenToWork} />
            </div>
          </div>
        </Card>

        <Card className="p-6">
          <div className="flex items-start gap-4">
            <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <FileText className="h-6 w-6 text-primary"/>
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-display font-semibold">Resume (PDF)</div>
              <p className="text-sm text-muted-foreground">Powers AI ATS scoring on every job. Max 5MB.</p>
              {resumeUrl && (
                <div className="mt-2 inline-flex items-center gap-2 text-sm text-success">
                  <CheckCircle2 className="h-4 w-4"/> Resume uploaded
                  <Button variant="link" className="h-auto p-0 text-sm" onClick={downloadResume}>View</Button>
                </div>
              )}
            </div>
            <input ref={fileRef} type="file" accept="application/pdf" hidden onChange={onUpload}/>
            <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" className="gap-2">
              {uploading ? <Loader2 className="h-4 w-4 animate-spin"/> : <Upload className="h-4 w-4"/>}
              {resumeUrl ? "Replace" : "Upload"}
            </Button>
          </div>

          {/* Auto-fill banner — shown after upload */}
          {showParsed && parsedPreview && (
            <div className="mt-4 p-4 rounded-xl bg-primary/5 border border-primary/20 space-y-3">
              <div className="flex items-center gap-2">
                <Wand2 className="h-4 w-4 text-primary shrink-0"/>
                <span className="font-semibold text-sm">Resume parsed — auto-fill your profile?</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs text-muted-foreground">
                {parsedPreview.name && <div><span className="font-medium text-foreground">Name:</span> {parsedPreview.name}</div>}
                {parsedPreview.email && <div><span className="font-medium text-foreground">Email:</span> {parsedPreview.email}</div>}
                {parsedPreview.headline && <div><span className="font-medium text-foreground">Headline:</span> {parsedPreview.headline.slice(0, 60)}{parsedPreview.headline.length > 60 ? "…" : ""}</div>}
                {parsedPreview.location && <div><span className="font-medium text-foreground">Location:</span> {parsedPreview.location}</div>}
                {parsedPreview.phone && <div><span className="font-medium text-foreground">Phone:</span> {parsedPreview.phone}</div>}
                {parsedPreview.education && <div><span className="font-medium text-foreground">Education:</span> {parsedPreview.education.slice(0, 60)}{parsedPreview.education.length > 60 ? "…" : ""}</div>}
                {parsedPreview.linkedin && <div><span className="font-medium text-foreground">LinkedIn:</span> {parsedPreview.linkedin.replace("https://linkedin.com/in/", "")}</div>}
                {parsedPreview.github && <div><span className="font-medium text-foreground">GitHub:</span> {parsedPreview.github.replace("https://github.com/", "")}</div>}
                {parsedPreview.bio && <div className="sm:col-span-2"><span className="font-medium text-foreground">Summary:</span> {parsedPreview.bio.slice(0, 100)}{parsedPreview.bio.length > 100 ? "…" : ""}</div>}
                {parsedPreview.skills.length > 0 && <div className="sm:col-span-2"><span className="font-medium text-foreground">Skills ({parsedPreview.skills.length}):</span> {parsedPreview.skills.slice(0, 8).join(", ")}{parsedPreview.skills.length > 8 ? ` +${parsedPreview.skills.length - 8} more` : ""}</div>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={applyParsed} className="gap-1.5 gradient-primary text-primary-foreground border-0">
                  <Wand2 className="h-3.5 w-3.5"/>Apply to profile
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowParsed(false)}>Dismiss</Button>
              </div>
              <p className="text-xs text-muted-foreground">Only empty fields will be filled. You can edit everything before saving.</p>
            </div>
          )}

          {/* ATS Score Section */}
          <div className="mt-5 pt-5 border-t border-border">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary"/>
                <span className="font-semibold text-sm">Resume ATS Score</span>
              </div>
              <Button
                onClick={() => resumeText ? runAtsScore(resumeText) : toast({ title: "Upload your resume first", variant: "destructive" })}
                disabled={scoring}
                variant="outline"
                size="sm"
                className="gap-2"
              >
                {scoring ? <Loader2 className="h-3.5 w-3.5 animate-spin"/> : <TrendingUp className="h-3.5 w-3.5"/>}
                {atsResult ? "Re-check score" : "Check ATS score"}
              </Button>
            </div>

            {scoring && (
              <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin"/> Analysing your resume…
              </div>
            )}

            {atsResult && !scoring && (
              <div className="mt-4 space-y-4">
                {/* Score header */}
                <div className="flex items-center gap-4">
                  <div className={`h-20 w-20 rounded-2xl flex flex-col items-center justify-center shrink-0 font-display font-bold shadow-soft ${
                    atsResult.ats_score >= 85 ? "bg-success/15 text-success border-2 border-success/30" :
                    atsResult.ats_score >= 70 ? "bg-primary/10 text-primary border-2 border-primary/30" :
                    atsResult.ats_score >= 55 ? "bg-warning/15 text-warning border-2 border-warning/30" :
                    "bg-destructive/10 text-destructive border-2 border-destructive/30"
                  }`}>
                    <span className="text-3xl">{atsResult.ats_score}</span>
                    <span className="text-xs font-medium opacity-70">/ 100</span>
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className={`text-2xl font-display font-bold ${
                        atsResult.grade === "A" ? "text-success" :
                        atsResult.grade === "B" ? "text-primary" :
                        atsResult.grade === "C" ? "text-warning" : "text-destructive"
                      }`}>Grade {atsResult.grade}</span>
                    </div>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {atsResult.ats_score >= 85 ? "Excellent — your resume is ATS-ready!" :
                       atsResult.ats_score >= 70 ? "Good — a few improvements will make it stand out." :
                       atsResult.ats_score >= 55 ? "Fair — follow the suggestions below to improve." :
                       "Needs work — your resume may be filtered out by ATS systems."}
                    </p>
                  </div>
                </div>

                {/* Breakdown bars */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {[
                    { label: "Contact", score: atsResult.breakdown.contact, max: 10 },
                    { label: "Skills", score: atsResult.breakdown.skills, max: 25 },
                    { label: "Education", score: atsResult.breakdown.education, max: 15 },
                    { label: "Experience", score: atsResult.breakdown.experience, max: 25 },
                    { label: "Structure", score: atsResult.breakdown.structure, max: 15 },
                    { label: "Impact", score: atsResult.breakdown.impact, max: 10 },
                  ].map((b) => (
                    <div key={b.label} className="bg-muted/40 rounded-xl p-3">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-xs font-medium">{b.label}</span>
                        <span className="text-xs text-muted-foreground">{b.score}/{b.max}</span>
                      </div>
                      <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            b.score / b.max >= 0.8 ? "bg-success" :
                            b.score / b.max >= 0.6 ? "bg-primary" :
                            b.score / b.max >= 0.4 ? "bg-warning" : "bg-destructive"
                          }`}
                          style={{ width: `${(b.score / b.max) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                {/* Strengths */}
                {atsResult.strengths.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-success mb-2 flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5"/> Strengths
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {atsResult.strengths.map((s, i) => (
                        <Badge key={i} variant="outline" className="bg-success/10 text-success border-success/30 text-xs">{s}</Badge>
                      ))}
                    </div>
                  </div>
                )}

                {/* Suggestions */}
                {atsResult.suggestions.length > 0 && (
                  <div>
                    <div className="text-xs font-semibold text-warning mb-2 flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5"/> Suggestions to improve
                    </div>
                    <ul className="space-y-1.5">
                      {atsResult.suggestions.map((s, i) => (
                        <li key={i} className="text-sm text-muted-foreground flex gap-2">
                          <span className="text-warning mt-0.5 shrink-0">•</span>{s}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {!atsResult && !scoring && (
              <p className="mt-3 text-sm text-muted-foreground">
                {resumeText ? "Click 'Check ATS score' to analyse your resume." : "Upload your resume to get an instant ATS score."}
              </p>
            )}
          </div>
        </Card>

        <Card className="p-6 space-y-5">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Full name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={100}/>
            </div>
            <div className="space-y-1.5">
              <Label>Location</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bangalore, India / Remote" maxLength={100}/>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Phone (optional)</Label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30}/>
            </div>
            <div className="space-y-1.5">
              <Label>Experience level</Label>
              <Select value={level} onValueChange={(v) => setLevel(v as Level)}>
                <SelectTrigger><SelectValue/></SelectTrigger>
                <SelectContent>
                  <SelectItem value="entry">Entry / Fresher</SelectItem>
                  <SelectItem value="junior">Junior (0–2 yrs)</SelectItem>
                  <SelectItem value="mid">Mid (2–5 yrs)</SelectItem>
                  <SelectItem value="senior">Senior (5+ yrs)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Headline</Label>
            <Input value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="CS undergrad · Aspiring frontend engineer" maxLength={150}/>
          </div>
          <div className="space-y-1.5">
            <Label>Short bio</Label>
            <Textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} maxLength={500}/>
          </div>
          <div className="space-y-1.5">
            <Label>Education</Label>
            <Input value={education} onChange={(e) => setEducation(e.target.value)} placeholder="BTech CSE · IIT Madras" maxLength={200}/>
          </div>

          <TagInput label="Skills" value={skills} onChange={setSkills} placeholder="React, Python, MySQL…" hint="Press Enter or comma after each skill."/>
          <TagInput label="Preferred roles" value={roles} onChange={setRoles} placeholder="Frontend Engineer, Data Analyst…"/>

          <div className="space-y-1.5">
            <Label>Projects</Label>
            <Textarea value={projects} onChange={(e) => setProjects(e.target.value)} rows={4} placeholder="Briefly describe 1–3 projects you're proud of." maxLength={1500}/>
          </div>

          <Button onClick={save} disabled={saving} className="gradient-primary text-primary-foreground border-0 shadow-soft hover:shadow-glow transition-smooth">
            {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <><Save className="h-4 w-4 mr-2"/>Save profile</>}
          </Button>
        </Card>
      </div>
    </AppShell>
  );
};

export default StudentProfilePage;

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Loader2, Save, Upload, Building2, Trash2, BadgeCheck, Clock, ShieldCheck } from "lucide-react";
import { format } from "date-fns";

const CompanyProfilePage = () => {
  const { user } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [location, setLocation] = useState("");
  const [website, setWebsite] = useState("");
  const [description, setDescription] = useState("");
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [verified, setVerified] = useState(false);
  const [approvedAt, setApprovedAt] = useState<string | null>(null);
  const [verificationStatus, setVerificationStatus] = useState<"none" | "pending" | "approved" | "rejected">("none");
  const [requestingVerification, setRequestingVerification] = useState(false);

  const load = async () => {
    if (!user) return;
    const [{ data: cp }, { data: vr }] = await Promise.all([
      supabase.from("company_profiles").select("*").eq("user_id", user.id).maybeSingle(),
      supabase
        .from("company_verification_requests")
        .select("status, requested_at")
        .eq("company_id", user.id)
        .order("requested_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (cp) {
      setName(cp.company_name ?? "");
      setIndustry(cp.industry ?? "");
      setLocation(cp.location ?? "");
      setWebsite(cp.website ?? "");
      setDescription(cp.description ?? "");
      setLogoUrl(cp.logo_url ?? null);
      setVerified(cp.verified ?? false);
      setApprovedAt((cp as any).approved_at ?? null);
    }
    if (vr) {
      setVerificationStatus(vr.status as "pending" | "approved" | "rejected");
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [user]);

  const requestVerification = async () => {
    if (!user) return;
    setRequestingVerification(true);
    const { error } = await supabase
      .from("company_verification_requests")
      .insert({ company_id: user.id, status: "pending" });
    setRequestingVerification(false);
    if (error) {
      // Duplicate key means one already exists
      if (error.message?.includes("duplicate") || error.code === "23505") {
        toast({ title: "Request already submitted", description: "Your verification request is under review." });
      } else {
        toast({ title: "Request failed", description: error.message, variant: "destructive" });
      }
    } else {
      setVerificationStatus("pending");
      toast({ title: "Verification requested ✓", description: "An admin will review your request shortly." });
    }
  };

  const onUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    if (!file.type.startsWith("image/")) {
      toast({ title: "Image only", description: "Upload PNG, JPG or WEBP.", variant: "destructive" });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast({ title: "File too large", description: "Max 2MB.", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const path = `${user.id}/logo-${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from("company-logos").upload(path, file, {
        upsert: true, contentType: file.type, cacheControl: "3600",
      });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from("company-logos").getPublicUrl(path);
      const url = pub.publicUrl;
      const { error: updErr } = await supabase.from("company_profiles").upsert({
        user_id: user.id, company_name: name || "Company", logo_url: url,
      });
      if (updErr) throw updErr;
      setLogoUrl(url);
      toast({ title: "Logo updated 🎉" });
    } catch (err: any) {
      toast({ title: "Upload failed", description: err.message, variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeLogo = async () => {
    if (!user) return;
    const { error } = await supabase.from("company_profiles").update({ logo_url: null }).eq("user_id", user.id);
    if (error) toast({ title: "Remove failed", description: error.message, variant: "destructive" });
    else { setLogoUrl(null); toast({ title: "Logo removed" }); }
  };

  const save = async () => {
    if (!user) return;
    if (!name.trim()) { toast({ title: "Company name required", variant: "destructive" }); return; }
    setSaving(true);
    const { error } = await supabase.from("company_profiles").upsert({
      user_id: user.id,
      company_name: name.trim(),
      industry: industry.trim() || null,
      location: location.trim() || null,
      website: website.trim() || null,
      description: description.trim() || null,
    });
    setSaving(false);
    if (error) toast({ title: "Save failed", description: error.message, variant: "destructive" });
    else toast({ title: "Profile saved 🎉" });
  };

  if (loading) return <AppShell><div className="flex justify-center p-20"><Loader2 className="h-6 w-6 animate-spin"/></div></AppShell>;

  return (
    <AppShell>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="font-display text-3xl font-bold">Company profile</h1>
          <p className="text-muted-foreground">Shown to candidates on every job you post.</p>
        </div>

        {/* ── Verification status card ── */}
        {verified ? (
          <Card className="p-5 border-2 border-green-200 bg-green-50 dark:bg-green-950/20 dark:border-green-800 flex items-start gap-4">
            <BadgeCheck className="h-6 w-6 text-green-600 shrink-0 mt-0.5"/>
            <div className="flex-1">
              <div className="font-semibold text-green-700 dark:text-green-400">Verified Company</div>
              <div className="text-sm text-green-600 dark:text-green-500">
                Your company displays a verified badge to all candidates.
                {approvedAt && <> Verified since {format(new Date(approvedAt), "MMMM yyyy")}.</>}
              </div>
            </div>
          </Card>
        ) : verificationStatus === "pending" ? (
          <Card className="p-5 border-2 border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 flex items-start gap-4">
            <Clock className="h-6 w-6 text-amber-600 shrink-0 mt-0.5"/>
            <div>
              <div className="font-semibold text-amber-700 dark:text-amber-400">Verification Pending</div>
              <div className="text-sm text-amber-600 dark:text-amber-500">Your verification request is under admin review.</div>
            </div>
          </Card>
        ) : verificationStatus === "rejected" ? (
          <Card className="p-5 border-2 border-destructive/30 bg-destructive/5 flex items-start gap-4">
            <ShieldCheck className="h-6 w-6 text-destructive shrink-0 mt-0.5"/>
            <div className="flex-1">
              <div className="font-semibold text-destructive">Verification Not Approved</div>
              <div className="text-sm text-muted-foreground">Your previous request was not approved. You may submit a new request.</div>
            </div>
            <Button size="sm" onClick={requestVerification} disabled={requestingVerification} variant="outline">
              {requestingVerification ? <Loader2 className="h-4 w-4 animate-spin"/> : "Re-request"}
            </Button>
          </Card>
        ) : (
          <Card className="p-5 flex items-center gap-4">
            <ShieldCheck className="h-6 w-6 text-muted-foreground shrink-0"/>
            <div className="flex-1">
              <div className="font-semibold">Get Verified</div>
              <div className="text-sm text-muted-foreground">A verified badge increases candidate trust and visibility.</div>
            </div>
            <Button size="sm" onClick={requestVerification} disabled={requestingVerification} variant="outline" className="gap-2 shrink-0">
              {requestingVerification ? <Loader2 className="h-4 w-4 animate-spin"/> : <BadgeCheck className="h-4 w-4"/>}
              Request Verification
            </Button>
          </Card>
        )}

        {/* ── Logo ── */}
        <Card className="p-6">
          <div className="flex items-center gap-5 flex-wrap">
            <div className="h-20 w-20 rounded-2xl border-2 border-border bg-muted/40 flex items-center justify-center overflow-hidden shrink-0">
              {logoUrl
                ? <img src={logoUrl} alt={`${name || "Company"} logo`} className="h-full w-full object-cover"/>
                : <Building2 className="h-8 w-8 text-muted-foreground"/>
              }
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold">Company logo</div>
              <p className="text-sm text-muted-foreground">PNG, JPG or WEBP · max 2 MB · square works best.</p>
            </div>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={onUploadLogo}/>
            <div className="flex gap-2">
              {logoUrl && (
                <Button variant="ghost" size="icon" onClick={removeLogo} title="Remove logo" aria-label="Remove logo">
                  <Trash2 className="h-4 w-4"/>
                </Button>
              )}
              <Button onClick={() => fileRef.current?.click()} disabled={uploading} variant="outline" className="gap-2">
                {uploading ? <Loader2 className="h-4 w-4 animate-spin"/> : <Upload className="h-4 w-4"/>}
                {logoUrl ? "Replace" : "Upload"}
              </Button>
            </div>
          </div>
        </Card>

        {/* ── Details form ── */}
        <Card className="p-6 space-y-4">
          <div className="space-y-1.5">
            <Label>Company name *</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={150}/>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Industry</Label>
              <Input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="SaaS, Fintech, Healthcare…" maxLength={100}/>
            </div>
            <div className="space-y-1.5">
              <Label>Location</Label>
              <Input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Bangalore, India" maxLength={100}/>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Website</Label>
            <Input value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://..." maxLength={255}/>
          </div>
          <div className="space-y-1.5">
            <Label>Description</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={5} maxLength={2000}/>
          </div>
          <Button onClick={save} disabled={saving} className="gradient-primary text-primary-foreground border-0 shadow-soft hover:shadow-glow transition-smooth">
            {saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <><Save className="h-4 w-4 mr-2"/>Save profile</>}
          </Button>
        </Card>
      </div>
    </AppShell>
  );
};

export default CompanyProfilePage;

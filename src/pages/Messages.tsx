import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Loader2, Send, MessagesSquare, Building2,
  User as UserIcon, ArrowLeft, Briefcase,
  Paperclip, Check, CheckCheck, Download, X,
  AlertCircle, RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { formatDistanceToNow } from "date-fns";

/* ─────────────────────────── types ─────────────────────────── */

type Conversation = {
  application_id: string;
  job_title: string;
  other_name: string;
  other_id: string;
  last_message?: string;
  last_at?: string;
  unread: number;
  status?: string;
  company_name?: string;
};

type Message = {
  id: string;
  application_id: string;
  sender_id: string;
  body: string;
  read_at: string | null;
  created_at: string;
  // attachment fields (Task 2.4)
  attachment_url?: string | null;
  attachment_name?: string | null;
  attachment_size?: number | null;
  // optimistic state (Task 2.5)
  _pending?: boolean;
  _error?: boolean;
};

/* ─────── Task 2.1: deduplication helper ─────────────────────── */

/** Returns a new array with duplicate message ids removed (keeps first occurrence). */
export function dedupeMessages(msgs: Message[]): Message[] {
  const seen = new Set<string>();
  return msgs.filter((m) => {
    if (seen.has(m.id)) return false;
    seen.add(m.id);
    return true;
  });
}

/* ─────── Task 2.1: exponential back-off reconnect ───────────── */

const MIN_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

function nextBackoff(current: number): number {
  return Math.min(current * 2, MAX_BACKOFF_MS);
}

/* ─────── File size helper ────────────────────────────────────── */

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/* ─────────────────────── status pill ──────────────────────── */

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  applied:     { label: "Applied",     cls: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-800" },
  shortlisted: { label: "Shortlisted", cls: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950 dark:text-violet-300 dark:border-violet-800" },
  interview:   { label: "Interview",   cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800" },
  accepted:    { label: "Hired",       cls: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-800" },
  rejected:    { label: "Rejected",    cls: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800" },
};

const StatusPill = ({ status }: { status?: string }) => {
  if (!status) return null;
  const s = STATUS_LABELS[status] ?? STATUS_LABELS.applied;
  return (
    <span className={cn("inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border", s.cls)}>
      {s.label}
    </span>
  );
};

/* ──────────────────────── component ───────────────────────── */

const Messages = () => {
  const { applicationId: urlAppId } = useParams<{ applicationId?: string }>();
  const { user, role } = useAuth();
  const navigate = useNavigate();

  const [convos, setConvos]               = useState<Conversation[]>([]);
  const [convosLoading, setConvosLoading] = useState(true);
  const [active, setActive]               = useState<string | null>(urlAppId ?? null);
  const [messages, setMessages]           = useState<Message[]>([]);
  const [msgsLoading, setMsgsLoading]     = useState(false);
  const [draft, setDraft]                 = useState("");
  const [sending, setSending]             = useState(false);
  const [showMobileChat, setShowMobileChat] = useState(!!urlAppId);

  // Task 2.3: typing indicator
  const [otherTyping, setOtherTyping]     = useState(false);
  const typingTimerRef                    = useRef<ReturnType<typeof setTimeout> | null>(null);
  const presenceChannelRef                = useRef<ReturnType<typeof supabase.channel> | null>(null);

  // Task 2.4: file attachment
  const [attachFile, setAttachFile]       = useState<File | null>(null);
  const [uploading, setUploading]         = useState(false);
  const fileInputRef                      = useRef<HTMLInputElement>(null);

  // Task 2.1: backoff reconnect
  const backoffRef                        = useRef(MIN_BACKOFF_MS);
  const reconnectTimerRef                 = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  /* ── sync URL param → active when it changes ── */
  useEffect(() => {
    if (urlAppId && urlAppId !== active) {
      setActive(urlAppId);
      setShowMobileChat(true);
    }
  }, [urlAppId]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── load conversation list ──
     Re-runs whenever user OR role changes. role can start as null while auth
     is resolving; we simply skip the load until it settles.
  ── */
  const loadConvos = useCallback(async () => {
    if (!user || role === null) return;

    setConvosLoading(true);
    let apps: any[] = [];

    try {
      if (role === "student") {
        // Step 1: fetch applications (no embedded joins — avoids ambiguous FK error)
        const { data: appsData, error: appsErr } = await supabase
          .from("applications")
          .select("id, student_id, job_id, status")
          .eq("student_id", user.id)
          .order("applied_at", { ascending: false });

        if (appsErr) console.error("[Messages] student apps:", appsErr.message);
        const rawApps = appsData ?? [];

        if (rawApps.length === 0) {
          setConvos([]);
          setConvosLoading(false);
          return;
        }

        // Step 2: fetch jobs for those applications
        const jobIds = [...new Set(rawApps.map((a: any) => a.job_id))];
        const { data: jobsData, error: jobsErr } = await supabase
          .from("jobs")
          .select("id, title, company_id")
          .in("id", jobIds);

        if (jobsErr) console.error("[Messages] student jobs:", jobsErr.message);

        // Step 3: fetch company profiles for those jobs
        const companyIds = [...new Set((jobsData ?? []).map((j: any) => j.company_id))];
        const { data: cpData, error: cpErr } = await supabase
          .from("company_profiles")
          .select("user_id, company_name")
          .in("user_id", companyIds);

        if (cpErr) console.error("[Messages] company profiles:", cpErr.message);

        const jobMap: Record<string, any> = {};
        (jobsData ?? []).forEach((j: any) => { jobMap[j.id] = j; });
        const cpMap: Record<string, any> = {};
        (cpData ?? []).forEach((cp: any) => { cpMap[cp.user_id] = cp; });

        apps = rawApps.map((a: any) => {
          const job = jobMap[a.job_id] ?? null;
          const cp = job ? (cpMap[job.company_id] ?? null) : null;
          return {
            ...a,
            jobs: job ? { ...job, company_profiles: cp } : null,
          };
        });

      } else if (role === "company") {
        // Two-step to avoid relying on the jobs→company_profiles FK join
        const { data: jobsData, error: jobsErr } = await supabase
          .from("jobs")
          .select("id, title, company_id")
          .eq("company_id", user.id);

        if (jobsErr) console.error("[Messages] company jobs:", jobsErr.message);

        const jobIds = (jobsData ?? []).map((j: any) => j.id);
        if (jobIds.length === 0) {
          setConvos([]);
          setConvosLoading(false);
          return;
        }

        const jobMap: Record<string, any> = {};
        (jobsData ?? []).forEach((j: any) => {
          jobMap[j.id] = { ...j, company_profiles: { company_name: null, user_id: user.id } };
        });

        // Fetch company profile once
        const { data: cpData } = await supabase
          .from("company_profiles")
          .select("user_id, company_name")
          .eq("user_id", user.id)
          .maybeSingle();

        if (cpData) {
          Object.values(jobMap).forEach((j: any) => {
            j.company_profiles = cpData;
          });
        }

        // Step 2: fetch applications with student profiles (separate query)
        const { data: appsData, error: appsErr } = await supabase
          .from("applications")
          .select("id, student_id, job_id, status")
          .in("job_id", jobIds)
          .order("applied_at", { ascending: false });

        if (appsErr) console.error("[Messages] company apps:", appsErr.message);

        // Step 3: fetch profiles for the students
        const studentIds = [...new Set((appsData ?? []).map((a: any) => a.student_id))];
        const profileMap: Record<string, any> = {};
        if (studentIds.length > 0) {
          const { data: profilesData, error: profilesErr } = await supabase
            .from("profiles")
            .select("id, full_name, email")
            .in("id", studentIds);
          if (profilesErr) console.error("[Messages] profiles:", profilesErr.message);
          (profilesData ?? []).forEach((p: any) => { profileMap[p.id] = p; });
        }

        apps = (appsData ?? []).map((a: any) => ({
          ...a,
          jobs: jobMap[a.job_id] ?? null,
          profiles: profileMap[a.student_id] ?? null,
        }));

      } else {
        // Admin — fetch everything in separate queries to avoid FK ambiguity
        const { data: appsData, error: appsErr } = await supabase
          .from("applications")
          .select("id, student_id, job_id, status")
          .order("applied_at", { ascending: false })
          .limit(200);

        if (appsErr) console.error("[Messages] admin apps:", appsErr.message);
        const rawApps = appsData ?? [];

        if (rawApps.length === 0) {
          setConvos([]);
          setConvosLoading(false);
          return;
        }

        const jobIds = [...new Set(rawApps.map((a: any) => a.job_id))];
        const studentIds = [...new Set(rawApps.map((a: any) => a.student_id))];

        const [{ data: jobsData }, { data: profilesData }] = await Promise.all([
          supabase.from("jobs").select("id, title, company_id").in("id", jobIds),
          supabase.from("profiles").select("id, full_name, email").in("id", studentIds),
        ]);

        const jobMap: Record<string, any> = {};
        (jobsData ?? []).forEach((j: any) => { jobMap[j.id] = j; });
        const profileMap: Record<string, any> = {};
        (profilesData ?? []).forEach((p: any) => { profileMap[p.id] = p; });

        // Fetch company profiles for the companies referenced in jobs
        const companyIds = [...new Set((jobsData ?? []).map((j: any) => j.company_id))];
        const cpMap: Record<string, any> = {};
        if (companyIds.length > 0) {
          const { data: cp2 } = await supabase
            .from("company_profiles")
            .select("user_id, company_name")
            .in("user_id", companyIds);
          (cp2 ?? []).forEach((cp: any) => { cpMap[cp.user_id] = cp; });
        }

        apps = rawApps.map((a: any) => {
          const job = jobMap[a.job_id] ?? null;
          const cp = job ? (cpMap[job.company_id] ?? null) : null;
          return {
            ...a,
            jobs: job ? { ...job, company_profiles: cp } : null,
            profiles: profileMap[a.student_id] ?? null,
          };
        });
      }

      /* ── fetch last message + unread count per application ── */
      const ids = apps.map((a: any) => a.id);
      const lastByApp: Record<string, Message> = {};
      const unreadByApp: Record<string, number> = {};

      if (ids.length > 0) {
        const { data: msgs, error: msgErr } = await supabase
          .from("messages")
          .select("id, application_id, sender_id, body, read_at, created_at")
          .in("application_id", ids)
          .order("created_at", { ascending: false });

        if (msgErr) console.error("[Messages] msgs fetch:", msgErr.message);

        for (const m of msgs ?? []) {
          if (!lastByApp[m.application_id]) lastByApp[m.application_id] = m as Message;
          if (!m.read_at && m.sender_id !== user.id) {
            unreadByApp[m.application_id] = (unreadByApp[m.application_id] ?? 0) + 1;
          }
        }
      }

      /* ── build conversation objects ── */
      const list: Conversation[] = apps.map((a: any) => {
        const isStudent = role === "student";
        const cp = a.jobs?.company_profiles;

        const other_name = isStudent
          ? (cp?.company_name ?? "Company")
          : (a.profiles?.full_name || a.profiles?.email || "Candidate");

        // For students: link to company public profile via company_id
        // For companies: link to student public profile via student_id
        const other_id = isStudent
          ? (a.jobs?.company_id ?? "")
          : (a.student_id ?? "");

        const last = lastByApp[a.id];
        return {
          application_id: a.id,
          job_title: a.jobs?.title ?? "Job",
          other_name,
          other_id,
          last_message: last?.body,
          last_at: last?.created_at,
          unread: unreadByApp[a.id] ?? 0,
          status: a.status,
          company_name: cp?.company_name,
        };
      });

      // Sort: most recently messaged first, then by order received
      list.sort((a, b) => {
        if (a.last_at && b.last_at) return b.last_at.localeCompare(a.last_at);
        if (a.last_at) return -1;
        if (b.last_at) return 1;
        return 0;
      });

      setConvos(list);

      // Auto-select: URL param wins; otherwise pick first with messages, then first overall
      setActive((prev) => {
        if (urlAppId) return urlAppId;
        if (prev && list.some((c) => c.application_id === prev)) return prev;
        const firstWithMsg = list.find((c) => c.last_at);
        return firstWithMsg?.application_id ?? list[0]?.application_id ?? null;
      });

    } catch (err: any) {
      console.error("[Messages] loadConvos error:", err.message);
    } finally {
      setConvosLoading(false);
    }
  }, [user, role, urlAppId]);

  useEffect(() => {
    loadConvos();
  }, [loadConvos]);

  /* ── load messages for active conversation + realtime sub ── */
  useEffect(() => {
    if (!active || !user) return;
    let cancelled = false;

    setMsgsLoading(true);

    (async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("id, application_id, sender_id, body, read_at, created_at, attachment_url, attachment_name, attachment_size")
        .eq("application_id", active)
        .order("created_at", { ascending: true });

      if (error) console.error("[Messages] load msgs:", error.message);
      if (cancelled) return;

      const loaded = dedupeMessages((data ?? []) as Message[]);
      setMessages(loaded);
      setMsgsLoading(false);

      // Pre-fill draft for students opening an empty conversation directly
      if (loaded.length === 0 && role === "student" && urlAppId === active) {
        setDraft((prev) =>
          prev === ""
            ? "Hi, I have applied for this position and would like to know more about the opportunity. Thank you."
            : prev
        );
      }

      // Mark unread incoming messages as read
      if (loaded.some((m) => !m.read_at && m.sender_id !== user.id)) {
        await supabase
          .from("messages")
          .update({ read_at: new Date().toISOString() })
          .eq("application_id", active)
          .neq("sender_id", user.id)
          .is("read_at", null);
        setConvos((cs) =>
          cs.map((c) => c.application_id === active ? { ...c, unread: 0 } : c)
        );
      }
    })();

    /* ── Task 2.1: realtime subscription with exponential backoff ── */
    backoffRef.current = MIN_BACKOFF_MS;

    const subscribeChannel = () => {
      const channel = supabase
        .channel(`msgs-${active}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages",
            filter: `application_id=eq.${active}`,
          },
          (payload) => {
            const m = payload.new as Message;
            setMessages((prev) => dedupeMessages([...prev, m]));
            setConvos((cs) =>
              cs.map((c) =>
                c.application_id === active
                  ? { ...c, last_message: m.body, last_at: m.created_at }
                  : c
              )
            );
            if (m.sender_id !== user.id) {
              supabase
                .from("messages")
                .update({ read_at: new Date().toISOString() })
                .eq("id", m.id);
            }
          }
        )
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "messages",
            filter: `application_id=eq.${active}`,
          },
          (payload) => {
            const updated = payload.new as Message;
            setMessages((prev) =>
              prev.map((m) => m.id === updated.id ? { ...m, read_at: updated.read_at } : m)
            );
          }
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR") {
            console.warn("[Messages] channel error — reconnecting in", backoffRef.current, "ms");
            supabase.removeChannel(channel);
            reconnectTimerRef.current = setTimeout(() => {
              if (!cancelled) {
                backoffRef.current = nextBackoff(backoffRef.current);
                subscribeChannel();
              }
            }, backoffRef.current);
          } else if (status === "SUBSCRIBED") {
            backoffRef.current = MIN_BACKOFF_MS; // reset on success
          }
        });

      return channel;
    };

    const chan = subscribeChannel();

    /* ── Task 2.3: Presence-based typing indicator ── */
    const presenceChan = supabase.channel(`typing-${active}`, {
      config: { presence: { key: user.id } },
    });

    presenceChan
      .on("presence", { event: "sync" }, () => {
        const state = presenceChan.presenceState<{ typing: boolean }>();
        const othersTyping = Object.entries(state)
          .filter(([key]) => key !== user.id)
          .some(([, val]) => (val as Array<{ typing: boolean }>)[0]?.typing);
        setOtherTyping(othersTyping);
        // auto-clear after 3 s
        if (othersTyping) {
          if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
          typingTimerRef.current = setTimeout(() => setOtherTyping(false), 3_000);
        }
      })
      .subscribe();

    presenceChannelRef.current = presenceChan;

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      supabase.removeChannel(chan);
      supabase.removeChannel(presenceChan);
      presenceChannelRef.current = null;
      setOtherTyping(false);
    };
  }, [active, user]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── scroll to bottom on new messages ── */
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  /* ── derived ── */
  const activeConvo = useMemo(
    () => convos.find((c) => c.application_id === active) ?? null,
    [convos, active]
  );

  /* ── actions ── */
  const selectConvo = (appId: string) => {
    setActive(appId);
    setShowMobileChat(true);
    navigate(`/messages/${appId}`, { replace: true });
  };

  /* ── Task 2.3: broadcast typing presence ── */
  const broadcastTyping = useCallback(() => {
    if (presenceChannelRef.current && user) {
      presenceChannelRef.current.track({ typing: true });
    }
  }, [user]);

  /* ── Task 2.4 + 2.5: send with optimistic update + attachment ── */
  const send = async (retryMsg?: Message) => {
    if (!user || !active) return;

    const bodyText = retryMsg ? retryMsg.body : draft.trim();
    if (!bodyText && !attachFile) return;

    const tempId = retryMsg?.id ?? `temp-${Date.now()}`;
    setSending(true);

    // If retrying, mark optimistic msg as no longer errored
    if (retryMsg) {
      setMessages((prev) =>
        prev.map((m) => m.id === tempId ? { ...m, _error: false, _pending: true } : m)
      );
    } else {
      setDraft("");
      // Optimistic insert
      const optimistic: Message = {
        id: tempId,
        application_id: active,
        sender_id: user.id,
        body: bodyText,
        read_at: null,
        created_at: new Date().toISOString(),
        _pending: true,
      };
      setMessages((prev) => dedupeMessages([...prev, optimistic]));
    }

    try {
      let attachment_url: string | null = null;
      let attachment_name: string | null = null;
      let attachment_size: number | null = null;

      // Task 2.4: upload attachment if present
      if (attachFile) {
        setUploading(true);
        const ext = attachFile.name.split('.').pop();
        const path = `${user.id}/${Date.now()}-${attachFile.name}`;
        const { data: uploadData, error: uploadErr } = await supabase.storage
          .from("message-attachments")
          .upload(path, attachFile, { upsert: false });

        setUploading(false);

        if (uploadErr) throw new Error(`Upload failed: ${uploadErr.message}`);

        const { data: urlData } = supabase.storage
          .from("message-attachments")
          .getPublicUrl(uploadData.path);

        attachment_url = urlData.publicUrl;
        attachment_name = attachFile.name;
        attachment_size = attachFile.size;
        setAttachFile(null);
      }

      const { error } = await supabase.from("messages").insert({
        application_id: active,
        sender_id: user.id,
        body: bodyText,
        ...(attachment_url && { attachment_url, attachment_name, attachment_size }),
      });

      if (error) throw new Error(error.message);

      // Remove optimistic message (realtime will add the real one)
      setMessages((prev) => prev.filter((m) => m.id !== tempId));

    } catch (err: any) {
      toast({ title: "Couldn't send", description: err.message, variant: "destructive" });
      // Mark as error for retry
      setMessages((prev) =>
        prev.map((m) => m.id === tempId ? { ...m, _pending: false, _error: true } : m)
      );
      if (!retryMsg) setDraft(bodyText); // restore draft on fresh-send failure
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const handleDraftChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setDraft(e.target.value);
    broadcastTyping();
  };

  /* ── Task 2.4: file attachment validation ── */
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ["application/pdf", "image/jpeg", "image/png", "image/gif", "image/webp",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
    if (!allowed.includes(file.type)) {
      toast({ title: "Unsupported file type", description: "Please attach a PDF, image, or DOCX.", variant: "destructive" });
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Attachments must be under 10 MB.", variant: "destructive" });
      return;
    }
    setAttachFile(file);
  };

  /* ─────────────────────────── render ─────────────────────────── */

  return (
    <AppShell>
      {/*
        Negative margins cancel out AppShell <main>'s padding so the chat
        fills edge-to-edge. The explicit height uses dvh (dynamic viewport
        height) with a fallback to vh, minus the sticky header (4rem = 64px).
      */}
      <div
        className="-m-4 sm:-m-6 lg:-m-10 flex flex-col"
        style={{ height: "calc(100dvh - 4rem)", minHeight: 0 }}
      >
        <div className="flex-1 grid grid-cols-1 md:grid-cols-[300px_1fr] overflow-hidden min-h-0">

          {/* ══════════ Conversation list ══════════ */}
          <div className={cn(
            "flex flex-col border-r border-border bg-card overflow-hidden",
            showMobileChat && "hidden md:flex"
          )}>
            {/* Header */}
            <div className="px-4 py-3 border-b border-border flex items-center gap-2 shrink-0">
              <MessagesSquare className="h-4 w-4 text-primary" />
              <h2 className="font-semibold text-sm flex-1">Messages</h2>
              {convos.some((c) => c.unread > 0) && (
                <span className="text-[10px] bg-primary text-primary-foreground rounded-full px-1.5 py-0.5 font-bold">
                  {convos.reduce((s, c) => s + c.unread, 0)}
                </span>
              )}
            </div>

            {/* List */}
            <ScrollArea className="flex-1">
              {convosLoading ? (
                <div className="p-8 flex justify-center">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : convos.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <MessagesSquare className="h-10 w-10 mx-auto text-muted-foreground opacity-25" />
                  <p className="text-sm text-muted-foreground font-medium">No conversations yet.</p>
                  <p className="text-xs text-muted-foreground">
                    {role === "student"
                      ? "Apply to a job to start chatting with a company."
                      : "You'll see messages here once candidates apply."}
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {convos.map((c) => (
                    <li key={c.application_id}>
                      <button
                        onClick={() => selectConvo(c.application_id)}
                        className={cn(
                          "w-full text-left px-4 py-3 hover:bg-muted/40 transition-colors flex gap-3 items-start",
                          active === c.application_id && "bg-muted/60"
                        )}
                      >
                        <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0 mt-0.5">
                          {role === "student"
                            ? <Building2 className="h-4 w-4 text-primary" />
                            : <UserIcon className="h-4 w-4 text-primary" />
                          }
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className={cn(
                              "text-sm truncate",
                              c.unread > 0 ? "font-semibold text-foreground" : "font-medium"
                            )}>
                              {c.other_name}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {c.last_at && (
                                <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                                  {formatDistanceToNow(new Date(c.last_at), { addSuffix: false })}
                                </span>
                              )}
                              {c.unread > 0 && (
                                <span className="text-[10px] bg-primary text-primary-foreground rounded-full px-1.5 py-0.5 font-bold min-w-[1.2rem] text-center">
                                  {c.unread}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-xs text-muted-foreground truncate mt-0.5">{c.job_title}</div>
                          {c.last_message && (
                            <div className={cn(
                              "text-xs truncate mt-0.5",
                              c.unread > 0 ? "text-foreground font-medium" : "text-muted-foreground"
                            )}>
                              {c.last_message}
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </ScrollArea>
          </div>

          {/* ══════════ Chat panel ══════════ */}
          <div className={cn(
            "flex flex-col bg-card overflow-hidden min-h-0",
            !showMobileChat && "hidden md:flex"
          )}>
            {!activeConvo ? (
              /* Empty state — shown when no conversation is selected or still loading */
              <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground p-8 text-center gap-4">
                {convosLoading ? (
                  <Loader2 className="h-8 w-8 animate-spin" />
                ) : (
                  <>
                    <MessagesSquare className="h-14 w-14 opacity-10" />
                    <div>
                      <p className="font-medium text-sm">No conversation selected</p>
                      <p className="text-xs mt-1 opacity-60">
                        {convos.length > 0
                          ? "Select a conversation from the list."
                          : "Your conversations will appear here."}
                      </p>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                {/* Chat header */}
                <div className="px-4 py-3 border-b border-border flex items-center gap-3 shrink-0 bg-card">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 md:hidden shrink-0"
                    onClick={() => setShowMobileChat(false)}
                    aria-label="Back"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </Button>

                  <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                    {role === "student"
                      ? <Building2 className="h-4 w-4 text-primary" />
                      : <UserIcon className="h-4 w-4 text-primary" />
                    }
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-sm truncate">{activeConvo.other_name}</div>
                    <div className="flex items-center gap-2 flex-wrap mt-0.5">
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-1 truncate max-w-xs">
                        <Briefcase className="h-3 w-3 shrink-0" />
                        {activeConvo.job_title}
                      </span>
                      <StatusPill status={activeConvo.status} />
                    </div>
                  </div>

                  {activeConvo.other_id && (
                    <Button asChild variant="outline" size="sm" className="shrink-0 h-8 text-xs">
                      <Link to={
                        role === "student"
                          ? `/c/${activeConvo.other_id}`
                          : `/u/${activeConvo.other_id}`
                      }>
                        View profile
                      </Link>
                    </Button>
                  )}
                </div>

                {/* Messages area */}
                <div
                  ref={scrollRef}
                  className="flex-1 overflow-y-auto px-4 py-3 bg-muted/10 min-h-0"
                >
                  {msgsLoading ? (
                    <div className="flex justify-center pt-10">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="text-center text-xs text-muted-foreground pt-10">
                      No messages yet — say hi 👋
                    </div>
                  ) : (
                    <div className="space-y-0.5">
                      {messages.map((m, i) => {
                        const mine = m.sender_id === user?.id;
                        const prev = messages[i - 1];
                        const newGroup = !prev || prev.sender_id !== m.sender_id;
                        const msgDate = new Date(m.created_at);
                        const prevDate = prev ? new Date(prev.created_at) : null;
                        const showDateDivider =
                          !prevDate || msgDate.toDateString() !== prevDate.toDateString();

                        return (
                          <div key={m.id}>
                            {showDateDivider && (
                              <div className="flex items-center gap-3 my-4">
                                <div className="flex-1 h-px bg-border" />
                                <span className="text-[10px] text-muted-foreground font-medium whitespace-nowrap">
                                  {msgDate.toLocaleDateString([], {
                                    month: "short",
                                    day: "numeric",
                                    year:
                                      msgDate.getFullYear() !== new Date().getFullYear()
                                        ? "numeric"
                                        : undefined,
                                  })}
                                </span>
                                <div className="flex-1 h-px bg-border" />
                              </div>
                            )}
                            <div
                              className={cn(
                                "flex",
                                mine ? "justify-end" : "justify-start",
                                newGroup && !showDateDivider ? "mt-3" : "mt-0.5"
                              )}
                            >
                              <div
                                className={cn(
                                  "max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm whitespace-pre-wrap break-words",
                                  mine
                                    ? "bg-primary text-primary-foreground rounded-br-sm"
                                    : "bg-background border border-border rounded-bl-sm",
                                  m._pending && "opacity-60",
                                  m._error && "border-red-400 bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-300"
                                )}
                              >
                                {m.body}

                                {/* Task 2.4: attachment chip */}
                                {m.attachment_url && (
                                  <a
                                    href={m.attachment_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className={cn(
                                      "mt-1.5 flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium",
                                      mine
                                        ? "bg-primary-foreground/10 text-primary-foreground hover:bg-primary-foreground/20"
                                        : "bg-muted hover:bg-muted/80 text-foreground"
                                    )}
                                  >
                                    <Download className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span className="truncate max-w-[180px]">{m.attachment_name ?? "Attachment"}</span>
                                    {m.attachment_size != null && (
                                      <span className="shrink-0 opacity-60">({formatBytes(m.attachment_size)})</span>
                                    )}
                                  </a>
                                )}

                                <div className={cn(
                                  "text-[10px] mt-0.5 flex items-center justify-end gap-1",
                                  mine ? "text-primary-foreground/70" : "text-muted-foreground"
                                )}>
                                  {msgDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}

                                  {/* Task 2.2: read-receipt ticks (own messages only) */}
                                  {mine && !m._pending && !m._error && (
                                    m.read_at
                                      ? <CheckCheck className="h-3 w-3" aria-label="Read" />
                                      : <Check className="h-3 w-3" aria-label="Delivered" />
                                  )}

                                  {/* Task 2.5: error + retry */}
                                  {mine && m._error && (
                                    <button
                                      onClick={() => send(m)}
                                      className="flex items-center gap-0.5 text-red-600 dark:text-red-400 hover:underline"
                                      aria-label="Retry sending message"
                                    >
                                      <AlertCircle className="h-3 w-3" />
                                      <span>Retry</span>
                                      <RefreshCw className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Task 2.3: typing indicator */}
                      {otherTyping && (
                        <div className="flex justify-start mt-2">
                          <div className="bg-background border border-border rounded-2xl rounded-bl-sm px-3.5 py-2 text-xs text-muted-foreground italic">
                            {activeConvo?.other_name ?? "The other person"} is typing…
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Input bar */}
                <form
                  onSubmit={(e) => { e.preventDefault(); send(); }}
                  className="px-3 py-2.5 border-t border-border bg-background shrink-0"
                >
                  {/* Task 2.4: attachment preview */}
                  {attachFile && (
                    <div className="flex items-center gap-2 mb-2 px-1">
                      <div className="flex items-center gap-2 bg-muted rounded-lg px-3 py-1.5 text-xs flex-1 min-w-0">
                        <Paperclip className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
                        <span className="truncate">{attachFile.name}</span>
                        <span className="text-muted-foreground shrink-0">({formatBytes(attachFile.size)})</span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 shrink-0"
                        onClick={() => setAttachFile(null)}
                        aria-label="Remove attachment"
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                  <div className="flex items-center gap-2">
                    {/* Hidden file input */}
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.gif,.webp,.docx,application/pdf,image/*,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                      className="hidden"
                      onChange={handleFileSelect}
                      aria-label="Attach file"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Attach file (PDF, image, or DOCX, max 10 MB)"
                      disabled={sending || uploading}
                    >
                      {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
                    </Button>
                    <Input
                      value={draft}
                      onChange={handleDraftChange}
                      onKeyDown={handleKeyDown}
                      placeholder="Type a message… (Enter to send)"
                      maxLength={4000}
                      disabled={sending}
                      className="flex-1"
                      aria-label="Message input"
                    />
                    <Button
                      type="submit"
                      disabled={(!draft.trim() && !attachFile) || sending}
                      size="icon"
                      className="gradient-primary text-primary-foreground border-0 shrink-0"
                      aria-label="Send message"
                    >
                      {sending
                        ? <Loader2 className="h-4 w-4 animate-spin" />
                        : <Send className="h-4 w-4" />
                      }
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
};

export default Messages;

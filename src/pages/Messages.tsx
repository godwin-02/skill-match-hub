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
};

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
        const { data, error } = await supabase
          .from("applications")
          .select(`
            id, student_id, job_id, status,
            jobs(id, title, company_id, company_profiles(company_name, user_id)),
            profiles:student_id(full_name, email)
          `)
          .eq("student_id", user.id)
          .order("applied_at", { ascending: false });

        if (error) console.error("[Messages] student apps:", error.message);
        apps = data ?? [];

      } else if (role === "company") {
        // Two-step to avoid relying on the jobs→company_profiles FK join
        const { data: jobsData, error: jobsErr } = await supabase
          .from("jobs")
          .select("id, title, company_id, company_profiles(company_name, user_id)")
          .eq("company_id", user.id);

        if (jobsErr) console.error("[Messages] company jobs:", jobsErr.message);

        const jobIds = (jobsData ?? []).map((j: any) => j.id);
        if (jobIds.length === 0) {
          setConvos([]);
          setConvosLoading(false);
          return;
        }

        const jobMap: Record<string, any> = {};
        (jobsData ?? []).forEach((j: any) => { jobMap[j.id] = j; });

        const { data, error } = await supabase
          .from("applications")
          .select(`
            id, student_id, job_id, status,
            profiles:student_id(full_name, email)
          `)
          .in("job_id", jobIds)
          .order("applied_at", { ascending: false });

        if (error) console.error("[Messages] company apps:", error.message);

        // Attach job data manually so we don't depend on PostgREST FK resolution
        apps = (data ?? []).map((a: any) => ({
          ...a,
          jobs: jobMap[a.job_id] ?? null,
        }));

      } else {
        // Admin
        const { data } = await supabase
          .from("applications")
          .select(`
            id, student_id, job_id, status,
            jobs(id, title, company_id, company_profiles(company_name, user_id)),
            profiles:student_id(full_name, email)
          `)
          .order("applied_at", { ascending: false })
          .limit(200);
        apps = data ?? [];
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

        // For students: link to company public profile (company_profiles.user_id)
        // For companies: link to student public profile (student_id)
        const other_id = isStudent
          ? (cp?.user_id ?? a.jobs?.company_id ?? "")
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
        .select("id, application_id, sender_id, body, read_at, created_at")
        .eq("application_id", active)
        .order("created_at", { ascending: true });

      if (error) console.error("[Messages] load msgs:", error.message);
      if (cancelled) return;

      const loaded = (data ?? []) as Message[];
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

    /* ── realtime subscription ── */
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
          setMessages((prev) =>
            prev.some((x) => x.id === m.id) ? prev : [...prev, m]
          );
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
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") {
          console.warn("[Messages] realtime channel error for", active);
        }
      });

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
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

  const send = async () => {
    if (!user || !active || !draft.trim()) return;
    setSending(true);
    const body = draft.trim();
    setDraft("");
    const { error } = await supabase.from("messages").insert({
      application_id: active,
      sender_id: user.id,
      body,
    });
    setSending(false);
    if (error) {
      toast({ title: "Couldn't send", description: error.message, variant: "destructive" });
      setDraft(body);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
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
                                    : "bg-background border border-border rounded-bl-sm"
                                )}
                              >
                                {m.body}
                                <div
                                  className={cn(
                                    "text-[10px] mt-0.5 opacity-60 text-right",
                                    mine ? "text-primary-foreground" : "text-muted-foreground"
                                  )}
                                >
                                  {msgDate.toLocaleTimeString([], {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                  {mine && m.read_at && " · Read"}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Input bar */}
                <form
                  onSubmit={(e) => { e.preventDefault(); send(); }}
                  className="px-3 py-2.5 border-t border-border flex items-center gap-2 bg-background shrink-0"
                >
                  <Input
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Type a message… (Enter to send)"
                    maxLength={4000}
                    disabled={sending}
                    className="flex-1"
                    aria-label="Message input"
                  />
                  <Button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    size="icon"
                    className="gradient-primary text-primary-foreground border-0 shrink-0"
                    aria-label="Send message"
                  >
                    {sending
                      ? <Loader2 className="h-4 w-4 animate-spin" />
                      : <Send className="h-4 w-4" />
                    }
                  </Button>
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

import { useEffect, useRef, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppShell } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, ArrowLeft, Send, AlertCircle } from "lucide-react";
import { format, isToday, isYesterday, isSameDay } from "date-fns";
import { toast } from "@/hooks/use-toast";

interface Message {
  id: string;
  application_id: string;
  sender_id: string;
  receiver_id: string | null;
  message: string;
  created_at: string;
  read_at: string | null;
  is_read: boolean;
}

interface AppInfo {
  id: string;
  student_id: string;
  company_id: string;   // derived from jobs.company_id
  jobs: {
    id: string;
    title: string;
    company_id: string;
    company_profiles: { company_name: string } | null;
  } | null;
  profiles: { full_name: string } | null;
}

function dayLabel(date: Date): string {
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "MMMM d, yyyy");
}

const POLL_INTERVAL = 4000;

const ChatPage = () => {
  const { applicationId } = useParams<{ applicationId: string }>();
  const { user } = useAuth();

  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Fetch application + related info ──────────────────────────────────────
  useEffect(() => {
    if (!applicationId) return;
    supabase
      .from("applications")
      .select("id, student_id, jobs(id, title, company_id)")
      .eq("id", applicationId)
      .maybeSingle()
      .then(async ({ data, error: err }) => {
        if (err) {
          console.error("Application fetch error:", err);
          setError("Could not load chat. Please try again.");
          setLoading(false);
          return;
        }
        if (!data) {
          setError("Application not found.");
          setLoading(false);
          return;
        }
        const app = data as any;
        const companyId = app.jobs?.company_id ?? null;

        const [{ data: cp }, { data: prof }] = await Promise.all([
          companyId
            ? supabase.from("company_profiles").select("company_name").eq("user_id", companyId).maybeSingle()
            : Promise.resolve({ data: null }),
          supabase.from("profiles").select("full_name").eq("id", app.student_id).maybeSingle(),
        ]);

        setAppInfo({
          ...app,
          company_id: companyId,
          jobs: app.jobs ? { ...app.jobs, company_profiles: cp ?? null } : null,
          profiles: prof ?? null,
        } as AppInfo);
      });
  }, [applicationId]);

  // ── Fetch messages ─────────────────────────────────────────────────────────
  const fetchMessages = useCallback(async () => {
    if (!applicationId) return;
    const { data, error: err } = await supabase
      .from("chat_messages")
      .select("*")
      .eq("application_id", applicationId)
      .order("created_at", { ascending: true });

    if (err) {
      console.error("Chat fetch error:", err);
      // 404 / PGRST116 = table not found or no rows — show friendly message
      if (err.code === "PGRST116" || err.message?.includes("not found") || err.message?.includes("404")) {
        setError("Chat is not available yet. Please contact support.");
      }
      setLoading(false);
      return;
    }

    if (data) setMessages(data as Message[]);
    setLoading(false);
  }, [applicationId]);

  // ── Mark messages as read ──────────────────────────────────────────────────
  const markRead = useCallback(async (msgs: Message[]) => {
    if (!user) return;
    const unread = msgs
      .filter((m) => m.sender_id !== user.id && !m.read_at)
      .map((m) => m.id);
    if (unread.length === 0) return;
    await supabase
      .from("chat_messages")
      .update({ read_at: new Date().toISOString(), is_read: true })
      .in("id", unread);
  }, [user]);

  // ── Initial load + polling ─────────────────────────────────────────────────
  useEffect(() => {
    fetchMessages();
    pollRef.current = setInterval(async () => {
      if (!applicationId) return;
      const { data } = await supabase
        .from("chat_messages")
        .select("*")
        .eq("application_id", applicationId)
        .order("created_at", { ascending: true });
      if (data) {
        setMessages(data as Message[]);
        markRead(data as Message[]);
      }
    }, POLL_INTERVAL);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [applicationId, fetchMessages, markRead]);

  // Mark read on initial load
  useEffect(() => {
    if (messages.length > 0) markRead(messages);
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Send message ───────────────────────────────────────────────────────────
  const send = async () => {
    const trimmed = text.trim();
    if (!trimmed || !user || !applicationId || !appInfo) return;

    // Determine receiver: if I'm the student, receiver is the company; vice versa
    const isStudent = user.id === appInfo.student_id;
    const receiverId = isStudent ? appInfo.company_id : appInfo.student_id;

    setSending(true);
    const { error: err } = await supabase.from("chat_messages").insert({
      application_id: applicationId,
      sender_id: user.id,
      receiver_id: receiverId ?? null,
      message: trimmed,
      is_read: false,
    });
    setSending(false);

    if (err) {
      console.error("Chat send error:", err);
      const friendly =
        err.message?.includes("not found") || err.message?.includes("404")
          ? "Chat table not found. Please run the database migration."
          : err.message?.includes("policy") || err.code === "42501"
          ? "Permission denied. You may not be part of this application."
          : err.message ?? "Unknown error";
      toast({ title: "Couldn't send message", description: friendly, variant: "destructive" });
      return;
    }

    setText("");
    fetchMessages();
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <AppShell>
        <div className="flex justify-center p-20">
          <Loader2 className="h-6 w-6 animate-spin"/>
        </div>
      </AppShell>
    );
  }

  if (error) {
    return (
      <AppShell>
        <div className="max-w-2xl mx-auto mt-12 flex flex-col items-center gap-4 text-center">
          <AlertCircle className="h-10 w-10 text-destructive opacity-70"/>
          <p className="text-muted-foreground">{error}</p>
          <Button variant="outline" asChild>
            <Link to={appInfo ? (user?.id === appInfo.student_id ? "/applications" : "/company/applicants") : "/"}>
              <ArrowLeft className="h-4 w-4 mr-1"/>Go back
            </Link>
          </Button>
        </div>
      </AppShell>
    );
  }

  if (!appInfo) {
    return (
      <AppShell>
        <div className="text-center p-12 text-muted-foreground">Application not found.</div>
      </AppShell>
    );
  }

  const jobTitle    = appInfo.jobs?.title ?? "Job";
  const companyName = appInfo.jobs?.company_profiles?.company_name ?? "Company";
  const studentName = appInfo.profiles?.full_name ?? "Student";
  const isStudent   = user?.id === appInfo.student_id;
  const backHref    = isStudent
    ? "/applications"
    : `/company/jobs/${appInfo.jobs?.id}/applicants`;

  // Group messages by day
  const grouped: { label: string; msgs: Message[] }[] = [];
  messages.forEach((m) => {
    const d = new Date(m.created_at);
    const last = grouped[grouped.length - 1];
    if (!last || !isSameDay(new Date(last.msgs[0].created_at), d)) {
      grouped.push({ label: dayLabel(d), msgs: [m] });
    } else {
      last.msgs.push(m);
    }
  });

  return (
    <AppShell>
      <div className="flex flex-col h-[calc(100vh-8rem)] max-w-2xl mx-auto">

        {/* Header */}
        <div className="flex items-center gap-3 pb-4 border-b border-border shrink-0">
          <Button variant="ghost" size="icon" asChild>
            <Link to={backHref}><ArrowLeft className="h-4 w-4"/></Link>
          </Button>
          <div className="flex-1 min-w-0">
            <div className="font-display font-bold text-lg leading-tight truncate">{jobTitle}</div>
            <div className="text-sm text-muted-foreground truncate">
              {isStudent ? companyName : studentName}
            </div>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto py-4 space-y-6">
          {messages.length === 0 && (
            <div className="text-center text-muted-foreground text-sm pt-10">
              No messages yet. Start the conversation!
            </div>
          )}
          {grouped.map((group) => (
            <div key={group.label}>
              <div className="flex items-center gap-3 mb-4">
                <div className="flex-1 h-px bg-border"/>
                <span className="text-xs text-muted-foreground font-medium">{group.label}</span>
                <div className="flex-1 h-px bg-border"/>
              </div>
              <div className="space-y-2">
                {group.msgs.map((m) => {
                  const mine = m.sender_id === user?.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                      <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                        mine
                          ? "bg-primary text-primary-foreground rounded-br-sm"
                          : "bg-muted text-foreground rounded-bl-sm"
                      }`}>
                        <p className="whitespace-pre-wrap break-words">{m.message}</p>
                        <div className={`text-[10px] mt-1 ${
                          mine ? "text-primary-foreground/70 text-right" : "text-muted-foreground"
                        }`}>
                          {format(new Date(m.created_at), "h:mm a")}
                          {mine && (m.read_at || m.is_read) && <span className="ml-1">· Read</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          <div ref={bottomRef}/>
        </div>

        {/* Input */}
        <div className="shrink-0 pt-4 border-t border-border flex gap-2 items-end">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={handleKey}
            placeholder="Type a message… (Enter to send)"
            className="resize-none min-h-[44px] max-h-32"
            rows={1}
          />
          <Button
            onClick={send}
            disabled={sending || !text.trim()}
            size="icon"
            className="shrink-0 h-11 w-11"
          >
            {sending ? <Loader2 className="h-4 w-4 animate-spin"/> : <Send className="h-4 w-4"/>}
          </Button>
        </div>
      </div>
    </AppShell>
  );
};

export default ChatPage;

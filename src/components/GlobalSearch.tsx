import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";
import {
  Search, Briefcase, Building2, User, MapPin, Code2, Loader2, Clock, X,
} from "lucide-react";
import { Input } from "@/components/ui/input";

/* ── Types ─────────────────────────────────────────────────── */
type ResultItem = {
  id: string;
  type: "job" | "company" | "candidate" | "skill" | "location";
  title: string;
  subtitle?: string;
  href: string;
};

const HISTORY_KEY = "ss_search_history";
const MAX_HISTORY = 5;

function loadHistory(): string[] {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]"); }
  catch { return []; }
}
function saveHistory(q: string) {
  const h = loadHistory().filter((x) => x !== q);
  h.unshift(q);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(h.slice(0, MAX_HISTORY)));
}
function clearHistory() {
  localStorage.removeItem(HISTORY_KEY);
}

/* ── Component ─────────────────────────────────────────────── */
export const GlobalSearch = () => {
  const { role } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ResultItem[]>([]);
  const [history, setHistory] = useState<string[]>(loadHistory());
  const [activeIdx, setActiveIdx] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ── Close on outside click ── */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        dropRef.current && !dropRef.current.contains(e.target as Node) &&
        inputRef.current && !inputRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* ── Search ── */
  const doSearch = useCallback(async (q: string) => {
    if (q.trim().length < 2) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const sq = q.trim().toLowerCase();
    const items: ResultItem[] = [];

    const [jobsRes, companiesRes] = await Promise.all([
      // Jobs — search title and description
      supabase
        .from("jobs")
        .select("id, title, location")
        .eq("is_open", true)
        .ilike("title", `%${sq}%`)
        .limit(5),
      // Companies — search company_name and industry
      supabase
        .from("company_profiles")
        .select("user_id, company_name, industry")
        .ilike("company_name", `%${sq}%`)
        .limit(5),
    ]);

    (jobsRes.data ?? []).forEach((j: any) => {
      items.push({
        id: j.id, type: "job",
        title: j.title,
        subtitle: j.location ?? "Remote",
        href: role === "student" ? `/jobs/${j.id}` : `/company/jobs/${j.id}/applicants`,
      });
    });

    (companiesRes.data ?? []).forEach((c: any) => {
      items.push({
        id: c.user_id, type: "company",
        title: c.company_name,
        subtitle: c.industry ?? "",
        href: `/c/${c.user_id}`,
      });
    });

    // Candidates — only for company/admin
    if (role === "company" || role === "admin") {
      const [profilesRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, email")
          .ilike("full_name", `%${sq}%`)
          .limit(4),
      ]);
      (profilesRes.data ?? []).forEach((p: any) => {
        items.push({
          id: p.id, type: "candidate",
          title: p.full_name || p.email,
          subtitle: p.email,
          href: `/u/${p.id}`,
        });
      });
    }

    // Location — search jobs by location
    if (items.length < 5) {
      const locRes = await supabase
        .from("jobs")
        .select("id, title, location")
        .eq("is_open", true)
        .ilike("location", `%${sq}%`)
        .limit(3);
      (locRes.data ?? []).forEach((j: any) => {
        if (!items.find((x) => x.id === j.id)) {
          items.push({
            id: `loc-${j.id}`, type: "location",
            title: j.location,
            subtitle: j.title,
            href: role === "student" ? `/jobs/${j.id}` : `/company/jobs/${j.id}/applicants`,
          });
        }
      });
    }

    setResults(items);
    setLoading(false);
    setActiveIdx(-1);
  }, [role]);

  /* ── Debounce ── */
  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const q = e.target.value;
    setQuery(q);
    setOpen(true);
    setLoading(q.trim().length >= 2);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => doSearch(q), 300);
  };

  const handleSelect = (item: ResultItem) => {
    saveHistory(item.title);
    setHistory(loadHistory());
    setQuery("");
    setOpen(false);
    navigate(item.href);
  };

  const handleHistoryClick = (h: string) => {
    setQuery(h);
    setOpen(true);
    doSearch(h);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    const items = results.length > 0 ? results : [];
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      if (activeIdx >= 0 && items[activeIdx]) {
        handleSelect(items[activeIdx]);
      } else if (query.trim().length >= 2) {
        saveHistory(query.trim());
        setHistory(loadHistory());
        setOpen(false);
        // Navigate to jobs search for students, or applicants for companies
        navigate(role === "student" ? `/jobs?q=${encodeURIComponent(query.trim())}` : `/company/applicants?q=${encodeURIComponent(query.trim())}`);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const typeIcon = (type: ResultItem["type"]) => {
    switch (type) {
      case "job":       return <Briefcase className="h-3.5 w-3.5 text-primary shrink-0" />;
      case "company":   return <Building2 className="h-3.5 w-3.5 text-violet-500 shrink-0" />;
      case "candidate": return <User className="h-3.5 w-3.5 text-blue-500 shrink-0" />;
      case "skill":     return <Code2 className="h-3.5 w-3.5 text-amber-500 shrink-0" />;
      case "location":  return <MapPin className="h-3.5 w-3.5 text-green-500 shrink-0" />;
    }
  };

  const showDropdown = open && (query.trim().length >= 2 || history.length > 0);

  return (
    <div className="relative w-full max-w-sm lg:max-w-md">
      {/* Input */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          ref={inputRef}
          value={query}
          onChange={handleChange}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search jobs, companies…"
          className="pl-9 pr-8 h-9 text-sm bg-muted/50 border-border/60 focus:bg-background"
          aria-label="Global search"
          aria-expanded={showDropdown}
          aria-autocomplete="list"
          role="combobox"
        />
        {query && (
          <button
            onClick={() => { setQuery(""); setResults([]); inputRef.current?.focus(); }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            aria-label="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Dropdown */}
      {showDropdown && (
        <div
          ref={dropRef}
          className="absolute top-full mt-1.5 left-0 right-0 z-50 bg-popover border border-border rounded-xl shadow-lg overflow-hidden"
          role="listbox"
        >
          {/* Loading */}
          {loading && (
            <div className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching…
            </div>
          )}

          {/* Results */}
          {!loading && results.length > 0 && (
            <ul>
              {results.map((item, i) => (
                <li key={item.id}>
                  <button
                    className={cn(
                      "w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/60 transition-colors",
                      activeIdx === i && "bg-muted/60"
                    )}
                    onClick={() => handleSelect(item)}
                    role="option"
                    aria-selected={activeIdx === i}
                  >
                    {typeIcon(item.type)}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{item.title}</div>
                      {item.subtitle && <div className="text-xs text-muted-foreground truncate">{item.subtitle}</div>}
                    </div>
                    <span className="text-[10px] text-muted-foreground capitalize shrink-0">{item.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* No results */}
          {!loading && query.trim().length >= 2 && results.length === 0 && (
            <div className="px-4 py-4 text-sm text-muted-foreground text-center">
              No results for "<strong>{query}</strong>"
            </div>
          )}

          {/* Recent searches */}
          {!loading && query.trim().length < 2 && history.length > 0 && (
            <div>
              <div className="flex items-center justify-between px-4 pt-2.5 pb-1">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Recent</span>
                <button
                  className="text-[10px] text-muted-foreground hover:text-foreground"
                  onClick={() => { clearHistory(); setHistory([]); }}
                >
                  Clear
                </button>
              </div>
              <ul>
                {history.map((h, i) => (
                  <li key={i}>
                    <button
                      className="w-full flex items-center gap-3 px-4 py-2 text-left hover:bg-muted/60 transition-colors text-sm"
                      onClick={() => handleHistoryClick(h)}
                    >
                      <Clock className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{h}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

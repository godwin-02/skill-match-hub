import { formatDistanceToNowStrict, differenceInDays, format, isPast, isToday, isYesterday } from "date-fns";

// ── Posted date ──────────────────────────────────────────────────────────────

export function formatPostedDate(createdAt: string): string {
  const date = new Date(createdAt);
  const days = differenceInDays(new Date(), date);
  if (isToday(date)) return "Posted today";
  if (isYesterday(date)) return "Posted yesterday";
  if (days < 7) return `Posted ${days} days ago`;
  if (days < 14) return "Posted 1 week ago";
  if (days < 30) return `Posted ${Math.floor(days / 7)} weeks ago`;
  if (days < 60) return "Posted 1 month ago";
  return `Posted ${Math.floor(days / 30)} months ago`;
}

export function formatPostedExact(createdAt: string): string {
  return `Posted on ${format(new Date(createdAt), "d MMMM yyyy")}`;
}

// ── Deadline ─────────────────────────────────────────────────────────────────

export function isExpired(expiresAt: string | null): boolean {
  if (!expiresAt) return false;
  return isPast(new Date(expiresAt));
}

export function formatDeadline(expiresAt: string | null): string | null {
  if (!expiresAt) return null;
  if (isExpired(expiresAt)) return "Applications closed";
  const d = new Date(expiresAt);
  const days = differenceInDays(d, new Date());
  if (days === 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  if (days <= 7) return `Closes in ${days} days`;
  return `Apply before ${format(d, "d MMM yyyy")}`;
}

// ── Job status label ─────────────────────────────────────────────────────────

export type JobStatus = "active" | "urgently_hiring" | "closing_soon" | "expired" | "closed" | "filled";

export function getJobStatus(job: {
  is_open: boolean;
  expires_at?: string | null;
  application_count?: number;
}): JobStatus {
  if (!job.is_open) return "closed";
  if (job.expires_at && isExpired(job.expires_at)) return "expired";
  if (job.expires_at) {
    const days = differenceInDays(new Date(job.expires_at), new Date());
    if (days <= 3) return "closing_soon";
  }
  return "active";
}

export const JOB_STATUS_CONFIG: Record<JobStatus, { label: string; cls: string }> = {
  active:           { label: "Active",            cls: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-300 dark:border-green-800" },
  urgently_hiring:  { label: "Urgently Hiring",   cls: "bg-red-50 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-300 dark:border-red-800" },
  closing_soon:     { label: "Closing Soon",      cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300 dark:border-amber-800" },
  expired:          { label: "Expired",           cls: "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700" },
  closed:           { label: "Closed",            cls: "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700" },
  filled:           { label: "Filled",            cls: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300 dark:border-blue-800" },
};

// ── Salary formatting ─────────────────────────────────────────────────────────

export function formatSalary(min?: number | null, max?: number | null): string | null {
  if (!min && !max) return null;
  const fmt = (n: number) => {
    if (n >= 100000) return `₹${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L`;
    if (n >= 1000) return `₹${(n / 1000).toFixed(0)}K`;
    return `₹${n.toLocaleString()}`;
  };
  if (min && max) return `${fmt(min)} – ${fmt(max)}`;
  if (max) return `Up to ${fmt(max)}`;
  return `From ${fmt(min!)}`;
}

// ── Saved searches (localStorage) ────────────────────────────────────────────

const SEARCHES_KEY = "skillsync.recentSearches";
const MAX_RECENT = 8;

export interface RecentSearch {
  q: string;
  timestamp: number;
}

export function pushRecentSearch(q: string) {
  if (!q.trim()) return;
  try {
    const raw = localStorage.getItem(SEARCHES_KEY);
    const list: RecentSearch[] = raw ? JSON.parse(raw) : [];
    const next = [
      { q: q.trim(), timestamp: Date.now() },
      ...list.filter((x) => x.q.toLowerCase() !== q.trim().toLowerCase()),
    ].slice(0, MAX_RECENT);
    localStorage.setItem(SEARCHES_KEY, JSON.stringify(next));
  } catch {}
}

export function getRecentSearches(): RecentSearch[] {
  try {
    const raw = localStorage.getItem(SEARCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function clearRecentSearches() {
  try { localStorage.removeItem(SEARCHES_KEY); } catch {}
}

// ── Saved filters (localStorage) ──────────────────────────────────────────────

const FILTERS_KEY = "skillsync.savedFilters";

export interface JobFilters {
  q: string;
  workMode: string;
  jobType: string;
  expLevel: string;
  salaryBracket: string;
  location: string;
  postedWithin: string;
  verifiedOnly: boolean;
  sortBy: string;
  industry: string;
  salaryMin: number;
  salaryMax: number;
}

export const DEFAULT_FILTERS: JobFilters = {
  q: "",
  workMode: "any",
  jobType: "any",
  expLevel: "any",
  salaryBracket: "any",
  location: "",
  postedWithin: "any",
  verifiedOnly: false,
  sortBy: "match",
  industry: "any",
  salaryMin: 0,
  salaryMax: 5_000_000,
};

export function saveFilters(filters: JobFilters) {
  try {
    localStorage.setItem(FILTERS_KEY, JSON.stringify(filters));
  } catch {}
}

export function loadSavedFilters(): JobFilters | null {
  try {
    const raw = localStorage.getItem(FILTERS_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSavedFilters() {
  try { localStorage.removeItem(FILTERS_KEY); } catch {}
}

// ── Salary bracket helpers ────────────────────────────────────────────────────

export const SALARY_BRACKETS = [
  { value: "any",   label: "Any salary" },
  { value: "0-3",   label: "0–3 LPA",   min: 0,       max: 300000 },
  { value: "3-5",   label: "3–5 LPA",   min: 300000,  max: 500000 },
  { value: "5-8",   label: "5–8 LPA",   min: 500000,  max: 800000 },
  { value: "8-12",  label: "8–12 LPA",  min: 800000,  max: 1200000 },
  { value: "12+",   label: "12+ LPA",   min: 1200000, max: Infinity },
];

export function salaryMatchesBracket(
  bracket: string,
  salaryMin?: number | null,
  salaryMax?: number | null,
): boolean {
  if (bracket === "any") return true;
  const b = SALARY_BRACKETS.find((x) => x.value === bracket);
  if (!b || b.value === "any") return true;
  const effectiveMax = salaryMax ?? salaryMin ?? 0;
  const effectiveMin = salaryMin ?? salaryMax ?? 0;
  return effectiveMax >= b.min && effectiveMin <= b.max;
}

// ── Posted-within filter ──────────────────────────────────────────────────────

export function withinPostedDays(createdAt: string, bracket: string): boolean {
  if (bracket === "any") return true;
  const days = differenceInDays(new Date(), new Date(createdAt));
  const map: Record<string, number> = { today: 0, "3days": 3, week: 7, "15days": 15, month: 30 };
  const limit = map[bracket];
  if (limit === undefined) return true;
  return days <= limit;
}

// ── Trending score (client-side proxy using created_at recency) ───────────────

export function trendingScore(job: { created_at: string; application_count?: number }): number {
  const daysSince = differenceInDays(new Date(), new Date(job.created_at));
  const recency = Math.max(0, 30 - daysSince); // 0–30
  const apps = job.application_count ?? 0;
  return recency * 2 + apps;
}

// ── applyFilters (Task 4.1) ───────────────────────────────────────────────────

export type FilterableJob = {
  id: string;
  title: string;
  description?: string;
  required_skills?: string[];
  work_mode?: string;
  job_type?: string;
  experience_level?: string;
  salary_min?: number | null;
  salary_max?: number | null;
  location?: string | null;
  created_at: string;
  is_open?: boolean;
  company_profiles?: { industry?: string | null; verified?: boolean } | null;
};

export function applyFilters<T extends FilterableJob>(jobs: T[], filters: JobFilters): T[] {
  return jobs.filter((job) => {
    // Keyword
    if (filters.q.length >= 2) {
      const q = filters.q.toLowerCase();
      const inTitle = job.title.toLowerCase().includes(q);
      const inDesc = (job.description ?? "").toLowerCase().includes(q);
      const inSkills = (job.required_skills ?? []).some((s) => s.toLowerCase().includes(q));
      if (!inTitle && !inDesc && !inSkills) return false;
    }

    // Work mode
    if (filters.workMode !== "any" && job.work_mode !== filters.workMode) return false;

    // Job type
    if (filters.jobType !== "any" && job.job_type !== filters.jobType) return false;

    // Experience level
    if (filters.expLevel !== "any" && job.experience_level !== filters.expLevel) return false;

    // Legacy salary bracket
    if (!salaryMatchesBracket(filters.salaryBracket, job.salary_min, job.salary_max)) return false;

    // Salary range slider (Task 4.1)
    if (filters.salaryMin > 0 || filters.salaryMax < 5_000_000) {
      const effectiveMax = job.salary_max ?? job.salary_min ?? 0;
      const effectiveMin = job.salary_min ?? job.salary_max ?? 0;
      if (effectiveMax < filters.salaryMin || effectiveMin > filters.salaryMax) return false;
    }

    // Location
    if (filters.location.trim()) {
      const loc = (job.location ?? "").toLowerCase();
      if (!loc.includes(filters.location.toLowerCase())) return false;
    }

    // Posted within
    if (!withinPostedDays(job.created_at, filters.postedWithin)) return false;

    // Verified only
    if (filters.verifiedOnly && !job.company_profiles?.verified) return false;

    // Industry (Task 4.1)
    if (filters.industry !== "any") {
      const ind = (job.company_profiles?.industry ?? "").toLowerCase();
      if (ind !== filters.industry.toLowerCase()) return false;
    }

    return true;
  });
}

// ── Supabase saved-search persistence (Task 4.1) ──────────────────────────────

import { supabase } from "@/integrations/supabase/client";

export async function saveSearchToDb(userId: string, filters: JobFilters, label?: string): Promise<void> {
  const { error } = await supabase
    .from("saved_searches")
    .insert({ user_id: userId, filters: filters as unknown as Record<string, unknown>, label: label ?? null });
  if (error) throw new Error(error.message);
}

export async function loadSavedSearchFromDb(userId: string): Promise<JobFilters | null> {
  const { data, error } = await supabase
    .from("saved_searches")
    .select("filters")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return { ...DEFAULT_FILTERS, ...(data.filters as Partial<JobFilters>) };
}

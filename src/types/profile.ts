// src/types/profile.ts
// New rich profile types for the platform evolution (Task 1.3)

export interface PortfolioLink {
  id: string;
  user_id: string;
  url: string;        // validated: must start with https://
  label: string;
  sort_order: number;
  created_at?: string;
}

export interface WorkExperienceEntry {
  id: string;
  user_id: string;
  company_name: string;
  job_title: string;
  start_month: number;   // 1–12
  start_year: number;
  end_month: number | null;
  end_year: number | null;
  is_current: boolean;
  description: string | null;
  created_at?: string;
}

export type ProficiencyLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export interface StudentSkill {
  id: string;
  user_id: string;
  skill_name: string;
  proficiency: ProficiencyLevel;
  sort_order?: number;
}

export interface Certification {
  id: string;
  user_id: string;
  name: string;
  issuing_org: string;
  issue_month: number;
  issue_year: number;
  expiry_month: number | null;
  expiry_year: number | null;
  credential_url: string | null;
  created_at?: string;
}

/** Validates that a portfolio URL starts with https:// and is well-formed */
export function isValidPortfolioUrl(url: string): boolean {
  if (!url.startsWith('https://')) return false;
  try {
    new URL(url);
    return true;
  } catch {
    return false;
  }
}

/** Validates a work experience entry's date range */
export function isValidWorkExperienceDates(entry: {
  start_month: number;
  start_year: number;
  end_month: number | null;
  end_year: number | null;
  is_current: boolean;
}): boolean {
  if (entry.is_current) return true;
  if (entry.end_year == null || entry.end_month == null) return false;
  const startTotal = entry.start_year * 12 + entry.start_month;
  const endTotal = entry.end_year * 12 + entry.end_month;
  return endTotal >= startTotal;
}

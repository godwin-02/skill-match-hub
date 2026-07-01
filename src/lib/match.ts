// Rule-based match scoring (0–100). Pure functions, no AI.

const norm = (s: string) => s.trim().toLowerCase().replace(/[.\-_]/g, "");
const setOf = (arr: string[] | null | undefined) =>
  new Set((arr ?? []).map(norm).filter(Boolean));

// Fuzzy skill match: handles react/React/ReactJS, node/nodejs, etc.
function skillsMatch(a: string, b: string): boolean {
  const na = norm(a);
  const nb = norm(b);
  if (na === nb) return true;
  // one contains the other (e.g. "react" matches "reactjs")
  if (na.includes(nb) || nb.includes(na)) return true;
  // strip common suffixes: js, ts, .js, .ts
  const strip = (s: string) => s.replace(/js$|ts$/, "");
  if (strip(na) === strip(nb)) return true;
  return false;
}

export type ExperienceLevel = "entry" | "junior" | "mid" | "senior";
const LEVEL_ORDER: ExperienceLevel[] = ["entry", "junior", "mid", "senior"];

export interface StudentMatchInput {
  skills: string[];
  preferred_roles: string[];
  experience_level: ExperienceLevel;
  location: string | null;
}
export interface JobMatchInput {
  required_skills: string[];
  preferred_roles: string[];
  experience_level: ExperienceLevel;
  location: string | null;
  title: string;
}

export function skillsOverlap(student: string[], required: string[]): number {
  if (required.length === 0) return 1;
  let hit = 0;
  for (const req of required) {
    if (student.some((s) => skillsMatch(s, req))) hit++;
  }
  return hit / required.length;
}

export function roleMatch(studentRoles: string[], job: JobMatchInput): number {
  const jobRoles = setOf([...(job.preferred_roles ?? []), job.title]);
  const stu = setOf(studentRoles);
  if (stu.size === 0 || jobRoles.size === 0) return 0;
  // any direct overlap or substring containment
  for (const r of stu) {
    for (const j of jobRoles) {
      if (r === j || j.includes(r) || r.includes(j)) return 1;
    }
  }
  return 0;
}

export function experienceMatch(student: ExperienceLevel, job: ExperienceLevel): number {
  const s = LEVEL_ORDER.indexOf(student);
  const j = LEVEL_ORDER.indexOf(job);
  if (s < 0 || j < 0) return 0.5;
  const diff = Math.abs(s - j);
  if (diff === 0) return 1;
  if (diff === 1) return 0.6;
  if (diff === 2) return 0.3;
  return 0;
}

export function locationMatch(studentLoc: string | null, jobLoc: string | null): number {
  if (!jobLoc) return 1;
  if (!studentLoc) return 0.3;
  const s = norm(studentLoc);
  const j = norm(jobLoc);
  if (j.includes("remote") || s.includes("remote")) return 1;
  if (s === j) return 1;
  if (s.includes(j) || j.includes(s)) return 0.7;
  return 0;
}

export function computeMatchScore(student: StudentMatchInput, job: JobMatchInput): number {
  const score =
    0.6 * skillsOverlap(student.skills, job.required_skills) +
    0.2 * roleMatch(student.preferred_roles, job) +
    0.1 * experienceMatch(student.experience_level, job.experience_level) +
    0.1 * locationMatch(student.location, job.location);
  return Math.round(score * 100);
}

export function matchBreakdown(student: StudentMatchInput, job: JobMatchInput) {
  return {
    skills: Math.round(skillsOverlap(student.skills, job.required_skills) * 100),
    role: Math.round(roleMatch(student.preferred_roles, job) * 100),
    experience: Math.round(experienceMatch(student.experience_level, job.experience_level) * 100),
    location: Math.round(locationMatch(student.location, job.location) * 100),
    total: computeMatchScore(student, job),
  };
}

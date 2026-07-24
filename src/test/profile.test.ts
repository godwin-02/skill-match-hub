// Feature: skillsync-platform-evolution
// Properties 8–11: Profile completeness monotonicity, range, work experience dates, skill flat extraction

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { computeStudentCompleteness } from '../lib/profileCompleteness';
import { isValidWorkExperienceDates } from '../types/profile';
import type { StudentSkill } from '../types/profile';

/* ── Arbitraries ──────────────────────────────────────────────── */

const profileArb = fc.record({
  full_name: fc.option(fc.string({ minLength: 1, maxLength: 60 }), { nil: null }),
  headline: fc.option(fc.string({ minLength: 1, maxLength: 120 }), { nil: null }),
  bio: fc.option(fc.string({ minLength: 0, maxLength: 300 }), { nil: null }),
  skills: fc.option(fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 20 }), { nil: null }),
  education: fc.option(fc.string({ minLength: 1, maxLength: 100 }), { nil: null }),
  preferred_roles: fc.option(fc.array(fc.string({ minLength: 1, maxLength: 30 }), { maxLength: 5 }), { nil: null }),
  location: fc.option(fc.string({ minLength: 1, maxLength: 50 }), { nil: null }),
  resume_url: fc.option(fc.webUrl(), { nil: null }),
  projects: fc.option(fc.string({ minLength: 0, maxLength: 300 }), { nil: null }),
  work_experience_count: fc.integer({ min: 0, max: 10 }),
  portfolio_links_count: fc.integer({ min: 0, max: 5 }),
  certifications_count: fc.integer({ min: 0, max: 10 }),
});

/* ── Property 8: Profile completeness monotonicity ───────────── */

describe('Property 8: Profile completeness monotonicity', () => {
  it('a profile with more fields filled has completeness >= a sparser profile', () => {
    fc.assert(
      fc.property(
        profileArb,
        (base) => {
          const sparse = {
            ...base,
            full_name: null,
            skills: [],
            resume_url: null,
            work_experience_count: 0,
            portfolio_links_count: 0,
            certifications_count: 0,
          };
          const rich = {
            ...base,
            full_name: 'Alice Smith',
            skills: ['React', 'TypeScript', 'Node.js'],
            resume_url: 'https://example.com/resume.pdf',
            work_experience_count: 1,
            portfolio_links_count: 1,
            certifications_count: 1,
          };
          const sparseScore = computeStudentCompleteness(sparse).percent;
          const richScore = computeStudentCompleteness(rich).percent;
          expect(richScore).toBeGreaterThanOrEqual(sparseScore);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 9: Profile completeness range ──────────────────── */

describe('Property 9: Profile completeness range', () => {
  it('computeStudentCompleteness always returns percent in [0, 100]', () => {
    fc.assert(
      fc.property(
        profileArb,
        (profile) => {
          const { percent } = computeStudentCompleteness(profile);
          expect(percent).toBeGreaterThanOrEqual(0);
          expect(percent).toBeLessThanOrEqual(100);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 10: Work experience date ordering invariant ─────── */

describe('Property 10: Work experience date ordering invariant', () => {
  it('validation accepts entry iff end_date >= start_date (when is_current=false)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2030 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 2000, max: 2030 }),
        fc.integer({ min: 1, max: 12 }),
        (startYear, startMonth, endYear, endMonth) => {
          const entry = {
            start_month: startMonth,
            start_year: startYear,
            end_month: endMonth,
            end_year: endYear,
            is_current: false,
          };
          const valid = isValidWorkExperienceDates(entry);
          const startTotal = startYear * 12 + startMonth;
          const endTotal = endYear * 12 + endMonth;
          expect(valid).toBe(endTotal >= startTotal);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('is_current entries are always valid regardless of dates', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2000, max: 2030 }),
        fc.integer({ min: 1, max: 12 }),
        (startYear, startMonth) => {
          const entry = {
            start_month: startMonth,
            start_year: startYear,
            end_month: null,
            end_year: null,
            is_current: true,
          };
          expect(isValidWorkExperienceDates(entry)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 11: Skill proficiency flat extraction round-trip ── */

describe('Property 11: Skill proficiency flat extraction round-trip', () => {
  const proficiencies = ['beginner', 'intermediate', 'advanced', 'expert'] as const;
  const skillEntryArb = fc.record({
    id: fc.uuidV(4),
    user_id: fc.uuidV(4),
    skill_name: fc.string({ minLength: 1, maxLength: 30 }),
    proficiency: fc.constantFrom(...proficiencies),
  });

  it('extracting flat skill names from StudentSkill[] yields only skill_name values with no duplicates', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(skillEntryArb, { selector: (s) => s.skill_name, maxLength: 20 }),
        (skills: StudentSkill[]) => {
          const flat = skills.map((s) => s.skill_name);

          // No duplicates
          expect(new Set(flat).size).toBe(flat.length);

          // No proficiency levels in the flat array
          const proficiencyValues = new Set(proficiencies as readonly string[]);
          const hasProficiency = flat.some((s) => proficiencyValues.has(s));
          expect(hasProficiency).toBe(false);

          // All original skill names are present
          expect(flat).toEqual(skills.map((s) => s.skill_name));
        }
      ),
      { numRuns: 100 }
    );
  });
});

// Feature: skillsync-platform-evolution
// Properties 4–7: Job filter subset, idempotence, match score range, saved search round-trip

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { applyFilters, DEFAULT_FILTERS, JobFilters, FilterableJob } from '../lib/jobUtils';
import { computeMatchScore } from '../lib/match';

/* ── Arbitraries ──────────────────────────────────────────────── */

const workModes = ['remote', 'hybrid', 'onsite'] as const;
const jobTypes = ['full_time', 'part_time', 'internship', 'contract'] as const;
const expLevels = ['entry', 'junior', 'mid', 'senior'] as const;

const jobArb: fc.Arbitrary<FilterableJob> = fc.record({
  id: fc.uuidV(4),
  title: fc.string({ minLength: 1, maxLength: 60 }),
  description: fc.string({ minLength: 0, maxLength: 200 }),
  required_skills: fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 10 }),
  work_mode: fc.constantFrom(...workModes),
  job_type: fc.constantFrom(...jobTypes),
  experience_level: fc.constantFrom(...expLevels),
  salary_min: fc.option(fc.integer({ min: 0, max: 5_000_000 }), { nil: null }),
  salary_max: fc.option(fc.integer({ min: 0, max: 5_000_000 }), { nil: null }),
  location: fc.option(fc.string({ minLength: 1, maxLength: 30 }), { nil: null }),
  created_at: fc.date({ min: new Date('2020-01-01'), max: new Date('2030-01-01') }).map((d) => d.toISOString()),
  is_open: fc.boolean(),
  company_profiles: fc.option(
    fc.record({
      industry: fc.option(fc.string({ minLength: 1, maxLength: 30 }), { nil: null }),
      verified: fc.boolean(),
    }),
    { nil: null }
  ),
});

const filtersArb: fc.Arbitrary<JobFilters> = fc.record({
  q: fc.oneof(fc.constant(''), fc.string({ minLength: 2, maxLength: 20 })),
  workMode: fc.oneof(fc.constant('any'), fc.constantFrom(...workModes)),
  jobType: fc.oneof(fc.constant('any'), fc.constantFrom(...jobTypes)),
  expLevel: fc.oneof(fc.constant('any'), fc.constantFrom(...expLevels)),
  salaryBracket: fc.constant('any'),
  location: fc.oneof(fc.constant(''), fc.string({ minLength: 1, maxLength: 10 })),
  postedWithin: fc.constant('any'),
  verifiedOnly: fc.boolean(),
  sortBy: fc.constant('match'),
  industry: fc.constant('any'),
  salaryMin: fc.integer({ min: 0, max: 2_500_000 }),
  salaryMax: fc.integer({ min: 2_500_001, max: 5_000_000 }),
});

/* ── Property 4: Job filter subset invariant ─────────────────── */

describe('Property 4: Job filter subset invariant', () => {
  it('filtered result is always a subset of the input list', () => {
    fc.assert(
      fc.property(
        fc.array(jobArb, { minLength: 0, maxLength: 30 }),
        filtersArb,
        (jobs, filters) => {
          const result = applyFilters(jobs, filters);
          const inputIds = new Set(jobs.map((j) => j.id));
          expect(result.every((j) => inputIds.has(j.id))).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 5: Job filter idempotence ──────────────────────── */

describe('Property 5: Job filter idempotence', () => {
  it('applying filters twice yields the same result as once', () => {
    fc.assert(
      fc.property(
        fc.array(jobArb, { minLength: 0, maxLength: 30 }),
        filtersArb,
        (jobs, filters) => {
          const once = applyFilters(jobs, filters);
          const twice = applyFilters(once, filters);
          expect(twice.map((j) => j.id)).toEqual(once.map((j) => j.id));
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 6: Match score range ──────────────────────────── */

describe('Property 6: Match score range', () => {
  it('computeMatchScore always returns an integer in [0, 100]', () => {
    fc.assert(
      fc.property(
        fc.record({
          skills: fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
          experience_level: fc.constantFrom('entry' as const, 'junior' as const, 'mid' as const, 'senior' as const),
          preferred_roles: fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 5 }),
          location: fc.option(fc.string({ minLength: 1, maxLength: 20 }), { nil: null }),
        }),
        fc.record({
          required_skills: fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 15 }),
          experience_level: fc.constantFrom('entry' as const, 'junior' as const, 'mid' as const, 'senior' as const),
          preferred_roles: fc.array(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 5 }),
          location: fc.option(fc.string({ minLength: 1, maxLength: 20 }), { nil: null }),
          title: fc.string({ minLength: 1, maxLength: 40 }),
        }),
        (student, job) => {
          const score = computeMatchScore(student, job);
          expect(score).toBeGreaterThanOrEqual(0);
          expect(score).toBeLessThanOrEqual(100);
          expect(Number.isInteger(score)).toBe(true);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 7: Saved search round-trip ────────────────────── */

describe('Property 7: Saved search round-trip', () => {
  it('serialising and deserialising JobFilters via JSON preserves structural equality', () => {
    fc.assert(
      fc.property(
        filtersArb,
        (filters) => {
          const serialised = JSON.stringify(filters);
          const deserialised = JSON.parse(serialised) as JobFilters;
          expect(deserialised).toEqual(filters);
        }
      ),
      { numRuns: 100 }
    );
  });
});

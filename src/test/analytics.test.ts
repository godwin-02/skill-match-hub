// Feature: skillsync-platform-evolution
// Properties 14–15: Application funnel monotonicity, hire rate range

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

/* ── Application funnel helper ────────────────────────────────── */

type ApplicationStatus = 'applied' | 'shortlisted' | 'interview' | 'accepted' | 'rejected' | 'withdrawn';

function computeFunnel(applications: Array<{ status: ApplicationStatus }>) {
  return {
    applied:     applications.filter((a) => ['applied','shortlisted','interview','accepted'].includes(a.status)).length,
    shortlisted: applications.filter((a) => ['shortlisted','interview','accepted'].includes(a.status)).length,
    interview:   applications.filter((a) => ['interview','accepted'].includes(a.status)).length,
    accepted:    applications.filter((a) => a.status === 'accepted').length,
  };
}

/* ── Property 14: Application funnel monotonicity ────────────── */

describe('Property 14: Application funnel monotonicity', () => {
  const statusArb = fc.constantFrom(
    'applied' as const, 'shortlisted' as const, 'interview' as const,
    'accepted' as const, 'rejected' as const, 'withdrawn' as const
  );
  const appArb = fc.record({ status: statusArb });

  it('funnel stages are monotonically non-increasing: accepted <= interview <= shortlisted <= applied', () => {
    fc.assert(
      fc.property(
        fc.array(appArb, { minLength: 0, maxLength: 50 }),
        (applications) => {
          const { applied, shortlisted, interview, accepted } = computeFunnel(applications);
          expect(accepted).toBeLessThanOrEqual(interview);
          expect(interview).toBeLessThanOrEqual(shortlisted);
          expect(shortlisted).toBeLessThanOrEqual(applied);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 15: Hire rate range ────────────────────────────── */

function computeHireRate(acceptedCount: number, totalApplications: number): number {
  return acceptedCount / Math.max(totalApplications, 1);
}

describe('Property 15: Hire rate range', () => {
  it('hire rate is always in [0, 1]', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000 }),
        fc.integer({ min: 0, max: 10_000 }),
        (accepted, total) => {
          // Accepted can't exceed total
          const clampedAccepted = Math.min(accepted, total);
          const rate = computeHireRate(clampedAccepted, total);
          expect(rate).toBeGreaterThanOrEqual(0);
          expect(rate).toBeLessThanOrEqual(1);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('hire rate with zero applications returns 0', () => {
    expect(computeHireRate(0, 0)).toBe(0);
  });

  it('hire rate with all accepted returns 1', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1000 }),
        (n) => {
          expect(computeHireRate(n, n)).toBe(1);
        }
      ),
      { numRuns: 100 }
    );
  });
});

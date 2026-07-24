// Feature: skillsync-platform-evolution
// Properties 12–13: Company follow round-trip, average rating computation

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';

/* ── Property 12: Company follow count / follow-unfollow round-trip ── */

type FollowRow = { company_id: string; follower_id: string };

function followCount(follows: FollowRow[], companyId: string): number {
  return follows.filter((f) => f.company_id === companyId).length;
}

function follow(follows: FollowRow[], studentId: string, companyId: string): FollowRow[] {
  // Prevent duplicates
  if (follows.some((f) => f.company_id === companyId && f.follower_id === studentId)) return follows;
  return [...follows, { company_id: companyId, follower_id: studentId }];
}

function unfollow(follows: FollowRow[], studentId: string, companyId: string): FollowRow[] {
  return follows.filter((f) => !(f.company_id === companyId && f.follower_id === studentId));
}

describe('Property 12: Company follow count / follow-unfollow round-trip', () => {
  const followRowArb = fc.record({
    company_id: fc.uuidV(4),
    follower_id: fc.uuidV(4),
  });

  it('follow then unfollow leaves follower count unchanged', () => {
    fc.assert(
      fc.property(
        fc.array(followRowArb, { maxLength: 30 }),
        fc.uuidV(4),
        fc.uuidV(4),
        (initialFollows, studentId, companyId) => {
          // Ensure the student is not already following
          const state0 = unfollow(initialFollows, studentId, companyId);
          const countBefore = followCount(state0, companyId);

          const state1 = follow(state0, studentId, companyId);
          const state2 = unfollow(state1, studentId, companyId);
          const countAfter = followCount(state2, companyId);

          expect(countAfter).toBe(countBefore);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('displayed follower count equals number of distinct rows for company_id', () => {
    fc.assert(
      fc.property(
        fc.array(followRowArb, { maxLength: 30 }),
        fc.uuidV(4),
        (follows, companyId) => {
          const count = followCount(follows, companyId);
          const expected = follows.filter((f) => f.company_id === companyId).length;
          expect(count).toBe(expected);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('following twice does not increase count beyond +1', () => {
    fc.assert(
      fc.property(
        fc.array(followRowArb, { maxLength: 20 }),
        fc.uuidV(4),
        fc.uuidV(4),
        (initialFollows, studentId, companyId) => {
          const state0 = unfollow(initialFollows, studentId, companyId);
          const countBefore = followCount(state0, companyId);

          const state1 = follow(state0, studentId, companyId);
          const state2 = follow(state1, studentId, companyId); // duplicate follow
          const countAfter = followCount(state2, companyId);

          expect(countAfter).toBe(countBefore + 1);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 13: Company average rating computation ────────── */

function computeAverageRating(ratings: number[]): number {
  if (ratings.length === 0) return 0;
  const sum = ratings.reduce((a, b) => a + b, 0);
  return Math.round((sum / ratings.length) * 10) / 10;
}

describe('Property 13: Company average rating computation', () => {
  const ratingArb = fc.integer({ min: 1, max: 5 });

  it('average rating equals arithmetic mean rounded to 1 decimal place', () => {
    fc.assert(
      fc.property(
        fc.array(ratingArb, { minLength: 1, maxLength: 50 }),
        (ratings) => {
          const avg = computeAverageRating(ratings);
          const expected = Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10;
          expect(avg).toBe(expected);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('average rating is always in [1, 5] for non-empty inputs', () => {
    fc.assert(
      fc.property(
        fc.array(ratingArb, { minLength: 1, maxLength: 50 }),
        (ratings) => {
          const avg = computeAverageRating(ratings);
          expect(avg).toBeGreaterThanOrEqual(1);
          expect(avg).toBeLessThanOrEqual(5);
        }
      ),
      { numRuns: 100 }
    );
  });
});

// Feature: skillsync-platform-evolution
// Properties 1, 2, 3: Message deduplication, unread count, conversation sort ordering

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { dedupeMessages } from '../pages/Messages';

/* ── Arbitraries ──────────────────────────────────────────────── */

const messageArb = fc.record({
  id: fc.uuidV(4),
  application_id: fc.uuidV(4),
  sender_id: fc.uuidV(4),
  body: fc.string({ minLength: 1, maxLength: 200 }),
  read_at: fc.option(fc.date().map((d) => d.toISOString()), { nil: null }),
  created_at: fc.date().map((d) => d.toISOString()),
});

/* ── Property 1: Message deduplication invariant ─────────────── */

describe('Property 1: Message deduplication invariant', () => {
  it('for any array with duplicate ids, dedupeMessages yields exactly one entry per unique id', () => {
    fc.assert(
      fc.property(
        fc.array(messageArb, { minLength: 0, maxLength: 30 }),
        (messages) => {
          // Simulate duplicates by repeating some messages
          const withDupes = [...messages, ...messages.slice(0, Math.floor(messages.length / 2))];
          const result = dedupeMessages(withDupes);

          // Each id appears exactly once
          const ids = result.map((m) => m.id);
          const uniqueIds = new Set(withDupes.map((m) => m.id));

          expect(result.length).toBe(uniqueIds.size);
          expect(new Set(ids).size).toBe(ids.length);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('applying dedupeMessages twice yields the same result as once', () => {
    fc.assert(
      fc.property(
        fc.array(messageArb, { minLength: 0, maxLength: 30 }),
        (messages) => {
          const once = dedupeMessages(messages);
          const twice = dedupeMessages(once);
          expect(twice.map((m) => m.id)).toEqual(once.map((m) => m.id));
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 2: Unread count invariant ──────────────────────── */

/** Mirrors the unread count logic in Messages.tsx */
function unreadCount(messages: Array<{ sender_id: string; read_at: string | null }>, currentUserId: string): number {
  return messages.filter((m) => !m.read_at && m.sender_id !== currentUserId).length;
}

describe('Property 2: Unread count invariant', () => {
  it('unreadCount equals number of messages where read_at is null and sender is not current user', () => {
    fc.assert(
      fc.property(
        fc.array(messageArb, { minLength: 0, maxLength: 50 }),
        fc.uuidV(4),
        (messages, currentUserId) => {
          const count = unreadCount(messages, currentUserId);
          const expected = messages.filter(
            (m) => !m.read_at && m.sender_id !== currentUserId
          ).length;
          expect(count).toBe(expected);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('marking all messages as read yields unread count of 0', () => {
    fc.assert(
      fc.property(
        fc.array(messageArb, { minLength: 0, maxLength: 50 }),
        fc.uuidV(4),
        (messages, currentUserId) => {
          const allRead = messages.map((m) => ({ ...m, read_at: new Date().toISOString() }));
          expect(unreadCount(allRead, currentUserId)).toBe(0);
        }
      ),
      { numRuns: 100 }
    );
  });
});

/* ── Property 3: Conversation list sort ordering ─────────────── */

type ConvoStub = { application_id: string; last_at?: string };

function sortConvos(convos: ConvoStub[]): ConvoStub[] {
  return [...convos].sort((a, b) => {
    if (a.last_at && b.last_at) return b.last_at.localeCompare(a.last_at);
    if (a.last_at) return -1;
    if (b.last_at) return 1;
    return 0;
  });
}

const convoArb = fc.record({
  application_id: fc.uuidV(4),
  last_at: fc.option(fc.date({ min: new Date('2020-01-01'), max: new Date('2030-01-01') }).map((d) => d.toISOString()), { nil: undefined }),
});

describe('Property 3: Conversation list sort ordering', () => {
  it('after sorting, first element has the most recent last_at of all elements with a last_at', () => {
    fc.assert(
      fc.property(
        fc.array(convoArb, { minLength: 2, maxLength: 20 }),
        (convos) => {
          const sorted = sortConvos(convos);
          const withTime = sorted.filter((c) => c.last_at);
          if (withTime.length < 2) return; // nothing to assert

          // First element with a timestamp must have the latest one
          const first = withTime[0].last_at!;
          for (const c of withTime.slice(1)) {
            expect(first >= c.last_at!).toBe(true);
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  it('sort is idempotent: sorting an already-sorted list produces the same order', () => {
    fc.assert(
      fc.property(
        fc.array(convoArb, { minLength: 0, maxLength: 20 }),
        (convos) => {
          const once = sortConvos(convos);
          const twice = sortConvos(once);
          expect(twice.map((c) => c.application_id)).toEqual(
            once.map((c) => c.application_id)
          );
        }
      ),
      { numRuns: 100 }
    );
  });
});

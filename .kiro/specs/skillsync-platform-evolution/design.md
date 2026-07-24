# Design Document: SkillSync Platform Evolution

## Overview

SkillSync is a React 18 + TypeScript SPA backed by Supabase (Postgres, Realtime, Storage, Edge Functions). The platform connects students/job-seekers with companies through skill-based match scoring, ATS resume analysis, and application tracking. This evolution extends SkillSync from a functional prototype into a production-grade recruitment platform comparable to LinkedIn, Naukri, and Glassdoor.

The design follows an **additive, non-breaking strategy**: every new capability is layered onto the existing routing, auth, and data model. Schema changes are shipped as Supabase migration files. Each module is independently implementable with a passing TypeScript build as the gate between phases.

### Scope Summary

| Phase | Modules |
|---|---|
| Phase 1 | Messaging System Fix, Advanced Job Search |
| Phase 2 | Resume Upload Fix, Mobile Responsiveness, Landing Page Fixes, Professional Terminology, Auth Improvements, Candidate Profile Upgrade, Company Pages Upgrade |
| Phase 3 | Recruiter Experience, Application Tracking, Notifications & Alerts, Admin Dashboard |
| Phase 4 | Company Verification Workflow |
| Ongoing | UI/UX Modernisation, Analytics Upgrade, Security & Performance |

---

## Architecture

The application is a single-page application with a client-server split as follows:

```mermaid
graph TD
    Browser["Browser (React 18 SPA)"]
    
    subgraph Supabase
        Postgres[(Postgres + RLS)]
        Realtime["Realtime (WebSocket)"]
        Storage["Storage (S3-compatible)"]
        EdgeFn["Edge Functions (Deno)"]
        Auth["Supabase Auth"]
    end

    Browser -->|PostgREST / RPC| Postgres
    Browser -->|WebSocket subscription| Realtime
    Browser -->|Signed URL| Storage
    Browser -->|HTTP invoke| EdgeFn
    Browser -->|JWT / OAuth| Auth

    Postgres -->|trigger / cron| EdgeFn
    EdgeFn -->|INSERT| Postgres
```

### Key Architectural Principles

1. **Client-heavy**: Business logic (match scoring, ATS scoring, filter predicates, completeness) runs in the browser as pure TypeScript functions. This makes them trivially testable with property-based tests.
2. **Supabase as backend**: All persistence, auth, file storage, and push via Realtime go through Supabase. We do not introduce a custom backend server.
3. **RLS as security boundary**: Every table has Row-Level Security enabled. Application code cannot bypass data ownership rules.
4. **React Query for server state**: All Supabase reads are wrapped in `useQuery` hooks, giving automatic caching, background refresh, and stale-while-revalidate behaviour.
5. **Lazy-loaded routes**: Heavy pages (`AdminPanel`, `CompanyAnalytics`, `AllApplicantsPage`, `ApplicantsPage`, `ChatPage`) are code-split via `React.lazy` + `Suspense` to keep the initial bundle small.

---

## Components and Interfaces

### New Pages and Routes

| Route | Component | Role |
|---|---|---|
| `/company/jobs/:id/pipeline` | `KanbanPipeline` | company |
| `/auth?mode=forgot-password` | `Auth` (mode branch) | public |
| `/auth?mode=reset-password` | `Auth` (mode branch) | public |
| `/pricing` | `PricingPage` | public |
| `/admin` | `AdminPanel` (existing, extended) | admin |

### New Shared Components

| Component | Purpose |
|---|---|
| `SkeletonPage` / per-page skeletons | Replace `Loader2` full-page spinners |
| `EmptyState` | Illustrated empty states with CTA |
| `PortfolioLinksEditor` | Add/edit/delete portfolio links |
| `WorkExperienceEditor` | Structured work experience form |
| `CertificationsEditor` | Certification entry form |
| `SkillProficiencyInput` | Skills with proficiency level picker |
| `PasswordStrengthMeter` | Real-time password quality indicator |
| `ApplicationTimeline` | Vertical timeline from `application_status_history` |
| `KanbanBoard` | Drag-and-drop pipeline columns |
| `RecruiterNotepad` | Private notes on applications |
| `EmailTemplateComposer` | Template with variable substitution |
| `VerificationBadge` | Filled checkmark badge alongside company name |
| `FollowButton` (existing) | Already implemented — extend with count display |

### Module Interaction Diagram

```mermaid
graph LR
    JobsBrowse --> JobUtils["jobUtils.ts\n(filter/sort)"]
    JobsBrowse --> Match["match.ts\n(score)"]
    StudentProfile --> ProfileCompleteness["profileCompleteness.ts"]
    StudentProfile --> ResumeScore["resumeScore.ts"]
    ApplicantsPage --> KanbanBoard
    KanbanBoard --> StatusHistory["application_status_history"]
    Messages --> SupabaseRealtime
    Notifications --> SupabaseRealtime
    JobAlerts --> EdgeFunction["job-alert Edge Function"]
    AdminPanel --> EdgeFunction
```

---

## Data Models

### Schema Changes (Migration Files Required)

#### 1. `messages` table — new columns

```sql
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS attachment_name TEXT,
  ADD COLUMN IF NOT EXISTS attachment_size INT;
```

#### 2. `application_status` enum — add `withdrawn`

```sql
ALTER TYPE public.application_status ADD VALUE IF NOT EXISTS 'withdrawn';
```

#### 3. New tables

```sql
-- Saved job search configurations
CREATE TABLE public.saved_searches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  filters JSONB NOT NULL DEFAULT '{}',
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.saved_searches ENABLE ROW LEVEL SECURITY;

-- Portfolio links
CREATE TABLE public.portfolio_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  label TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.portfolio_links ENABLE ROW LEVEL SECURITY;

-- Structured work experience
CREATE TABLE public.work_experience (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  company_name TEXT NOT NULL,
  job_title TEXT NOT NULL,
  start_month INT NOT NULL,   -- 1–12
  start_year INT NOT NULL,
  end_month INT,              -- NULL means "Present"
  end_year INT,
  is_current BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.work_experience ENABLE ROW LEVEL SECURITY;

-- Certifications
CREATE TABLE public.certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  issuing_org TEXT NOT NULL,
  issue_month INT NOT NULL,
  issue_year INT NOT NULL,
  expiry_month INT,
  expiry_year INT,
  credential_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.certifications ENABLE ROW LEVEL SECURITY;

-- Skills with proficiency (rich; flat skills[] kept in sync on student_profiles)
CREATE TABLE public.student_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  skill_name TEXT NOT NULL,
  proficiency TEXT NOT NULL CHECK (proficiency IN ('beginner','intermediate','advanced','expert')),
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE(user_id, skill_name)
);
ALTER TABLE public.student_skills ENABLE ROW LEVEL SECURITY;

-- Private recruiter notes
CREATE TABLE public.recruiter_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.recruiter_notes ENABLE ROW LEVEL SECURITY;

-- Company verification requests
CREATE TABLE public.company_verification_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ
);
ALTER TABLE public.company_verification_requests ENABLE ROW LEVEL SECURITY;
```

#### 4. `company_profiles` — new columns

```sql
ALTER TABLE public.company_profiles
  ADD COLUMN IF NOT EXISTS verified BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recruiter_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (recruiter_status IN ('pending','approved','rejected','suspended'));
```

#### 5. `student_profiles` — new columns

```sql
ALTER TABLE public.student_profiles
  ADD COLUMN IF NOT EXISTS phone TEXT,
  ADD COLUMN IF NOT EXISTS resume_url TEXT,
  ADD COLUMN IF NOT EXISTS resume_text TEXT,
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS open_to_work BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS global_ats_score INT;
```

### Existing Tables (No Schema Change)

| Table | Usage |
|---|---|
| `profiles` | Full name, email, avatar |
| `student_profiles` | Core student data (skills[], education, etc.) |
| `company_profiles` | Company name, industry, location, logo |
| `jobs` | Job postings (required_skills, work_mode, salary) |
| `applications` | Applications with match/ats scores and status |
| `application_status_history` | Audit trail for status changes |
| `messages` | Conversation messages per application |
| `notifications` | In-app notifications |
| `interviews` | Scheduled interview records |
| `saved_jobs` | Student bookmarks |
| `reviews` | Company reviews by students |
| `company_follows` | Follow relationships |
| `user_roles` | Role assignments |

### TypeScript Interfaces (New)

```typescript
// src/types/profile.ts

export interface PortfolioLink {
  id: string;
  user_id: string;
  url: string;           // validated: must start with https://
  label: string;
  sort_order: number;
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
}

export type ProficiencyLevel = 'beginner' | 'intermediate' | 'advanced' | 'expert';

export interface StudentSkill {
  id: string;
  user_id: string;
  skill_name: string;
  proficiency: ProficiencyLevel;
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
}
```

```typescript
// src/types/recruiter.ts

export interface RecruiterNote {
  id: string;
  application_id: string;
  author_id: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export interface EmailTemplate {
  type: 'interview_invitation' | 'application_rejection';
  subject: string;
  body: string;
}

export const EMAIL_TEMPLATES: Record<string, EmailTemplate> = {
  interview_invitation: {
    type: 'interview_invitation',
    subject: 'Interview Invitation – {{job_title}} at {{company_name}}',
    body: `Dear {{candidate_name}},\n\nWe are pleased to invite you for an interview for the {{job_title}} position at {{company_name}}.\n\nScheduled for: {{interview_datetime}}\n\nWe look forward to speaking with you.\n\nBest regards,\n{{company_name}} Talent Team`,
  },
  application_rejection: {
    type: 'application_rejection',
    subject: 'Your Application for {{job_title}} at {{company_name}}',
    body: `Dear {{candidate_name}},\n\nThank you for your interest in the {{job_title}} position at {{company_name}}. After careful consideration, we have decided to move forward with other candidates.\n\nWe wish you the best in your job search.\n\nBest regards,\n{{company_name}} Talent Team`,
  },
};
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The following properties are derived from the prework analysis of the acceptance criteria. Each targets a **pure function or deterministic computation** within the codebase, making it cost-effective to run 100+ iterations.

Properties from the requirements document (P1–P22) are reproduced here in design form, after reflection to eliminate redundancy. Properties P10 and P11 (follow count) are consolidated into one. Properties P7 and P8 (completeness) are kept separate because they test different invariants (monotonicity vs. range). P12 and P13 (funnel/hire rate) are kept separate. P16 and P17 (file validation) are consolidated.

---

### Property 1: Message deduplication invariant

*For any* array of message objects where some messages share the same `id`, the deduplication check used in the realtime subscription handler (`prev.some(x => x.id === m.id)`) SHALL produce a final list where each `id` appears exactly once.

**Validates: Requirements 1.3**

---

### Property 2: Unread count invariant

*For any* array of messages and any `current_user_id`, the computed unread count SHALL equal the number of messages where `read_at` is `null` and `sender_id` is not `current_user_id`.

**Validates: Requirements 1.5**

---

### Property 3: Conversation list sort ordering

*For any* array of conversation objects each with a `last_at` timestamp (or `undefined`), after applying the sort comparator, the element at index 0 SHALL have a `last_at` value greater than or equal to every other element's `last_at` value.

**Validates: Requirements 1.8**

---

### Property 4: Job filter subset invariant

*For any* job list and any combination of active filter predicates (keyword, work mode, job type, experience level, salary bracket, location), the filtered result SHALL be a subset of the original job list — no job appears in the filtered result that was not in the input.

**Validates: Requirements 2.1–2.4**

---

### Property 5: Job filter idempotence

*For any* job list `J` and filter configuration `F`, applying `applyFilters(J, F)` twice SHALL produce the same result as applying it once: `applyFilters(applyFilters(J, F), F)` deep-equals `applyFilters(J, F)`.

**Validates: Requirements 2.1–2.4**

---

### Property 6: Match score range

*For any* valid `StudentMatchInput` and `JobMatchInput`, `computeMatchScore` SHALL return an integer in the closed interval [0, 100].

**Validates: Requirements 2.10** (match sort depends on valid scores)

---

### Property 7: Saved search round-trip

*For any* `JobFilters` object serialised to JSON and deserialised back (as would happen when persisting to `saved_searches` and reloading), the deserialised object SHALL be structurally equal to the original.

**Validates: Requirements 2.7**

---

### Property 8: Profile completeness monotonicity

*For any* two `StudentProfileArgs` objects `A` and `B` where `B` has at least one more field filled in than `A` and no field removed, `computeStudentCompleteness(B).percent` SHALL be greater than or equal to `computeStudentCompleteness(A).percent`.

**Validates: Requirements 4.8, 9** (completeness with new fields)

---

### Property 9: Profile completeness range

*For any* `StudentProfileArgs` input, `computeStudentCompleteness` SHALL return a `percent` value in [0, 100].

**Validates: Requirements 4.8, 9**

---

### Property 10: Work experience date ordering invariant

*For any* work experience entry where `is_current` is `false`, the validation function SHALL accept the entry if and only if `(end_year * 12 + end_month) >= (start_year * 12 + start_month)`, and SHALL reject it otherwise.

**Validates: Requirements 4.3**

---

### Property 11: Skill proficiency flat extraction round-trip

*For any* array of `StudentSkill` objects (each with `skill_name` and `proficiency`), extracting the flat skill names array SHALL produce exactly the `skill_name` values with no duplicates and no proficiency levels included.

**Validates: Requirements 4.4–4.5**

---

### Property 12: Company follow count / follow-unfollow round-trip

*For any* (student, company) pair and an initial follow count `n`, following then immediately unfollowing SHALL leave the follow count at `n`. The displayed follower count SHALL equal the number of distinct rows in `company_follows` for that `company_id`.

**Validates: Requirements 5.2, 5.3** (consolidates former P10 and P11)

---

### Property 13: Company average rating computation

*For any* non-empty array of integer ratings in [1, 5], the computed average rating SHALL equal `Math.round((sum / count) * 10) / 10` — i.e., the arithmetic mean rounded to one decimal place.

**Validates: Requirements 5.5**

---

### Property 14: Application funnel monotonicity

*For any* student's application history, the count of applications at each successive funnel stage SHALL be less than or equal to the count at the preceding stage: `accepted <= interview <= shortlisted <= applied`.

**Validates: Requirements 9.1**

---

### Property 15: Hire rate range

*For any* company analytics state, the computed hire rate (`acceptedCount / max(totalApplications, 1)`) SHALL be in the closed interval [0, 1].

**Validates: Requirements 9.3**

---

### Property 16: Bulk status action completeness

*For any* selection `S` of `N` application IDs and a target status `T`, after `bulkUpdate(S, T)`, exactly `N` application rows SHALL have `status === T`, and exactly `N` notification rows SHALL have been inserted.

**Validates: Requirements 6.1–6.2**

---

### Property 17: Resume file validation invariant

*For any* file input object, the validation function SHALL accept the file if and only if `file.type` is `'application/pdf'` or `'application/vnd.openxmlformats-officedocument.wordprocessingml.document'` **and** `file.size <= 5 * 1024 * 1024`. Any file failing either condition SHALL be rejected before any network call is made.

**Validates: Requirements 11.1–11.2** (consolidates P16 and P17)

---

### Property 18: Password strength meter completeness

*For any* password string of length 0 to 128 characters, `computePasswordStrength(p)` SHALL return exactly one of `'Weak' | 'Fair' | 'Strong' | 'Very Strong'` and SHALL never return `null` or `undefined`.

**Validates: Requirements 15.2**

---

### Property 19: Forgot-password flow idempotence

*For any* valid-format email address, calling the forgot-password submission twice in sequence SHALL both times result in the same user-visible confirmation message being displayed and SHALL not throw an unhandled error or crash the form.

**Validates: Requirements 15.7**

---

### Property 20: Admin broadcast completeness

*For any* announcement with title `T` and body `B`, after the broadcast Edge Function completes, every user ID present in the `profiles` table at the time of submission SHALL have exactly one notification row with `type = 'announcement'`, `title = T`, and `body = B`.

**Validates: Requirements 16.9**

---

### Property 21: Verification request uniqueness invariant

*For any* `company_id`, the system SHALL permit at most one row in `company_verification_requests` with `status = 'pending'` at any time. Attempting to insert a second pending request while one already exists SHALL be blocked at the application layer before any database INSERT is made.

**Validates: Requirements 17.2–17.3**

---

## Error Handling

### Client-Side Strategy

| Scenario | Handling |
|---|---|
| Supabase query error | Destructure `error` from result, surface via `toast({ variant: 'destructive' })` with `error.message` |
| Realtime channel error | Log warning, attempt reconnect with exponential back-off (1s → 2s → 4s → … up to 30s) |
| File upload > 5 MB or wrong type | Validate client-side before any fetch; show inline error message near input |
| Optimistic update fails | Roll back local state and show inline retry indicator on the affected message bubble |
| Network offline | React Query `retry: 3` with exponential back-off; show a global `Sonner` toast "You appear to be offline." |
| Auth token expired | `supabase.auth.onAuthStateChange` fires `SIGNED_OUT`; `AuthProvider` clears state; `ProtectedRoute` redirects to `/auth` |
| Edge Function error | Parse `error.message` from the HTTP response body and surface in UI |

### Form Validation Strategy

All forms use **React Hook Form + Zod** for schema-driven validation:

- `onBlur` validation for email, URL, and name fields
- `onSubmit` validation with inline per-field errors
- No form submission while `isSubmitting` is true (disabled submit button)
- Zod schemas are colocated with each form component for maintainability

### RLS Error Handling

Postgres RLS denials return HTTP 403 from the PostgREST layer. The application treats any `error.code === 'PGRST116'` or `status === 403` as a permission error and shows "You don't have permission to perform this action." rather than exposing the raw error.

---

## Testing Strategy

### Overview

The project uses **Vitest** (already configured) with **@testing-library/react** for component tests. Property-based tests use **[fast-check](https://github.com/dubzzz/fast-check)** — a mature TypeScript PBT library with excellent Vitest integration.

```bash
npm install --save-dev fast-check
```

### Dual Testing Approach

- **Unit / example tests**: Specific scenarios, edge cases, integration points, and UI behaviours that don't vary meaningfully over input spaces.
- **Property-based tests**: Universal behavioural contracts on pure functions, run with ≥ 100 iterations each.

### Property-Based Tests (vitest + fast-check)

Each property listed in the Correctness Properties section maps to exactly one property-based test. All tests live in `src/test/`.

Configuration requirement: every property test runs with `{ numRuns: 100 }` minimum.

Tag format for each test:
```typescript
// Feature: skillsync-platform-evolution, Property N: <property_text>
```

**Files and properties:**

| Test File | Properties Covered |
|---|---|
| `src/test/messaging.test.ts` | P1 (deduplication), P2 (unread count), P3 (conversation sort) |
| `src/test/jobSearch.test.ts` | P4 (filter subset), P5 (filter idempotence), P6 (match score range), P7 (saved search round-trip) |
| `src/test/profile.test.ts` | P8 (completeness monotonicity), P9 (completeness range), P10 (work experience dates), P11 (skill flat extraction) |
| `src/test/company.test.ts` | P12 (follow round-trip), P13 (average rating) |
| `src/test/analytics.test.ts` | P14 (funnel monotonicity), P15 (hire rate range) |
| `src/test/recruiter.test.ts` | P16 (bulk action completeness) |
| `src/test/resume.test.ts` | P17 (file validation invariant) |
| `src/test/auth.test.ts` | P18 (password strength completeness), P19 (forgot-password idempotence) |
| `src/test/admin.test.ts` | P20 (broadcast completeness), P21 (verification uniqueness) |

**Example property test structure:**

```typescript
// src/test/messaging.test.ts
// Feature: skillsync-platform-evolution, Property 1: Message deduplication invariant

import { describe, it } from 'vitest';
import * as fc from 'fast-check';

describe('Message deduplication invariant', () => {
  it('for any array of messages with duplicate ids, dedup yields one entry per unique id', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({ id: fc.uuidV(4), body: fc.string(), sender_id: fc.uuidV(4), read_at: fc.option(fc.string()) }),
          { minLength: 0, maxLength: 50 }
        ),
        (messages) => {
          // Simulate duplicates by repeating some messages
          const withDupes = [...messages, ...messages.slice(0, 3)];
          const seen = new Set<string>();
          const result = withDupes.filter(m => {
            if (seen.has(m.id)) return false;
            seen.add(m.id);
            return true;
          });
          const uniqueIds = new Set(withDupes.map(m => m.id));
          return result.length === uniqueIds.size;
        }
      ),
      { numRuns: 100 }
    );
  });
});
```

### Unit / Example Tests

Unit tests cover:
- Form validation edge cases (empty inputs, boundary values, invalid URL formats)
- Status label mapping (application status → display label)
- Toast messages on success and error paths
- Skeleton rendering vs. spinner on loading state
- Empty state rendering when list is empty
- Component snapshot tests for new UI components

### Integration Tests

Integration tests (manual or CI) cover:
- Supabase Realtime message delivery end-to-end
- Job alert trigger via Edge Function → notification insertion
- Admin broadcast Edge Function → notifications for all users
- Resume storage upload → signed URL retrieval

### Accessibility Testing

All interactive elements must pass:
- Keyboard navigation: Tab, Shift+Tab, Enter, Space, Escape
- `aria-label` or `alt` on all icon buttons and images
- WCAG 2.1 AA colour contrast (verified with browser DevTools / axe)

Full validation requires manual testing with assistive technologies (VoiceOver, NVDA) and expert review; automated tooling alone cannot guarantee compliance.

### Build Verification

After each module implementation:
```bash
npm run build    # must exit 0
npm run test     # vitest --run, must pass
npm run lint     # eslint, must have 0 errors
```

The initial JS bundle size (gzipped) must not increase by more than 50 KB from baseline, verified via Vite's bundle analyser.

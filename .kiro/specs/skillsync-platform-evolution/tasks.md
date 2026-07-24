# Implementation Plan: SkillSync Platform Evolution

## Overview

Incremental implementation of 11 modules layered onto the existing React 18 + Supabase codebase. Each task group corresponds to a phase from the design document. Every task builds on the previous ones; the final tasks wire all modules into the routing and shell. Schema migrations are shipped before the UI code that depends on them.

Implementation language: **TypeScript / React 18**
Test runner: **Vitest** with **fast-check** for property-based tests.

---

## Tasks

- [ ] 1. Database migrations and TypeScript type definitions
  - [ ] 1.1 Write Supabase migration: add `attachment_url`, `attachment_name`, `attachment_size` columns to `messages`; add `withdrawn` to `application_status` enum; add `verified` and `recruiter_status` columns to `company_profiles`; add phone/resume/avatar/open_to_work/global_ats_score columns to `student_profiles`
    - Create file `supabase/migrations/<timestamp>_platform_evolution_schema.sql`
    - _Requirements: 1.9, 4.4, 5.1, 7.6, 10.1_
  - [ ] 1.2 Write Supabase migration: create new tables `saved_searches`, `portfolio_links`, `work_experience`, `certifications`, `student_skills`, `recruiter_notes`, `company_verification_requests`
    - Each table must have `ENABLE ROW LEVEL SECURITY` and at least one RLS policy
    - _Requirements: 2.7, 4.1–4.6, 6.5, 10.1, 10.2, 17.9_
  - [ ] 1.3 Create `src/types/profile.ts` with `PortfolioLink`, `WorkExperienceEntry`, `ProficiencyLevel`, `StudentSkill`, `Certification` interfaces as defined in the design document
    - _Requirements: 4.1–4.6_
  - [ ] 1.4 Create `src/types/recruiter.ts` with `RecruiterNote`, `EmailTemplate` interfaces and the `EMAIL_TEMPLATES` constant with `interview_invitation` and `application_rejection` templates
    - Variable placeholders: `{{candidate_name}}`, `{{job_title}}`, `{{company_name}}`, `{{interview_datetime}}`
    - _Requirements: 6.5–6.7_
  - [ ] 1.5 Update `src/integrations/supabase/types.ts` to reflect the new tables and columns (`saved_searches`, `portfolio_links`, `work_experience`, `certifications`, `student_skills`, `recruiter_notes`, `company_verification_requests`, updated `messages`, `company_profiles`, `student_profiles`, `application_status` enum)
    - _Requirements: 1.9, 2.7, 4.1–4.6, 5.1, 6.5, 7.6_

- [ ] 2. Messaging System Fix
  - [ ] 2.1 Refactor `src/pages/Messages.tsx`: extract deduplication logic into a named `dedupeMessages` helper function and update the realtime `onInsert` handler to call it; add exponential back-off reconnect logic (1 s → 2 s → 4 s … capped at 30 s) when channel status is `CHANNEL_ERROR`
    - _Requirements: 1.3, 1.6_
  - [ ] 2.2 Add read-receipt display to message bubbles in `Messages.tsx`: show a single-tick SVG for delivered (inserted) messages and a double-tick for messages where `read_at` is non-null, visible only on the sender's own bubbles
    - _Requirements: 1.13_
  - [ ] 2.3 Implement typing indicator: broadcast a Supabase Presence event on the conversation channel whenever the draft input changes; render a "typing…" indicator in the chat header when the other participant is present and typing; clear it 3 s after the last presence heartbeat
    - _Requirements: 1.7_
  - [ ] 2.4 Implement file attachment support in `Messages.tsx`: add a paperclip button to the input bar, upload the selected file (PDF, image, DOCX; max 10 MB) to the `message-attachments` Storage bucket, store `attachment_url`, `attachment_name`, `attachment_size` on the message row, and render a download/preview chip on messages that have an `attachment_url`
    - _Requirements: 1.9, 1.10_
  - [ ] 2.5 Implement optimistic send with inline error and retry: render the message immediately on send, mark it with a pending state, and show an inline error chip with a "Retry" button if the Supabase insert fails
    - _Requirements: 1.11_
  - [ ]* 2.6 Write property test for message deduplication (Property 1)
    - **Property 1: Message deduplication invariant**
    - **Validates: Requirements 1.3**
    - File: `src/test/messaging.test.ts`
  - [ ]* 2.7 Write property tests for unread count (Property 2) and conversation sort ordering (Property 3)
    - **Property 2: Unread count invariant** — Validates: Requirements 1.5
    - **Property 3: Conversation list sort ordering** — Validates: Requirements 1.8
    - File: `src/test/messaging.test.ts`

- [ ] 3. Checkpoint — messaging module
  - Ensure `npm run build` exits 0 and `npm run test` passes before proceeding. Ask the user if any questions arise.

- [ ] 4. Advanced Job Search & Filters
  - [ ] 4.1 Extend `src/lib/jobUtils.ts`: add `industry` field to `JobFilters` type and `DEFAULT_FILTERS`; add industry predicate to the `applyFilters` function; add `saveSearchToDb` and `loadSavedSearchFromDb` functions that read/write to the `saved_searches` Supabase table
    - _Requirements: 2.4, 2.6, 2.7, 2.8_
  - [ ] 4.2 Update `src/pages/student/JobsBrowse.tsx`: add an Industry filter `<Select>` populated from distinct `company_profiles.industry` values; add a salary range slider (0–5,000,000, step 5,000); add "Save search" and "Restore saved search" buttons wired to `saveSearchToDb`/`loadSavedSearchFromDb`; add sort-order selector (Match %, Newest, Salary ↑, Salary ↓); add illustrated `EmptyState` component when no jobs match
    - _Requirements: 2.1–2.11_
  - [ ]* 4.3 Write property tests for job filter subset invariant (P4), filter idempotence (P5), match score range (P6), and saved search round-trip (P7)
    - **Property 4: Job filter subset invariant** — Validates: Requirements 2.1–2.4
    - **Property 5: Job filter idempotence** — Validates: Requirements 2.1–2.4
    - **Property 6: Match score range** — Validates: Requirements 2.10
    - **Property 7: Saved search round-trip** — Validates: Requirements 2.7
    - File: `src/test/jobSearch.test.ts`

- [ ] 5. Job Alerts & Notification Center improvements
  - [ ] 5.1 Create Supabase Edge Function `supabase/functions/job-alert/index.ts` that is triggered by a Postgres `AFTER INSERT` trigger on `jobs` (or by a scheduled cron): queries `saved_searches`, runs `applyFilters` against the new job, and inserts `notifications` rows (`type = 'job_alert'`) for every matched student
    - _Requirements: 3.1–3.2_
  - [ ] 5.2 Update `src/components/NotificationsBell.tsx` and `src/hooks/useNotifications.tsx`: add "Mark all as read" action (single `UPDATE` call); add date-grouped rendering (Today / Yesterday / Earlier); add "Load more" pagination beyond 20 items; display "9+" when unread count > 9; navigate to `notification.link` on click and mark as read
    - _Requirements: 3.4–3.8_

- [ ] 6. Candidate Profile Upgrade
  - [ ] 6.1 Create `src/components/PortfolioLinksEditor.tsx`: add/edit/delete up to 5 portfolio links with URL validation (`https://` prefix, well-formed) and a label field; integrate into `StudentProfilePage`
    - _Requirements: 4.1_
  - [ ] 6.2 Create `src/components/WorkExperienceEditor.tsx`: add/edit/delete structured work experience entries (company name, job title, start month/year, end month/year or "Present", description max 500 chars); validate end ≥ start when `is_current = false`; persist to `work_experience` table; integrate into `StudentProfilePage`
    - _Requirements: 4.2–4.3_
  - [ ] 6.3 Create `src/components/SkillProficiencyInput.tsx`: replace the existing flat `TagInput` for skills in `StudentProfilePage` with a skill + proficiency picker (up to 20 skills); on save write both `student_skills` table (rich) and `student_profiles.skills` flat array (for Match_Engine)
    - _Requirements: 4.4–4.5_
  - [ ] 6.4 Create `src/components/CertificationsEditor.tsx`: add/edit/delete up to 10 certification entries (name, issuing org, issue month/year, expiry month/year optional, credential URL optional); persist to `certifications` table; integrate into `StudentProfilePage`
    - _Requirements: 4.6_
  - [ ] 6.5 Update `src/lib/profileCompleteness.ts`: add `work_experience_count` (10 pts), `portfolio_links_count` (5 pts), `certifications_count` (5 pts) fields to the completeness computation; keep all existing fields and weights
    - _Requirements: 4.8_
  - [ ] 6.6 Update `src/pages/public/PublicStudentProfile.tsx`: add `<title>` tag with student name + headline and `<meta name="description">` with skills + preferred roles using `react-helmet-async` (or equivalent)
    - _Requirements: 4.7_
  - [ ] 6.7 Show completeness checklist in `StudentProfilePage` when `percent < 60`: render a progress bar and list of incomplete fields from `computeStudentCompleteness`, each with a CTA anchor scrolling to the relevant form section
    - _Requirements: 4.9_
  - [ ]* 6.8 Write property tests for profile completeness monotonicity (P8), completeness range (P9), work experience date validation (P10), and skill flat extraction round-trip (P11)
    - **Property 8: Profile completeness monotonicity** — Validates: Requirements 4.8
    - **Property 9: Profile completeness range** — Validates: Requirements 4.8
    - **Property 10: Work experience date ordering invariant** — Validates: Requirements 4.3
    - **Property 11: Skill proficiency flat extraction round-trip** — Validates: Requirements 4.4–4.5
    - File: `src/test/profile.test.ts`

- [ ] 7. Company Pages Upgrade
  - [ ] 7.1 Create `src/components/VerificationBadge.tsx`: render a filled checkmark icon badge; add it adjacent to the company name in `PublicCompanyProfile`, job cards in `JobsBrowse`, and applicant cards in `ApplicantsPage` when `company_profiles.verified = true`
    - _Requirements: 5.1_
  - [ ] 7.2 Update `src/components/FollowButton.tsx`: display the follower count from `company_follows` alongside the button; optimistically update count on follow/unfollow; prevent duplicate follows
    - _Requirements: 5.2–5.3_
  - [ ] 7.3 Update `src/components/ReviewsSection.tsx` and `src/pages/public/PublicCompanyProfile.tsx`: compute and display the average rating (arithmetic mean rounded to 1 dp); prevent duplicate reviews per student with an inline error; add "Current openings" section listing `is_open = true` jobs ordered by `created_at` descending
    - _Requirements: 5.4–5.7_
  - [ ]* 7.4 Write property tests for company follow/unfollow round-trip (P12) and average rating computation (P13)
    - **Property 12: Company follow count / follow-unfollow round-trip** — Validates: Requirements 5.2–5.3
    - **Property 13: Company average rating computation** — Validates: Requirements 5.5
    - File: `src/test/company.test.ts`

- [ ] 8. Checkpoint — profile, company, and search modules
  - Ensure `npm run build` exits 0 and `npm run test` passes. Ask the user if any questions arise.

- [ ] 9. Recruiter Experience Upgrade
  - [ ] 9.1 Update `src/pages/company/ApplicantsPage.tsx`: ensure bulk status action also inserts a `notifications` row for each affected applicant (same payload as individual status changes); validate that the notification insert is transactional with the status update
    - _Requirements: 6.1–6.2_
  - [ ] 9.2 Create `src/pages/company/KanbanPipeline.tsx` at route `/company/jobs/:id/pipeline`: render one column per status (`applied`, `shortlisted`, `interview`, `accepted`, `rejected`); implement drag-and-drop (using `@hello-pangea/dnd` or equivalent already in the project, else add it); on drop update `applications.status` and insert into `application_status_history` with `changed_by = auth.uid()`; opening interview column optionally triggers the existing `InterviewDialog`
    - Add the route to `src/App.tsx`
    - _Requirements: 6.3–6.4, 6.8_
  - [ ] 9.3 Create `src/components/RecruiterNotepad.tsx`: render a textarea + save/delete buttons for recruiter notes on a given application; read/write the `recruiter_notes` table; show only to the recruiter who owns the job; integrate into the expanded applicant card in `ApplicantsPage` and into `KanbanPipeline`
    - _Requirements: 6.5_
  - [ ] 9.4 Create `src/components/EmailTemplateComposer.tsx`: select a template type (interview invitation / application rejection); substitute `{{candidate_name}}`, `{{job_title}}`, `{{company_name}}`, `{{interview_datetime}}` with live values from the application; render an editable preview; add a "Copy to clipboard" button
    - Integrate into the expanded applicant card in `ApplicantsPage`
    - _Requirements: 6.6–6.7_
  - [ ]* 9.5 Write property test for bulk status action completeness (P16)
    - **Property 16: Bulk status action completeness**
    - **Validates: Requirements 6.1–6.2**
    - File: `src/test/recruiter.test.ts`

- [ ] 10. Application Tracking Upgrade
  - [ ] 10.1 Update `src/pages/student/MyApplications.tsx`: replace or extend the existing status display with the `ApplicationTimeline` component; fetch `application_status_history` for each application and pass it to the timeline; display the current status as the final active node with bold label and filled dot
    - _Requirements: 7.1–7.2_
  - [ ] 10.2 Add "Withdraw application" button to application cards in `MyApplications.tsx`: allow withdrawal only when status is `applied` or `shortlisted`; on confirm, update `applications.status` to `withdrawn`, insert into `application_status_history`, and insert a notification for the recruiter; show an error toast if status is `interview`, `accepted`, or `rejected`
    - _Requirements: 7.3–7.4_
  - [ ] 10.3 Ensure every application status change (individual update, bulk update, kanban drag, withdrawal) inserts a notification into `notifications` for the affected student with the new status label and link `/applications`; centralise this into a shared `notifyStatusChange` utility in `src/lib/notificationUtils.ts`
    - _Requirements: 7.5_

- [ ] 11. Analytics Upgrade
  - [ ] 11.1 Add student funnel chart to `src/pages/student/StudentDashboard.tsx` or a new `StudentAnalytics` section: display applied → shortlisted → interview → accepted counts, computed client-side from the student's own applications array; enforce the monotonicity constraint in the display layer
    - _Requirements: 9.1_
  - [ ] 11.2 Add monthly match score trend chart to the student analytics view: group the student's applications by month over the last 12 months and plot the average `match_score` per month using the existing `recharts` / `chart.tsx` component
    - _Requirements: 9.2_
  - [ ] 11.3 Extend `src/pages/company/CompanyAnalytics.tsx`: add hire rate display (`accepted_count / max(total, 1)` as a percentage); add funnel conversion chart (applied → shortlisted → interview → accepted) with absolute counts and percentage between stages; add a job-filter `<Select>` when the company has > 1 job
    - _Requirements: 9.3–9.6_
  - [ ]* 11.4 Write property tests for application funnel monotonicity (P14) and hire rate range (P15)
    - **Property 14: Application funnel monotonicity** — Validates: Requirements 9.1
    - **Property 15: Hire rate range** — Validates: Requirements 9.3
    - File: `src/test/analytics.test.ts`

- [ ] 12. Checkpoint — recruiter, tracking, and analytics modules
  - Ensure `npm run build` exits 0 and `npm run test` passes. Ask the user if any questions arise.

- [ ] 13. Resume Upload Fix
  - [ ] 13.1 Update the resume upload handler in `src/pages/student/StudentProfilePage.tsx`: accept DOCX in addition to PDF (MIME check for both types before any fetch); reject and show inline error for wrong type or > 5 MB; show an upload progress bar (using the Supabase Storage `onUploadProgress` callback); extract DOCX plain text via a lightweight client-side parser (e.g., `mammoth`) for ATS scoring
    - _Requirements: 11.1–11.3, 11.9_
  - [ ] 13.2 Add "Delete resume" button to `StudentProfilePage`: on confirm, delete the file from the `resumes` bucket, set `resume_url` and `resume_text` to NULL in `student_profiles`, clear the UI preview
    - _Requirements: 11.6_
  - [ ] 13.3 Add inline resume preview: after upload show a "Preview" link that generates a signed URL valid for 60 s; re-use this for the "Download" action
    - _Requirements: 11.4, 11.7_
  - [ ]* 13.4 Write property tests for resume file validation invariant (P17) — file type and size
    - **Property 17: Resume file validation invariant**
    - **Validates: Requirements 11.1–11.2**
    - File: `src/test/resume.test.ts`

- [ ] 14. Improved Auth Page
  - [ ] 14.1 Update `src/pages/Auth.tsx`: add show/hide password toggle (eye icon) to all password inputs on sign-in and sign-up forms; add `computePasswordStrength` pure function in `src/lib/passwordStrength.ts` returning `'Weak' | 'Fair' | 'Strong' | 'Very Strong'` based on length and character variety; render a `PasswordStrengthMeter` component below the sign-up password input; show inline warning when strength is "Weak" on submit (non-blocking)
    - _Requirements: 15.1–15.3_
  - [ ] 14.2 Add real-time inline field validation to the auth forms: on blur validate email format and name (non-empty) with `aria-describedby` error messages; disable submit while `isSubmitting`
    - _Requirements: 15.4–15.5_
  - [ ] 14.3 Implement "Forgot password" flow: add a "Forgot password?" link; reveal a sub-form to enter email; call `supabase.auth.resetPasswordForEmail` with `redirectTo = ${origin}/auth?mode=reset-password`; show confirmation "Check your email for a reset link." and disable the button after first send
    - _Requirements: 15.6–15.7_
  - [ ] 14.4 Implement "Reset password" flow: when `?mode=reset-password` is in the URL, render a form with "New password" + "Confirm new password"; validate match + minimum strength (8+ chars); call `supabase.auth.updateUser`; on success navigate to `/auth?mode=login` with a toast
    - _Requirements: 15.8–15.10_
  - [ ] 14.5 Add "Remember me" checkbox: when unchecked configure `persistSession: false` so the session lives only in `sessionStorage`
    - _Requirements: 15.11_
  - [ ]* 14.6 Write property tests for password strength completeness (P18) and forgot-password idempotence (P19)
    - **Property 18: Password strength meter completeness** — Validates: Requirements 15.2
    - **Property 19: Forgot-password flow idempotence** — Validates: Requirements 15.7
    - File: `src/test/auth.test.ts`

- [ ] 15. Admin Dashboard upgrades
  - [ ] 15.1 Update `src/pages/admin/AdminPanel.tsx`: add "Recruiters" tab listing `company` users with `recruiter_status`; implement Approve / Reject / Suspend / Reinstate actions that update `company_profiles.recruiter_status` and insert a notification to the recruiter; add "Candidates" tab with Delete action via Edge Function; add "Content" tab with job/review delete; add aggregate stats header (users by role, open jobs, total applications, pending approvals)
    - _Requirements: 16.1–16.8, 16.12_
  - [ ] 15.2 Create Supabase Edge Function `supabase/functions/admin-broadcast/index.ts`: accepts `{ title, body }` from the Admin API call, queries all rows in `profiles`, inserts one `notifications` row per user with `type = 'announcement'`; add a "Broadcast announcement" form to the Admin Panel "Announcements" tab that calls this function
    - _Requirements: 16.9_
  - [ ] 15.3 Add "Messages" tab to Admin Panel: search conversations by application ID or participant email; display message content; allow deletion of individual messages via a `DELETE` from `messages` table; show success toast without page reload
    - _Requirements: 16.10–16.11_
  - [ ]* 15.4 Write property tests for admin broadcast completeness (P20) and verification request uniqueness (P21)
    - **Property 20: Admin broadcast completeness** — Validates: Requirements 16.9
    - **Property 21: Verification request uniqueness invariant** — Validates: Requirements 17.2–17.3
    - File: `src/test/admin.test.ts`

- [ ] 16. Company Verification Workflow
  - [ ] 16.1 Add "Request Verification" button to `src/pages/company/CompanyProfilePage.tsx`: visible when `verified = false` and no pending request exists; on click insert a row into `company_verification_requests` and show "Verification pending — under review." status; when a pending request already exists, show the status indicator instead of the button
    - _Requirements: 17.1–17.3_
  - [ ] 16.2 Add "Verification Requests" tab to `AdminPanel`: list all pending `company_verification_requests` with company info; Approve action sets `status = 'approved'`, `approved_at = now()`, `company_profiles.verified = true`, and sends a notification; Reject action sets `status = 'rejected'` and sends a notification
    - _Requirements: 17.4–17.6_
  - [ ] 16.3 Update `src/pages/public/PublicCompanyProfile.tsx` and `CompanyProfilePage.tsx`: show `VerificationBadge` and "Verified since [Month YYYY]" when `verified = true`; hide both when `verified = false`
    - _Requirements: 17.7–17.8_

- [ ] 17. UI/UX Modernisation
  - [ ] 17.1 Create `src/components/SkeletonPage.tsx` and per-page skeleton variants; replace every full-page `<Loader2>` spinner in `StudentDashboard`, `JobsBrowse`, `JobDetail`, `MyApplications`, `StudentProfilePage`, `CompanyDashboard`, `ManageJobs`, `ApplicantsPage`, `CompanyAnalytics`, `AdminPanel`, and `Messages` with the appropriate skeleton component
    - _Requirements: 8.1, 8.7_
  - [ ] 17.2 Create `src/components/EmptyState.tsx` with an SVG icon, heading, and CTA slot; integrate into every list page that renders an empty state (jobs, applicants, applications, messages, saved jobs, notifications)
    - _Requirements: 8.2_
  - [ ] 17.3 Audit all icon buttons, images, and avatar elements across the codebase; add missing `aria-label` or `alt` attributes; verify all form controls have associated `<Label>` elements; use `role="status"` on loading skeletons
    - _Requirements: 8.3–8.4_
  - [ ] 17.4 Add CSS transition classes (`transition-all duration-150` through `duration-300`) to card hover states, dropdown opens, modal entrances, and `StatusBadge` changes; verify no jank on 60 fps devices
    - _Requirements: 8.5_
  - [ ] 17.5 Audit every page at 375 px viewport width using browser DevTools; fix any horizontal overflow, overlapping elements, or unreachable inputs; ensure all touch targets are ≥ 44 × 44 px and `font-size` on inputs is ≥ 16 px on mobile
    - _Requirements: 8.6, 12.1–12.7_

- [ ] 18. Security, Performance, and Lazy Loading
  - [ ] 18.1 Update `src/App.tsx`: convert `AdminPanel`, `CompanyAnalytics`, `AllApplicantsPage`, `ApplicantsPage`, and `ChatPage` to `React.lazy` + `Suspense` with a skeleton fallback; add `KanbanPipeline` to the same lazy-loading pattern
    - _Requirements: 10.5_
  - [ ] 18.2 Write Supabase migration: add RLS policies for all new tables (`saved_searches`, `portfolio_links`, `work_experience`, `certifications`, `student_skills`, `recruiter_notes`, `company_verification_requests`); ensure `messages` policy uses `is_application_participant`; ensure `recruiter_notes` policy checks company ownership; add a migration comment flagging any table still missing a policy
    - _Requirements: 10.1–10.3_
  - [ ] 18.3 Run `npm run build` and verify the gzipped initial bundle increase vs. baseline is ≤ 50 KB using Vite's rollup-plugin-visualizer output; if over budget, split the largest chunks further with additional `React.lazy` imports
    - _Requirements: 10.7_

- [ ] 19. Landing Page Fixes and Professional Terminology
  - [ ] 19.1 Update `src/pages/Landing.tsx`: replace all `href="#"` / `to="#"` links with real routes or `mailto:` links; add `/pricing` route with a `PricingPage` component (or pricing section anchor); replace About/Blog/Careers with "Coming soon" state; add real Privacy Policy and Terms of Service modal overlays; replace social links with real URLs or remove them; show "Open dashboard" CTA for authenticated users; fix mobile responsiveness at 320 px
    - _Requirements: 13.1–13.8_
  - [ ] 19.2 Global terminology pass: replace "Student" with "Candidate" in recruiter-facing views (`ApplicantsPage`, `KanbanPipeline`, `AdminPanel` users tab, notification messages sent to company users); replace "accepted" with "Hired" / "Offer Extended" and "rejected" with "Not Selected" in all display strings (not in DB values); update "Job" to "Job Opening" / "Position" in company-facing forms; update "Status" labels to "Application Status"; replace "Company user" with "Recruiter" in help text
    - _Requirements: 14.1–14.9_

- [ ] 20. Final checkpoint — full integration
  - Wire all new routes into `src/App.tsx` (KanbanPipeline, PricingPage, `/auth?mode=forgot-password`, `/auth?mode=reset-password`); confirm all `React.lazy` boundaries have `Suspense` fallbacks; run `npm run build`, `npm run test`, and `npm run lint`; ensure 0 TypeScript errors, 0 lint errors, and all tests pass. Ask the user if any questions arise.

---

## Notes

- Tasks marked with `*` are optional property-based tests — they can be skipped for a faster MVP but are strongly recommended to verify correctness contracts.
- Each task references its requirements clause(s) for traceability.
- All schema migrations must be applied (or run locally via `supabase db push`) before the UI tasks that depend on them.
- Property tests use `fast-check` with `{ numRuns: 100 }` minimum per property.
- The `application_status` enum change (add `withdrawn`) requires the migration in task 1.1 before any UI references it.
- `react-helmet-async` may need to be added if not already present (`npm install react-helmet-async`).
- `mammoth` may need to be added for DOCX text extraction (`npm install mammoth`).

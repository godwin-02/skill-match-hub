# Requirements Document

## Introduction

SkillSync is a React 18 + Supabase SPA that connects students/job-seekers with companies via skill-based match scoring, ATS resume analysis, and application tracking. This document specifies the requirements for evolving SkillSync from its current state into a production-grade recruitment platform comparable to LinkedIn, Naukri, Indeed, Glassdoor, and Internshala.

The evolution is **additive and non-breaking**: existing routing, authentication, database tables, and features must remain fully functional throughout. Every new capability is an extension of what already exists. Schema changes require migration files. Modules are implemented one at a time with a passing build as the gate between modules.

Priority order for implementation: **(Phase 1)** Messaging fix, Advanced job search; **(Phase 2)** Resume Upload fix, Mobile Responsiveness, Landing Page fixes, Professional Terminology, Auth improvements, Candidate profile upgrades, Company pages upgrade; **(Phase 3)** Recruiter experience, Application tracking, Notifications & alerts, Admin Dashboard; **(Phase 4)** Company Verification workflow; **(Ongoing)** UI/UX modernisation, Analytics upgrade, Security & performance.

---

## Glossary

- **Messaging_System**: The real-time recruiter ↔ applicant chat built on Supabase Realtime and the `messages` table.
- **Conversation**: A message thread scoped to a single `application_id`.
- **Job_Search_Engine**: The client-side and server-side search and filter layer over the `jobs` table.
- **Match_Engine**: The existing pure-function scoring module in `src/lib/match.ts` that computes a 0–100 skill/role/experience/location score.
- **ATS_Scorer**: The existing pure-function module in `src/lib/resumeScore.ts` that scores a resume text 0–100.
- **Student_Profile**: The combined record from the `profiles` and `student_profiles` tables representing a job-seeker.
- **Company_Profile**: The combined record from the `profiles` and `company_profiles` tables representing an employer.
- **Kanban_Pipeline**: A drag-and-drop board where columns represent application statuses.
- **Notification_Center**: The existing bell-icon popover in `AppShell` powered by the `notifications` table and Supabase Realtime.
- **Job_Alert**: A saved search configuration that triggers notifications when matching new jobs are posted.
- **Profile_Completeness**: The weighted percentage score computed by `src/lib/profileCompleteness.ts`.
- **RLS**: Row-Level Security policies on Supabase Postgres tables.
- **Edge_Function**: A Deno function deployed to Supabase's edge network (already used for `ats-score` and `parse-resume`).
- **Recruiter**: A user with the `company` role.
- **Applicant**: A user with the `student` role who has submitted an application.
- **Withdrawn**: A terminal application status added by this feature: the student voluntarily cancelled their application.
- **Proficiency_Level**: One of `beginner | intermediate | advanced | expert` attached to a skill entry in the Student_Profile.
- **Resume_Service**: The upload, storage, preview, and download subsystem for candidate resume files in Supabase Storage under the `resumes` bucket.
- **Auth_Page**: The `/auth` route rendered by `src/pages/Auth.tsx` covering sign-up, sign-in, forgot-password, and reset-password flows.
- **Landing_Page**: The public marketing page at `/` rendered by `src/pages/Landing.tsx`.
- **Admin_Dashboard**: The `/admin` route rendered by `src/pages/admin/AdminPanel.tsx`, accessible only to users with the `admin` role.
- **Recruiter_Status**: One of `pending | approved | suspended` representing a company account's moderation state, stored on `company_profiles.recruiter_status`.
- **Verification_Request**: A company's explicit request for a verified badge, stored in a `company_verification_requests` table with `status` of `pending | approved | rejected` and an `approved_at` timestamp.

---

## Requirements

---

### Requirement 1: Messaging System Fix

**User Story:** As a recruiter or applicant, I want to send and receive messages in real time without missed messages, duplicate entries, or stale data after a page refresh, so that I can communicate reliably about job applications.

#### Acceptance Criteria

1. WHEN a user sends a message, THE Messaging_System SHALL insert the message into the `messages` table and reflect it in the sender's UI within 500 ms without a page reload.
2. WHEN a new message is inserted into `messages`, THE Messaging_System SHALL deliver it to all active subscribers of that Conversation via Supabase Realtime within 2 seconds under normal network conditions.
3. WHEN a realtime message payload arrives, THE Messaging_System SHALL check whether the message `id` already exists in the local message list before appending it, so that no duplicate message is shown.
4. WHEN a user opens a Conversation, THE Messaging_System SHALL mark all messages in that Conversation where `sender_id != current_user_id` and `read_at IS NULL` as read by setting `read_at` to the current UTC timestamp.
5. WHEN a message is marked as read, THE Messaging_System SHALL update the unread badge count for that Conversation to reflect the new value within one render cycle.
6. WHEN the Supabase Realtime channel drops its connection, THE Messaging_System SHALL automatically attempt to reconnect using exponential back-off with a maximum interval of 30 seconds, and SHALL resume delivery of new messages upon successful reconnection.
7. WHEN a user is composing a message and has typed at least one character, THE Messaging_System SHALL broadcast a typing indicator to the other participant of the Conversation, and SHALL clear that indicator 3 seconds after the last keystroke.
8. THE Messaging_System SHALL order Conversation entries in the conversation list by the `created_at` of the most recent message in each Conversation, descending, so that the most recently active conversation appears first.
9. WHEN a user attaches a file to a message (PDF, image, DOCX; max 10 MB), THE Messaging_System SHALL upload the file to Supabase Storage under the `message-attachments` bucket and store the storage path as `attachment_url` on the message row.
10. WHEN a message has an `attachment_url`, THE Messaging_System SHALL render a download link or inline preview with the original filename and file size so the recipient can access the file.
11. IF a message send fails due to a network error, THEN THE Messaging_System SHALL display an inline error indicator on the optimistically rendered message and provide a retry action.
12. WHEN a user first loads the Messages page with an `applicationId` URL parameter, THE Messaging_System SHALL automatically open and scroll to the bottom of that Conversation.
13. THE Messaging_System SHALL display a delivered status indicator (single tick) when a message is persisted and a read status indicator (double tick) when `read_at` is set, consistent with the sender's own message bubbles only.

---

### Requirement 2: Advanced Job Search & Filters

**User Story:** As a student, I want to search for jobs using keywords and apply precise filters for location, salary, experience level, job type, work mode, and industry, so that I find the most relevant opportunities without scrolling through unrelated listings.

#### Acceptance Criteria

1. WHEN a student types a search query of 2 or more characters, THE Job_Search_Engine SHALL filter the job list to include only jobs where the query appears (case-insensitive) in the job `title`, `description`, or any element of `required_skills`.
2. WHEN a student applies the work mode filter with value `remote`, `hybrid`, or `onsite`, THE Job_Search_Engine SHALL include only jobs whose `work_mode` field equals the selected value.
3. WHEN a student applies a salary range filter with a minimum value, THE Job_Search_Engine SHALL include only jobs where `salary_max >= minimum_salary` OR `salary_min >= minimum_salary`.
4. WHEN a student applies both a keyword query and one or more dimension filters, THE Job_Search_Engine SHALL return only jobs that satisfy ALL active filter conditions simultaneously.
5. THE Job_Search_Engine SHALL expose a salary range slider that accepts minimum and maximum values in steps of 5,000, with a minimum of 0 and maximum of 5,000,000.
6. THE Job_Search_Engine SHALL expose an industry filter populated from the distinct `industry` values present in `company_profiles`, so that students can narrow results to a specific sector.
7. WHEN a student saves a search, THE Job_Search_Engine SHALL persist the current filter state (keyword, work_mode, job_type, experience_level, salary range, industry) to the `saved_searches` table linked to the student's user ID.
8. WHEN a student loads the Jobs Browse page after previously saving a search, THE Job_Search_Engine SHALL offer a one-click option to restore the most recently saved search filter state.
9. WHEN no jobs match the active filters, THE Job_Search_Engine SHALL display an illustrated empty state with a "Clear filters" action that resets all filters to their default values.
10. THE Job_Search_Engine SHALL preserve and display the existing match percentage sort as the default sort order, while also offering sort options for newest first, salary high-to-low, and salary low-to-high.
11. WHEN a student views a job, THE Job_Search_Engine SHALL record that job's `id` in the recently-viewed list (already implemented in `src/lib/recentJobs.ts`) and display up to 5 recently viewed jobs at the top of the Browse page.

---

### Requirement 3: Job Alerts & Notifications

**User Story:** As a student, I want to receive notifications when new jobs matching my criteria are posted, and I want an improved in-app notification center, so that I never miss a relevant opportunity.

#### Acceptance Criteria

1. WHEN a new job is inserted into the `jobs` table with `is_open = true`, THE Job_Alert_Engine SHALL query all `saved_searches` records and identify students whose saved search criteria match the new job using the existing Match_Engine.
2. WHEN a matching new job is found for a student's saved search, THE Job_Alert_Engine SHALL insert a notification into the `notifications` table with `type = 'job_alert'`, `title` containing the job title and company name, and a `link` to the job detail page.
3. WHERE a student has opted in to email digests, THE Job_Alert_Engine SHALL send a daily email summary of new matching jobs via a Supabase Edge Function triggered by a scheduled cron job.
4. THE Notification_Center SHALL display notifications grouped by date (Today, Yesterday, Earlier) and support infinite scroll or "Load more" pagination beyond the current 20-item limit.
5. WHEN a user clicks a notification that has a `link` value, THE Notification_Center SHALL mark that notification as read and navigate to the linked page.
6. WHEN a user receives a new notification while the Notification_Center popover is closed, THE Notification_Center SHALL increment the unread badge count in real time via the existing Supabase Realtime subscription.
7. THE Notification_Center SHALL provide a "Mark all as read" action that sets `read_at` on all unread notifications for the current user in a single database call.
8. WHEN the unread notification count exceeds 9, THE Notification_Center SHALL display "9+" in the badge rather than the exact number.

---

### Requirement 4: Candidate Profile Upgrade

**User Story:** As a student, I want a richer profile with portfolio links, structured work experience, certifications, and skill proficiency levels, so that recruiters have a complete picture of my background and my profile ranks higher in search results.

#### Acceptance Criteria

1. THE Student_Profile SHALL allow the student to add up to 5 portfolio links, each with a URL (validated as a well-formed `https://` URL) and a display label (e.g., "GitHub", "Personal site", "Portfolio").
2. THE Student_Profile SHALL allow the student to add structured work experience entries, each containing: company name, job title, start month/year, end month/year or "Present", and a description (max 500 characters).
3. WHEN saving a work experience entry where the end date is not "Present", THE Student_Profile SHALL validate that the end date is greater than or equal to the start date before persisting, and SHALL display an inline validation error if not.
4. THE Student_Profile SHALL allow the student to add up to 20 skills, each with an associated Proficiency_Level (`beginner`, `intermediate`, `advanced`, `expert`), replacing the current flat skills array in the UI while maintaining backward compatibility with the `skills` text array used by the Match_Engine.
5. WHEN the student saves skills with proficiency levels, THE Student_Profile SHALL also write a flat `skills` array (skill names only, without proficiency) to `student_profiles.skills` so that the existing Match_Engine continues to function without changes.
6. THE Student_Profile SHALL allow the student to add up to 10 certification entries, each with: certification name, issuing organisation, issue month/year, expiry month/year (optional), and a credential URL (optional).
7. WHEN a student's profile page is viewed publicly at `/u/:userId`, THE Student_Profile SHALL render an HTML `<title>` tag containing the student's full name and headline, and a `<meta name="description">` tag summarising the student's skills and preferred roles, to improve search engine discoverability.
8. THE Profile_Completeness score SHALL include work experience (10 points), at least one portfolio link (5 points), and at least one certification (5 points) as additional fields in the completeness calculation, while preserving all existing fields and their weights.
9. WHEN the Profile_Completeness score is below 60%, THE Student_Profile SHALL display a checklist of incomplete fields with a progress bar and a call-to-action to complete each missing section.

---

### Requirement 5: Company Pages Upgrade

**User Story:** As a student, I want to follow companies I'm interested in and read verified reviews, so that I can make informed decisions about where to apply; and as a recruiter, I want my company page to display a verification badge and current job openings, so that we attract high-quality candidates.

#### Acceptance Criteria

1. WHEN a Company_Profile has `verified = true`, THE Company_Profile SHALL display a verification badge (a filled checkmark icon) adjacent to the company name on all pages where the company name appears, including job cards, the public company profile, and the applicant card.
2. WHEN a student clicks the Follow button on a company's public profile page, THE Company_Profile SHALL insert a row into `company_follows` and update the displayed follower count by one; clicking again SHALL delete that row and decrement the count.
3. THE Company_Profile SHALL display the total follower count computed as the number of distinct rows in `company_follows` where `company_id` equals the company's user ID.
4. WHEN a student submits a company review with a rating (1–5 integer) and optional title and body text, THE Company_Profile SHALL insert the review into the `reviews` table and update the displayed average rating.
5. THE Company_Profile SHALL compute and display the average rating as the arithmetic mean of all `reviews.rating` values for that company, rounded to one decimal place, alongside the total review count.
6. THE Company_Profile's public page at `/c/:userId` SHALL display a "Current openings" section listing all jobs for that company where `is_open = true`, ordered by `created_at` descending.
7. IF a student attempts to submit more than one review per company, THEN THE Company_Profile SHALL display an error message "You have already reviewed this company" and prevent the duplicate insert.

---

### Requirement 6: Recruiter Experience Upgrade

**User Story:** As a recruiter, I want bulk status actions, a kanban pipeline view, recruiter notes on candidates, and email templates for offers and rejections, so that I can manage large applicant pools efficiently.

#### Acceptance Criteria

1. WHEN a recruiter selects two or more applicants using the checkbox on each candidate card, THE Recruiter_Dashboard SHALL enable a "Bulk action" control that applies a chosen status (`shortlisted`, `interview`, `accepted`, `rejected`) to all selected applications in a single batch operation.
2. WHEN a bulk status action is applied, THE Recruiter_Dashboard SHALL insert a status-change notification into the `notifications` table for each affected applicant, identical to the per-applicant notification already sent on individual status changes.
3. THE Recruiter_Dashboard SHALL provide a Kanban_Pipeline view accessible at `/company/jobs/:id/pipeline` that renders one column per application status (`applied`, `shortlisted`, `interview`, `accepted`, `rejected`), each listing the applicant cards belonging to that status.
4. WHEN a recruiter drags an applicant card from one Kanban_Pipeline column to another, THE Recruiter_Dashboard SHALL update the application's `status` in the database and insert a row into `application_status_history` with the new status and the recruiter's user ID as `changed_by`.
5. THE Recruiter_Dashboard SHALL allow a recruiter to add, edit, and delete private text notes on any application via a `recruiter_notes` table. Notes SHALL be readable and writable only by users whose `user_id` matches the `company_id` of the job associated with the application.
6. THE Recruiter_Dashboard SHALL provide at least two email template types: "Interview invitation" and "Application rejection". Each template SHALL support variable placeholders `{{candidate_name}}`, `{{job_title}}`, `{{company_name}}`, and `{{interview_datetime}}` (interview invitation only).
7. WHEN a recruiter applies the "Interview invitation" template to an application, THE Recruiter_Dashboard SHALL pre-populate the template variables with data from the application record and allow the recruiter to edit the rendered text before sending.
8. THE Recruiter_Dashboard SHALL retain the existing interview scheduling dialog and integrate it with the kanban pipeline so that moving a card to the `interview` column optionally opens the scheduling dialog.

---

### Requirement 7: Application Tracking Upgrade

**User Story:** As a student, I want to see a full status timeline for each application, withdraw applications I no longer wish to pursue, and receive timely notifications on every status change, so that I have complete visibility over my job search.

#### Acceptance Criteria

1. WHEN a student views their application in the My Applications page, THE Application_Tracker SHALL display a vertical timeline showing every entry in `application_status_history` for that application, ordered by `created_at` ascending, with a human-readable timestamp and the status label at each step.
2. THE Application_Tracker SHALL display the current status as the final (active) node on the timeline with a distinct visual treatment (filled dot, bold label).
3. WHEN a student clicks "Withdraw application" on an application whose current status is `applied` or `shortlisted`, THE Application_Tracker SHALL update the application's `status` to `withdrawn`, insert a row into `application_status_history`, and remove the application from active pipeline views on the recruiter side.
4. IF a student attempts to withdraw an application whose status is `interview`, `accepted`, or `rejected`, THEN THE Application_Tracker SHALL display an error message explaining the withdrawal is not permitted at that stage.
5. WHEN an application's status changes (by any actor), THE Application_Tracker SHALL insert a notification into the `notifications` table for the affected student with the new status label and a link to `/applications`.
6. THE Application_Tracker SHALL add `withdrawn` as a valid value in the `application_status` database enum via a migration file, maintaining backward compatibility with all existing status checks.

---

### Requirement 8: UI/UX Modernisation

**User Story:** As any user, I want the platform to feel fast, polished, and accessible, with loading skeletons instead of spinners, helpful empty states, and full keyboard navigability, so that the experience matches professional recruitment platforms.

#### Acceptance Criteria

1. WHEN data is being fetched for any page that currently shows a full-page `Loader2` spinner, THE UI SHALL instead render a Skeleton component (using the existing `src/components/ui/skeleton.tsx`) that mirrors the layout of the loaded content.
2. WHEN a list page (jobs, applicants, applications, messages) has no data to display, THE UI SHALL render an illustrated empty state containing an SVG icon, a descriptive heading, and a contextually appropriate call-to-action button.
3. THE UI SHALL ensure all interactive elements (buttons, links, form controls, dropdowns, modals) are reachable and operable via keyboard navigation (Tab, Shift+Tab, Enter, Space, Escape) following WCAG 2.1 AA guidelines.
4. ALL images, icon buttons, and avatar elements in the application SHALL have meaningful `aria-label` or `alt` attributes; decorative images SHALL have `alt=""`.
5. THE UI SHALL apply CSS transition animations (duration 150–300 ms) to card hover states, dropdown opens, modal entrances, and status badge changes so that interactions feel responsive and smooth.
6. THE UI SHALL be fully usable on screens 375 px wide (iPhone SE) through 1440 px wide without horizontal scrolling or overlapping content, using the existing Tailwind responsive breakpoints.
7. WHEN the application is loading on page refresh or initial navigation, THE UI SHALL not show an infinite spinner; the existing 6-second auth timeout in `useAuth.tsx` SHALL be preserved, and skeleton screens SHALL be shown during that window.

---

### Requirement 9: Analytics Upgrade

**User Story:** As a student, I want to see how my applications are progressing through the funnel and how my match scores trend over time; as a recruiter, I want hire rate, funnel conversion, and source tracking metrics, so that both parties can make data-driven decisions.

#### Acceptance Criteria

1. THE Student_Analytics page SHALL display an application funnel chart showing counts at each stage: applied → shortlisted → interview → accepted, with the constraint that each stage count is ≤ the previous stage count.
2. THE Student_Analytics page SHALL display a line or bar chart showing the average match score of the student's applications over the last 12 months, grouped by month.
3. THE Company_Analytics page SHALL display the hire rate as `accepted_count / total_applications_count`, expressed as a percentage and clamped to [0, 100].
4. THE Company_Analytics page SHALL display a funnel conversion chart (applied → shortlisted → interview → accepted) showing both absolute counts and the percentage conversion between consecutive stages.
5. WHERE the company has posted more than one job, THE Company_Analytics page SHALL allow filtering all charts by individual job.
6. THE Company_Analytics page SHALL extend the existing `CompanyAnalytics` page component without replacing it, adding the new charts to the existing layout.

---

### Requirement 10: Security & Performance

**User Story:** As a platform administrator, I want all database access controlled by correct RLS policies, authentication protected by rate limits, heavy pages loaded lazily, and images served efficiently, so that the platform is secure and fast.

#### Acceptance Criteria

1. THE RLS_Auditor SHALL ensure that every table in the `public` schema has RLS enabled and at least one policy defined; tables without policies SHALL be flagged in a migration comment and access restricted to authenticated service-role only.
2. THE RLS_Auditor SHALL ensure that the `recruiter_notes` table is readable and writable only by the company user whose `company_id` matches the job's `company_id` on the associated application.
3. THE RLS_Auditor SHALL ensure that the `messages` table RLS policy allows SELECT, INSERT only to users for whom `is_application_participant(_application_id, auth.uid())` returns true (the existing DB function already defines this check).
4. WHEN a user submits more than 5 failed login attempts within a 15-minute window, THE Auth_System SHALL return a rate-limit error and prevent further login attempts for that account for 15 minutes. This SHALL be enforced via Supabase Auth configuration, not application code.
5. THE Frontend_Build SHALL implement React lazy-loading (`React.lazy` + `Suspense`) for the following routes: `AdminPanel`, `CompanyAnalytics`, `AllApplicantsPage`, `ApplicantsPage`, and `ChatPage`, so that these modules are not included in the initial bundle.
6. WHEN a user uploads a company logo or student avatar, THE Image_Service SHALL accept images up to 2 MB, store the original in Supabase Storage, and serve the public URL with an immutable cache-control header.
7. THE Frontend_Build SHALL not increase the initial JS bundle size by more than 50 KB (gzipped) compared to the pre-evolution baseline, measured by Vite's built-in bundle analyser output.

---

## Correctness Properties

The following property-based and invariant tests should be implemented in `src/test/` to verify the most critical behavioural contracts.

### P1: Message deduplication invariant

FOR ALL sequences of realtime INSERT payloads where some payloads repeat the same `message.id`, THE Messaging_System's local state SHALL contain exactly one message entry per unique `id`.

```
property: ∀ msgs where msgs contains duplicates by id
  deduplicate(msgs).length === unique ids count
  AND every id appears exactly once
```

### P2: Unread count invariant

AT ALL TIMES, the unread badge count displayed for a Conversation SHALL equal the number of messages in that Conversation where `read_at IS NULL AND sender_id != current_user_id`.

```
property: ∀ message lists M, ∀ current_user_id u
  unreadCount(M, u) === M.filter(m => !m.read_at && m.sender_id !== u).length
```

### P3: Conversation list ordering

FOR ALL states of the conversation list after any message insert or update, the Conversation with the most recently created message SHALL appear at position 0 of the sorted list.

```
property: ∀ conversation lists C after any mutation
  C[0].last_at >= C[i].last_at for all i > 0
```

### P4: Job filter subset invariant

FOR ALL combinations of filter predicates, the filtered job list SHALL be a subset of the unfiltered job list.

```
property: ∀ filter configs F, ∀ job lists J
  applyFilters(J, F) ⊆ J
```

### P5: Job filter idempotence

FOR ALL filter configurations F and job lists J, applying F twice SHALL produce the same result as applying it once.

```
property: ∀ F, J
  applyFilters(applyFilters(J, F), F) === applyFilters(J, F)
```

### P6: Match score range

FOR ALL valid StudentMatchInput and JobMatchInput pairs, `computeMatchScore` SHALL return an integer in [0, 100].

```
property: ∀ student s, job j
  0 <= computeMatchScore(s, j) <= 100
  AND Number.isInteger(computeMatchScore(s, j))
```

### P7: Profile completeness monotonicity

FOR ALL Student_Profile states A and B where B has at least one more field filled than A (and no field removed), `computeStudentCompleteness(B).percent >= computeStudentCompleteness(A).percent`.

```
property: ∀ profiles A, B where B ⊇ A (more fields filled)
  completeness(B) >= completeness(A)
```

### P8: Profile completeness range

FOR ALL Student_Profile states, `computeStudentCompleteness` SHALL return a `percent` value in [0, 100].

```
property: ∀ profile p
  0 <= computeStudentCompleteness(p).percent <= 100
```

### P9: Work experience date ordering invariant

FOR ALL work experience entries where `end_date` is not "Present", the entry's `end_date` SHALL be greater than or equal to its `start_date`.

```
property: ∀ entry e where !e.is_current
  e.end_date >= e.start_date
```

### P10: Company follower count invariant

AT ALL TIMES, the displayed follower count for a company SHALL equal the number of rows in `company_follows` where `company_id` equals that company's user ID.

```
property: follower_count_displayed === company_follows.filter(f => f.company_id === company_id).length
```

### P11: Follow/unfollow round-trip

FOR ALL (student, company) pairs, following then unfollowing SHALL leave the `company_follows` row count unchanged from its state before following.

```
property: ∀ student s, company c
  let count_before = followCount(c)
  follow(s, c); unfollow(s, c)
  followCount(c) === count_before
```

### P12: Application funnel monotonicity

FOR ALL students' application histories, the count at each funnel stage SHALL be less than or equal to the count at the preceding stage.

```
property: accepted <= interview <= shortlisted <= applied
```

### P13: Hire rate range

FOR ALL company analytics states, the computed hire rate SHALL be in [0, 1].

```
property: ∀ company c
  0 <= hireRate(c) <= 1
  where hireRate = acceptedCount / max(totalApplications, 1)
```

### P14: Bulk status action completeness

WHEN a recruiter applies a bulk status action to N selected applications, exactly N application rows SHALL have their `status` updated to the chosen value, and exactly N notifications SHALL be inserted.

```
property: ∀ selection S of size N, ∀ target status T
  after bulkUpdate(S, T):
    applications.filter(a => S.includes(a.id) && a.status === T).length === N
    new_notifications.length === N
```

### P15: Saved search round-trip

FOR ALL filter state objects F serialised to the `saved_searches` table and then deserialised back, the deserialised object SHALL be structurally equal to F.

```
property: ∀ filter F
  deserialise(serialise(F)) deep-equals F
```

---

### Requirement 11: Resume Upload Fix

**User Story:** As a student, I want to upload my resume in PDF or DOCX format with clear upload progress, a preview, and the ability to replace, delete, or download it, so that I can always keep my resume current and accessible.

#### Acceptance Criteria

1. WHEN a student selects a file for resume upload, THE Resume_Service SHALL accept files with MIME type `application/pdf` or `application/vnd.openxmlformats-officedocument.wordprocessingml.document` (DOCX) and reject all other types with an inline error message "Only PDF or DOCX files are accepted."
2. WHEN a student selects a file larger than 5 MB, THE Resume_Service SHALL reject the file before uploading and display an inline error "File size must not exceed 5 MB."
3. WHEN a resume upload is in progress, THE Resume_Service SHALL display a progress indicator (percentage or animated bar) that reflects the upload completion percentage, updating at least every 500 ms.
4. WHEN a resume has been successfully uploaded, THE Resume_Service SHALL display a preview link or embedded viewer so the student can verify the correct file was uploaded without leaving the profile page.
5. WHEN a student clicks "Replace resume", THE Resume_Service SHALL allow selection of a new PDF or DOCX file, upload it to the same storage path (overwriting the previous file), and update `student_profiles.resume_url` and `student_profiles.resume_text` accordingly.
6. WHEN a student clicks "Delete resume", THE Resume_Service SHALL delete the file from Supabase Storage, set `student_profiles.resume_url` to NULL and `student_profiles.resume_text` to NULL, and display a confirmation message.
7. WHEN a student clicks "Download resume", THE Resume_Service SHALL generate a signed URL valid for 60 seconds and open it in a new browser tab so the student can download their resume.
8. IF a resume upload fails due to a storage error, THEN THE Resume_Service SHALL display an inline error containing the failure reason and retain the previously uploaded resume (if any) unchanged.
9. WHEN a DOCX file is uploaded, THE Resume_Service SHALL extract its plain-text content for ATS scoring, applying the same scoring pipeline currently used for PDF files.

---

### Requirement 12: Complete Mobile Responsiveness

**User Story:** As any user on a mobile device, I want every page and interactive element to be fully usable on screens from 320 px to 1440 px wide, so that I can use SkillSync from my phone as effectively as from a desktop.

#### Acceptance Criteria

1. THE UI SHALL render every page — including Dashboard, Jobs Browse, Job Detail, My Applications, Student Profile, Company Dashboard, Manage Jobs, New Job, Applicants, Company Profile, Messages, Admin Panel, Auth, and Landing — without horizontal scrolling on viewport widths from 320 px to 1440 px.
2. THE UI SHALL ensure that no interactive element (button, input, link, dropdown, tab) is obscured or unreachable on a 320 px-wide viewport, including elements inside modals, sheets, and drawers.
3. THE AppShell sidebar SHALL collapse into a slide-in Sheet drawer (already implemented) on viewports narrower than the `lg` Tailwind breakpoint (1024 px), and the hamburger menu trigger SHALL be visible and tappable at all mobile breakpoints.
4. WHEN the Messages page is viewed on a mobile viewport (< 768 px), THE Messaging_System SHALL display either the conversation list or the active conversation at full width, toggling between them via a back-navigation control, so that both panels are usable without side-by-side layout.
5. THE UI SHALL ensure all touch targets (buttons, links, list items) have a minimum height and width of 44 × 44 CSS pixels on mobile viewports, following WCAG 2.5.5 Target Size guidelines.
6. WHEN a student fills in forms (profile edit, job application, auth) on a mobile device, THE UI SHALL prevent unintended viewport zoom by setting `font-size` on all `<input>` and `<textarea>` elements to at least 16 px on mobile breakpoints.
7. THE UI SHALL apply responsive typography so that heading sizes scale from desktop values down to at least one size smaller on viewports below 768 px, without overflowing their containers.

---

### Requirement 13: Landing Page Fixes

**User Story:** As a visitor to the SkillSync landing page, I want all buttons, links, and calls to action to navigate to real pages, so that I can explore the platform or sign up without hitting dead ends.

#### Acceptance Criteria

1. THE Landing_Page SHALL ensure that every `<Button>` and `<Link>` element on the page navigates to a defined route or a real external URL; no element SHALL have `href="#"` or `to="#"` in the final implementation.
2. THE Landing_Page SHALL replace the footer "Pricing" link (currently pointing to `/auth`) with either a dedicated `/pricing` route displaying SkillSync's pricing tiers or a clearly labelled anchor to a pricing section on the landing page itself.
3. THE Landing_Page SHALL replace the footer "About", "Blog", and "Careers" placeholder links with either real content pages or a clearly communicated "Coming soon" state that does not navigate to a dead `#` anchor.
4. THE Landing_Page SHALL replace the footer "Privacy Policy" and "Terms of Service" placeholder links with either real policy pages or modal overlays containing the policy text, accessible before sign-up.
5. THE Landing_Page SHALL replace the footer "Contact" placeholder link with a `mailto:` link pointing to a real support email address or a `/contact` form page.
6. THE Landing_Page SHALL replace the social media footer links (Twitter, LinkedIn, GitHub) with either real profile URLs for the SkillSync organisation or remove those links entirely; no social link SHALL point to `#`.
7. WHEN an authenticated user visits the Landing_Page, THE Landing_Page SHALL display the "Open dashboard" button in the header, and all hero-section CTAs ("I'm a student", "I'm hiring") SHALL redirect to the appropriate dashboard rather than the auth page.
8. THE Landing_Page SHALL be fully responsive at all breakpoints from 320 px to 1440 px, with no horizontal overflow or text truncation in the hero headline, feature cards, or footer columns.

---

### Requirement 14: Professional Recruitment Terminology

**User Story:** As any user, I want the platform to use standard recruitment terminology throughout — matching what LinkedIn, Naukri, and Glassdoor use — so that the product feels credible and professional.

#### Acceptance Criteria

1. THE UI SHALL use the term "Candidate" (not "Student") in all recruiter-facing views, including the Applicants page, Kanban pipeline, Admin Panel users tab, and all notification messages sent to company users.
2. THE UI SHALL use the term "Job Seeker" or "Candidate" (not "Student") in public-facing contexts such as the landing page, company-public profile, and any page accessible without authentication.
3. THE UI SHALL use the term "Job Opening" or "Position" (not just "Job") in job-posting forms and company-facing management pages (Manage Jobs, New Job, Company Dashboard job count).
4. THE UI SHALL use the term "Application Status" (not "Status") as the label for the status field in candidate cards, application timeline entries, and the My Applications page.
5. THE UI SHALL use the term "Shortlisted" (not "Shortlisted" already correct — verify consistent casing) consistently across all status badges, pipeline columns, email templates, and notification messages.
6. THE UI SHALL use the term "Offer Extended" or "Hired" in place of the raw database value "accepted" wherever application status is displayed to end users; the database enum value `accepted` SHALL remain unchanged.
7. THE UI SHALL use the term "Not Selected" in place of "rejected" wherever application status is displayed to candidates; the database enum value `rejected` SHALL remain unchanged.
8. THE UI SHALL use the term "Recruiter" (not "Company user") in all help text, labels, and messages visible to users with the `company` role.
9. WHEN terminology changes affect existing toast messages, empty-state text, or button labels, THE UI SHALL update those strings application-wide in a single pass, preserving all existing functionality.

---

### Requirement 15: Improved Login & Sign-up

**User Story:** As a user signing up or logging in, I want a show/hide password toggle, a password strength meter during sign-up, real-time inline validation, a "Forgot password" flow, a "Reset password" flow, and a "Remember me" option, so that account access is secure, intuitive, and recoverable.

#### Acceptance Criteria

1. THE Auth_Page SHALL render a show/hide toggle button (eye / eye-off icon) adjacent to every password input field on both the sign-up and sign-in forms, toggling the input's `type` between `password` and `text`.
2. WHEN a user is on the sign-up form and has typed at least one character in the password field, THE Auth_Page SHALL display a password strength meter with at least four levels (Weak, Fair, Strong, Very Strong) computed from password length, character variety (uppercase, lowercase, digit, symbol), and SHALL update in real time on each keystroke.
3. WHEN a user submits the sign-up form with a password rated "Weak", THE Auth_Page SHALL display an inline warning "Your password is weak. Consider using 8+ characters with mixed case, numbers, and symbols." and SHALL allow the user to proceed (not block submission).
4. WHEN a user types in the email field and moves focus away (blur), THE Auth_Page SHALL validate the email format in real time and display an inline error "Please enter a valid email address." if the format is invalid, without requiring form submission.
5. WHEN a user types in the name field (sign-up) and moves focus away, THE Auth_Page SHALL validate that the field is not blank and display an inline error "Name is required." if empty.
6. THE Auth_Page SHALL display a "Forgot password?" link below the password input on the sign-in form. WHEN clicked, THE Auth_Page SHALL navigate to or reveal a forgot-password form where the user can enter their email address.
7. WHEN a user submits the forgot-password form with a valid email, THE Auth_Page SHALL call `supabase.auth.resetPasswordForEmail` with the `redirectTo` URL set to `${window.location.origin}/auth?mode=reset-password`, display a confirmation message "Check your email for a reset link.", and disable the submit button to prevent duplicate sends.
8. WHEN a user visits `/auth?mode=reset-password` with a valid Supabase reset token in the URL hash, THE Auth_Page SHALL display a reset-password form with two fields: "New password" and "Confirm new password".
9. WHEN a user submits the reset-password form, THE Auth_Page SHALL validate that both password fields match and meet the minimum strength requirement (8+ characters), call `supabase.auth.updateUser`, and on success navigate to `/auth?mode=login` with a toast "Password updated. Please sign in."
10. IF the reset-password form is submitted with non-matching passwords, THEN THE Auth_Page SHALL display an inline error "Passwords do not match." without making a network call.
11. THE Auth_Page SHALL display a "Remember me" checkbox on the sign-in form. WHEN checked, THE Auth_Page SHALL persist the Supabase session using `localStorage` (the default Supabase behaviour); WHEN unchecked, THE Auth_Page SHALL configure the session to use `sessionStorage` so the session is cleared on tab close.

---

### Requirement 16: Admin Dashboard

**User Story:** As a platform administrator, I want a comprehensive admin dashboard to approve or reject recruiter accounts, suspend users, manage candidates, delete fake or spam content, broadcast platform announcements, and moderate messages, so that the platform remains trustworthy and free of abuse.

#### Acceptance Criteria

1. THE Admin_Dashboard SHALL display a "Recruiters" tab listing all users with the `company` role, showing each recruiter's company name, email, registration date, and current `recruiter_status` (`pending`, `approved`, or `suspended`).
2. WHEN an admin clicks "Approve" on a recruiter with `recruiter_status = 'pending'`, THE Admin_Dashboard SHALL update `company_profiles.recruiter_status` to `'approved'` and send a notification to that recruiter with title "Your recruiter account has been approved."
3. WHEN an admin clicks "Reject" on a recruiter with `recruiter_status = 'pending'`, THE Admin_Dashboard SHALL update `company_profiles.recruiter_status` to `'rejected'` and send a notification to that recruiter with title "Your recruiter account was not approved."
4. WHEN an admin clicks "Suspend" on an approved recruiter, THE Admin_Dashboard SHALL update `company_profiles.recruiter_status` to `'suspended'`, which SHALL prevent that recruiter from posting new jobs or accessing applicant data (enforced by RLS policies checking `recruiter_status`).
5. WHEN an admin clicks "Reinstate" on a suspended recruiter, THE Admin_Dashboard SHALL update `company_profiles.recruiter_status` back to `'approved'`.
6. THE Admin_Dashboard SHALL display a "Candidates" tab listing all users with the `student` role, showing full name, email, and registration date, with a "Delete account" action that hard-deletes the user from `auth.users` (cascading to all related rows).
7. WHEN an admin confirms a delete action via the existing confirmation dialog, THE Admin_Dashboard SHALL call the Supabase Admin API (via an Edge Function) to delete the user, and SHALL refresh the list on success.
8. THE Admin_Dashboard SHALL display a "Content" tab where the admin can search for and delete any job posting or review flagged as fake, spam, or inappropriate, using the existing job-delete and a new review-delete action.
9. THE Admin_Dashboard SHALL provide a "Broadcast announcement" form on a dedicated "Announcements" tab, allowing the admin to enter a title (max 100 characters) and body (max 500 characters), and on submission SHALL insert a notification row with `type = 'announcement'` for every user in the `profiles` table via a single Edge Function call.
10. THE Admin_Dashboard SHALL display a "Messages" tab that allows the admin to search conversations by application ID or participant email, view message content, and delete individual messages that violate platform policies.
11. WHEN the admin deletes a message, THE Admin_Dashboard SHALL remove the row from the `messages` table and display a success toast "Message deleted." without requiring a page reload.
12. THE Admin_Dashboard SHALL display aggregate statistics at the top of the page: total registered users (split by role), total active job postings, total applications submitted, and total pending recruiter approvals.

---

### Requirement 17: Company Verification Workflow

**User Story:** As a recruiter, I want to request verification for my company so that a verified badge is displayed, increasing candidate trust; and as an admin, I want to review, approve, or reject verification requests with an audit trail, so that only legitimate companies receive the badge.

#### Acceptance Criteria

1. THE Company_Profile edit page SHALL display a "Request Verification" button for companies whose `verified = false` and who have not already submitted a pending Verification_Request.
2. WHEN a recruiter clicks "Request Verification", THE Company_Profile SHALL insert a row into the `company_verification_requests` table with `company_id = auth.uid()`, `status = 'pending'`, and `requested_at = now()`, and SHALL display a status indicator "Verification pending — under review."
3. WHEN a recruiter already has a Verification_Request with `status = 'pending'`, THE Company_Profile edit page SHALL display "Verification pending — under review." instead of the request button, so that duplicate requests are prevented.
4. THE Admin_Dashboard SHALL display a "Verification Requests" tab listing all rows in `company_verification_requests` where `status = 'pending'`, showing company name, industry, website, and requested date.
5. WHEN an admin clicks "Approve" on a verification request, THE Admin_Dashboard SHALL update `company_verification_requests.status` to `'approved'`, set `company_verification_requests.approved_at` to `now()`, set `company_profiles.verified` to `true`, and send a notification to the recruiter with title "Your company has been verified ✓".
6. WHEN an admin clicks "Reject" on a verification request, THE Admin_Dashboard SHALL update `company_verification_requests.status` to `'rejected'`, leave `company_profiles.verified` unchanged, and send a notification to the recruiter with title "Verification request was not approved."
7. WHEN a Company_Profile has `verified = true`, THE Company_Profile SHALL display the verification badge alongside the `approved_at` date formatted as "Verified since [Month YYYY]" on both the public company page and the company's own profile edit page.
8. IF a verified company's `verified` flag is manually set to `false` by an admin (via the existing verify/unverify toggle), THEN THE Company_Profile SHALL no longer display the verification badge or the verified-since date.
9. THE `company_verification_requests` table SHALL have RLS policies such that: companies can INSERT their own requests and SELECT their own requests; admins can SELECT, UPDATE all requests; no other roles have access.

### P16: Resume upload file-type invariant

FOR ALL file inputs submitted to the Resume_Service, only files with MIME type `application/pdf` or `application/vnd.openxmlformats-officedocument.wordprocessingml.document` SHALL be accepted; all other MIME types SHALL be rejected before any network call is made.

```
property: ∀ file f
  isAccepted(f) <==> (f.type === 'application/pdf' || f.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  AND isRejected(f) ==> no upload network request is made
```

### P17: Resume size boundary invariant

FOR ALL file inputs submitted to the Resume_Service, the upload SHALL be rejected without a network call if and only if `file.size > 5 * 1024 * 1024` bytes.

```
property: ∀ file f
  f.size > 5_242_880 ==> upload is blocked and error is shown
  f.size <= 5_242_880 AND f.type in accepted_types ==> upload proceeds
```

### P18: Resume delete state consistency

AFTER a student deletes their resume, `student_profiles.resume_url` AND `student_profiles.resume_text` SHALL both be NULL, and the UI SHALL not display a download or preview link.

```
property: after deleteResume(userId):
  student_profiles[userId].resume_url === null
  AND student_profiles[userId].resume_text === null
  AND resumePreviewVisible === false
```

### P19: Password strength meter completeness

FOR ALL password strings of length 0 to 128, the password strength meter SHALL assign exactly one of {Weak, Fair, Strong, Very Strong} and SHALL never leave the strength unclassified.

```
property: ∀ password p where 0 <= len(p) <= 128
  strengthLevel(p) ∈ { 'Weak', 'Fair', 'Strong', 'Very Strong' }
  AND strengthLevel is defined for every p (no null/undefined)
```

### P20: Forgot-password idempotence

FOR ALL valid email addresses, calling the forgot-password flow twice with the same email within 60 seconds SHALL result in the same user-visible confirmation message and SHALL not throw an unhandled error, regardless of whether the email exists in the system.

```
property: ∀ email e (valid format)
  submitForgotPassword(e) ==> confirmation message shown, no crash
  submitForgotPassword(e) again ==> same confirmation message shown, no crash
  (Supabase intentionally does not reveal whether email exists)
```

### P21: Admin broadcast completeness

WHEN an admin submits a broadcast announcement with title T and body B, exactly one notification row with `type = 'announcement'`, `title = T`, and `body = B` SHALL be inserted for every distinct user ID in the `profiles` table at the time of submission.

```
property: let users = SELECT id FROM profiles at time of broadcast
  after broadcastAnnouncement(T, B):
    ∀ u ∈ users: notifications.count(user_id=u, type='announcement', title=T) === 1
```

### P22: Verification request uniqueness invariant

AT ALL TIMES, for any given `company_id`, there SHALL be at most one row in `company_verification_requests` with `status = 'pending'`. Submitting a new request while one is already pending SHALL be rejected by the application before any INSERT is attempted.

```
property: ∀ company_id c
  company_verification_requests.filter(r => r.company_id === c && r.status === 'pending').length <= 1
  AND attempting a second pending insert while one exists => blocked, no DB call made
```

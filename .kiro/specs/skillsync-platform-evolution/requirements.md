# Requirements Document

## Introduction

SkillSync is a React 18 + Supabase SPA that connects students/job-seekers with companies via skill-based match scoring, ATS resume analysis, and application tracking. This document specifies the requirements for evolving SkillSync from its current state into a production-grade recruitment platform comparable to LinkedIn, Naukri, Indeed, and Glassdoor.

The evolution is **additive and non-breaking**: existing routing, authentication, database tables, and features must remain fully functional throughout. Every new capability is an extension of what already exists. Schema changes require migration files. Modules are implemented one at a time with a passing build as the gate between modules.

Priority order for implementation: (1) Messaging fix, (2) Advanced job search, (3) Candidate profile upgrades, (4) Company pages upgrade, (5) Recruiter experience, (6) Application tracking, (7) Notifications & alerts, (8) UI/UX modernisation, (9) Analytics upgrade, (10) Security & performance.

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

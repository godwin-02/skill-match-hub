import {
  Briefcase, MessageSquare, Calendar, CheckCircle2, XCircle,
  Bell, Star, FileText, Building2, User, AlertCircle, Mail,
  BadgeCheck, Sparkles, Clock, Gift, Eye,
} from "lucide-react";

/** Maps notification `type` strings to a Lucide icon component. */
export function getNotificationIcon(type: string) {
  switch (type) {
    // Application lifecycle
    case "application_status":
    case "application_submitted":   return FileText;
    case "application_shortlisted": return Star;
    case "application_viewed":      return Eye;
    case "application_rejected":    return XCircle;
    case "offer_letter":
    case "offer_sent":              return Gift;

    // Interviews
    case "interview_scheduled":     return Calendar;
    case "interview_rescheduled":   return Clock;
    case "interview_cancelled":     return XCircle;
    case "interview_accepted":      return CheckCircle2;
    case "interview_declined":      return XCircle;

    // Messages
    case "new_message":
    case "recruiter_message":
    case "candidate_message":       return MessageSquare;

    // Jobs
    case "new_application":         return Briefcase;
    case "job_alert":               return Sparkles;
    case "job_expiring":            return Clock;
    case "saved_job_update":        return Briefcase;

    // Company / Verification
    case "verification_approved":
    case "company_approved":
    case "company_verified":        return BadgeCheck;
    case "verification_rejected":   return XCircle;
    case "new_company":             return Building2;
    case "company_followed":        return Building2;

    // Profile / Admin
    case "profile_viewed":
    case "resume_viewed":           return Eye;
    case "announcement":            return Bell;
    case "admin_alert":
    case "flagged_content":         return AlertCircle;
    case "user_report":             return AlertCircle;

    // Candidates / Recruiters
    case "candidate_profile_updated": return User;
    case "company_registration":    return Building2;

    default:                        return Bell;
  }
}

/** Returns a colour class for the notification icon background. */
export function getNotificationColor(type: string): string {
  if (["application_shortlisted", "offer_letter", "offer_sent", "interview_accepted", "company_approved", "verification_approved", "company_verified"].includes(type))
    return "bg-green-50 text-green-600 dark:bg-green-950 dark:text-green-400";

  if (["application_rejected", "interview_cancelled", "interview_declined", "verification_rejected", "flagged_content"].includes(type))
    return "bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400";

  if (["interview_scheduled", "interview_rescheduled", "job_expiring"].includes(type))
    return "bg-amber-50 text-amber-600 dark:bg-amber-950 dark:text-amber-400";

  if (["new_message", "recruiter_message", "candidate_message"].includes(type))
    return "bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-400";

  if (["job_alert", "new_application", "application_submitted"].includes(type))
    return "bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-400";

  return "bg-muted text-muted-foreground";
}

/** Groups a list of notifications by date label. */
export function groupByDate(items: { created_at: string }[]): { label: string; items: typeof items }[] {
  const now = new Date();
  const todayStr = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const yesterdayStr = yesterday.toDateString();
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);

  const groups: Record<string, typeof items> = {};
  for (const item of items) {
    const d = new Date(item.created_at);
    let label: string;
    if (d.toDateString() === todayStr) label = "Today";
    else if (d.toDateString() === yesterdayStr) label = "Yesterday";
    else if (d >= weekAgo) label = "This week";
    else label = "Earlier";

    if (!groups[label]) groups[label] = [];
    groups[label].push(item);
  }

  const order = ["Today", "Yesterday", "This week", "Earlier"];
  return order
    .filter((l) => groups[l])
    .map((label) => ({ label, items: groups[label] }));
}

/** Human-friendly label for a notification type. */
export function getTypeLabel(type: string): string {
  const map: Record<string, string> = {
    application_status: "Application",
    application_submitted: "Application",
    application_shortlisted: "Application",
    application_viewed: "Application",
    application_rejected: "Application",
    offer_letter: "Offer",
    offer_sent: "Offer",
    interview_scheduled: "Interview",
    interview_rescheduled: "Interview",
    interview_cancelled: "Interview",
    interview_accepted: "Interview",
    interview_declined: "Interview",
    new_message: "Message",
    recruiter_message: "Message",
    candidate_message: "Message",
    new_application: "Application",
    job_alert: "Job Alert",
    job_expiring: "Job",
    saved_job_update: "Job",
    verification_approved: "Verification",
    verification_rejected: "Verification",
    company_approved: "Company",
    company_verified: "Company",
    company_followed: "Company",
    new_company: "Company",
    profile_viewed: "Profile",
    resume_viewed: "Profile",
    announcement: "Announcement",
    admin_alert: "System",
    flagged_content: "System",
    user_report: "Report",
    candidate_profile_updated: "Profile",
    company_registration: "Company",
  };
  return map[type] ?? "Notification";
}

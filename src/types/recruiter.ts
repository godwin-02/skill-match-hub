// src/types/recruiter.ts
// Recruiter-facing types and email templates (Task 1.4)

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

/** Substitutes template placeholders with actual values */
export function renderEmailTemplate(
  template: EmailTemplate,
  vars: {
    candidate_name?: string;
    job_title?: string;
    company_name?: string;
    interview_datetime?: string;
  }
): { subject: string; body: string } {
  const replace = (str: string) =>
    str
      .replace(/\{\{candidate_name\}\}/g, vars.candidate_name ?? '')
      .replace(/\{\{job_title\}\}/g, vars.job_title ?? '')
      .replace(/\{\{company_name\}\}/g, vars.company_name ?? '')
      .replace(/\{\{interview_datetime\}\}/g, vars.interview_datetime ?? '');

  return {
    subject: replace(template.subject),
    body: replace(template.body),
  };
}

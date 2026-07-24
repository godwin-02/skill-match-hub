import { cn } from "@/lib/utils";
import { getJobStatus, JOB_STATUS_CONFIG, type JobStatus } from "@/lib/jobUtils";

interface Props {
  job: { is_open: boolean; expires_at?: string | null };
  className?: string;
  /** If provided, overrides the computed status */
  status?: JobStatus;
}

export const JobStatusBadge = ({ job, className, status }: Props) => {
  const s = status ?? getJobStatus(job);
  const config = JOB_STATUS_CONFIG[s];
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border",
        config.cls,
        className,
      )}
    >
      {config.label}
    </span>
  );
};

import type { VendorStatus } from "@/features/vendors/status";

const COPY: Record<VendorStatus, { title: string; body: string }> = {
  draft: {
    title: "Draft",
    body: "Finish your profile, then submit it for review.",
  },
  pending_review: {
    title: "Pending review",
    body: "Your application is with our team. You can keep editing meanwhile.",
  },
  approved: {
    title: "Approved",
    body: "Your vendor account is approved.",
  },
  rejected: {
    title: "Changes requested",
    body: "Your application was not approved. Update your profile and submit it again.",
  },
  suspended: {
    title: "Suspended",
    body: "Your vendor account is suspended. Contact support for details.",
  },
};

export function StatusBanner({
  status,
  reviewNote,
}: {
  status: VendorStatus;
  reviewNote?: string | null;
}) {
  const { title, body } = COPY[status];
  return (
    <div role="status" className="rounded-lg border bg-muted/40 p-4">
      <p className="font-medium">{title}</p>
      <p className="text-sm text-muted-foreground">{body}</p>
      {status === "rejected" && reviewNote ? (
        <p className="mt-2 text-sm">
          <span className="font-medium">Reviewer note: </span>
          {reviewNote}
        </p>
      ) : null}
    </div>
  );
}

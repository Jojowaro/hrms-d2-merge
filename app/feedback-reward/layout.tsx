import HrmsShell from "@/components/hrms/HrmsShell";
import { shellContentClass } from "@/components/ui/styles";

// BUG-D3-030: the layout does not wait for the account lookup. HrmsShell does
// not use the email or role, and every Feedback & Reward page calls
// getFeedbackContext() itself (that is where the login check and the role check
// run), so waiting here only kept the screen blank until the lookup finished,
// before loading.tsx could show the top bar and content skeleton.
export default function FeedbackRewardLayout({ children }: { children: React.ReactNode }) {
  return (
    <HrmsShell
      pageTitle="Feedback & Reward"
      feedbackLoading
      contentClassName="bg-white px-4 py-6 sm:px-6 lg:px-8 lg:py-8"
    >
      <div className={shellContentClass}>{children}</div>
    </HrmsShell>
  );
}

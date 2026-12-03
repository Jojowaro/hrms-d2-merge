import { PageSkeleton, SkeletonTopBar } from "@/components/hrms/Skeleton";

export default function FeedbackRewardLoadingSkeleton({ stats }: { stats?: number }) {
  return (
    <div data-feedback-loading>
      <div className="absolute inset-x-0 top-0 z-30"><SkeletonTopBar /></div>
      <PageSkeleton contained={false} stats={stats} />
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Gift, History, MessageSquarePlus } from "lucide-react";
import { FeedbackMetric, FeedbackPagination, FeedbackRewardHeader, FeedbackRewardTabs } from "@/components/feedback-reward/FeedbackRewardChrome";
import { FeedbackTimeline, NotificationPanel, RewardCards } from "@/components/feedback-reward/FeedbackRewardUI";
import FollowUpPanel from "@/components/feedback-reward/FollowUpPanel";
import { getFeedbackContext, getNotifications, getUnreadNotificationCount, getOverview, getRecords, param, type SearchParams } from "@/utils/feedback-reward";
import { pageMetadata } from "@/lib/page-metadata";
import { LocalizedText } from "@/components/i18n/LocalizedText";
import { localizedCopy } from "@/lib/i18n-copy";
import { buttonClass, cardClass, pageTitleClass } from "@/components/ui/styles";

export const generateMetadata = () => pageMetadata("feedbackReward");

function getDashboardCopy() {
  const copyText = { id: { eyebrow: "HRMS · Umpan balik & apresiasi", employeeTitle: "Perkembangan saya", employeeDesc: "Pantau umpan balik, tindak lanjut, dan apresiasi yang terkait dengan perkembangan Anda.", title: "Feedback & Reward", desc: "Ruang kerja terpusat untuk mencatat perkembangan, memberikan apresiasi, dan menjaga proses tetap terdokumentasi.", audit: "Riwayat audit", open: "Tindak lanjut terbuka", submitted: "Apresiasi diajukan", new: "Notifikasi baru", feedback: "Beri umpan balik", feedbackDesc: "Catat apresiasi, coaching, atau catatan kinerja pegawai secara terstruktur.", reward: "Ajukan apresiasi", rewardDesc: "Usulkan penghargaan atas kontribusi dan pencapaian pegawai.", latestFeedback: "Umpan balik terbaru", feedbackHint: "Aktivitas perkembangan tim yang paling baru", latestReward: "Apresiasi terbaru", viewAll: "Lihat semua", previous: "Sebelumnya", next: "Berikutnya" }, en: { eyebrow: "HRMS · Feedback & recognition", employeeTitle: "My growth", employeeDesc: "Track feedback, follow-ups, and recognition connected to your development.", title: "Feedback & Reward", desc: "A centralized workspace to document development, recognize contribution, and keep every process clear.", audit: "Audit trail", open: "Open follow-ups", submitted: "Submitted rewards", new: "New notifications", feedback: "Give feedback", feedbackDesc: "Document recognition, coaching, or performance notes in a structured flow.", reward: "Submit recognition", rewardDesc: "Propose a reward for an employee contribution or achievement.", latestFeedback: "Latest feedback", feedbackHint: "The newest team-development activity", latestReward: "Latest recognition", viewAll: "View all", previous: "Previous", next: "Next" } };
  return localizedCopy(copyText);
}

async function DashboardContent({ canCreate, params, copy }: { canCreate: boolean; params: SearchParams; copy: ReturnType<typeof getDashboardCopy> }) {
  if (!canCreate) {
    const [feedback, rewards, notifications] = await Promise.all([
      getRecords("feedback", {}), getRecords("reward", {}), getNotifications(),
    ]);
    return (
      <section className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <FeedbackMetric label={<LocalizedText id="Umpan balik" en="Feedback" />} value={feedback.count} icon="feedback" />
          <FeedbackMetric label={<LocalizedText id="Apresiasi saya" en="My rewards" />} value={rewards.count} icon="reward" tone="green" />
          <FeedbackMetric label={copy.new} value={notifications.unreadCount} icon="notification" tone="navy" />
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <section className={`min-w-0 ${cardClass} p-5`}>
            <div className="mb-4 flex items-end justify-between gap-3"><div><p className={pageTitleClass.eyebrow}>Feedback</p><h2 className="mt-1 font-[family-name:var(--font-poppins)] text-base font-bold text-slate-900">{copy.latestFeedback}</h2></div><Link className="shrink-0 text-xs font-semibold text-blue-700 hover:underline" href="/feedback-reward/feedback">{copy.viewAll} →</Link></div>
            <FeedbackTimeline records={feedback.records as never[]} />
          </section>
          <section className={`min-w-0 ${cardClass} p-5`}>
            <div className="mb-4 flex items-end justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[0.08em] text-emerald-600">Reward</p><h2 className="mt-1 font-[family-name:var(--font-poppins)] text-base font-bold text-slate-900">{copy.latestReward}</h2></div><Link className="shrink-0 text-xs font-semibold text-blue-700 hover:underline" href="/feedback-reward/reward">{copy.viewAll} →</Link></div>
            <RewardCards records={rewards.records as never[]} />
          </section>
        </div>
        <NotificationPanel notifications={notifications.items} unreadCount={notifications.unreadCount} />
      </section>
    );
  }
  const [overview, unreadCount] = await Promise.all([getOverview(params), getUnreadNotificationCount()]);
  const followUps = overview.followUps.NEW + overview.followUps.READ + overview.followUps.IN_PROGRESS;
  const submittedRewards = overview.followUps.SUBMITTED;
  const feedbackPages = Math.max(1, Math.ceil(overview.feedbackCount / overview.feedbackPageSize)); const rewardPages = Math.max(1, Math.ceil(overview.rewardCount / overview.rewardPageSize));
  return <section className="space-y-5"><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><FeedbackMetric label={<LocalizedText id="Total feedback" en="Total feedback" />} value={overview.feedbackCount} icon="feedback" /><FeedbackMetric label={copy.open} value={followUps} icon="followup" tone="amber" /><FeedbackMetric label={copy.submitted} value={submittedRewards} icon="reward" tone="green" /><FeedbackMetric label={copy.new} value={unreadCount} icon="notification" tone="navy" /></div><div className="grid gap-4 lg:grid-cols-2"><section className={`flex min-h-36 flex-col ${cardClass} p-5`}><div className="flex min-w-0 items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-blue-50 text-blue-600"><MessageSquarePlus size={17} /></span><div className="min-w-0"><h2 className="font-[family-name:var(--font-poppins)] text-base font-bold text-slate-900">{copy.feedback}</h2><p className="mt-1 text-sm leading-5 text-slate-500">{copy.feedbackDesc}</p></div></div><Link href="/feedback-reward/feedback/new" className="mt-auto inline-flex w-fit items-center gap-1.5 pt-3 text-sm font-semibold text-blue-700 hover:underline"><LocalizedText id="Buat feedback" en="Create feedback" /><ArrowRight size={15} /></Link></section><section className={`flex min-h-36 flex-col ${cardClass} p-5`}><div className="flex min-w-0 items-start gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600"><Gift size={17} /></span><div className="min-w-0"><h2 className="font-[family-name:var(--font-poppins)] text-base font-bold text-slate-900">{copy.reward}</h2><p className="mt-1 text-sm leading-5 text-slate-500">{copy.rewardDesc}</p></div></div><Link href="/feedback-reward/reward/new" className="mt-auto inline-flex w-fit items-center gap-1.5 pt-3 text-sm font-semibold text-blue-700 hover:underline"><LocalizedText id="Buat apresiasi" en="Create recognition" /><ArrowRight size={15} /></Link></section></div><div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(300px,0.75fr)]"><section className={`${cardClass} space-y-4 p-5`}><div className="flex flex-wrap items-end justify-between gap-3"><div><p className={pageTitleClass.eyebrow}>Feedback</p><h2 className="mt-1 font-[family-name:var(--font-poppins)] text-base font-bold text-slate-900">{copy.latestFeedback}</h2><p className="mt-1 text-sm text-slate-500">{copy.feedbackHint}</p></div><Link href="/feedback-reward/feedback" className="text-xs font-semibold text-blue-700 hover:underline">{copy.viewAll} →</Link></div><FeedbackTimeline records={overview.feedback} /><FeedbackPagination page={overview.feedbackPage} totalPages={feedbackPages} pageParam="feedback_page" /></section><div className="space-y-5"><section className={`${cardClass} space-y-4 p-5`}><div className="flex items-center justify-between gap-3"><div><p className="text-[11px] font-bold uppercase tracking-[0.08em] text-emerald-600">Reward</p><h2 className="mt-1 font-[family-name:var(--font-poppins)] text-base font-bold text-slate-900">{copy.latestReward}</h2></div><Link href="/feedback-reward/reward" className="text-xs font-semibold text-blue-700 hover:underline">{copy.viewAll}</Link></div><RewardCards records={overview.rewards} /><FeedbackPagination page={overview.rewardPage} totalPages={rewardPages} pageParam="reward_page" /></section><FollowUpPanel counts={overview.followUps} /></div></div></section>;
}

export default async function FeedbackRewardPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const copy = getDashboardCopy();
  const { canCreate } = await getFeedbackContext();
  const params = await searchParams;
  const legacyTab = param(params, "tab");
  if (!canCreate && (legacyTab === "feedback" || legacyTab === "reward")) redirect(`/feedback-reward/${legacyTab}`);

  return (
    <section className="space-y-5">
      <FeedbackRewardHeader

        title={canCreate ? copy.title : copy.employeeTitle}
        description={canCreate ? copy.desc : copy.employeeDesc}
        action={canCreate ? <Link href="/feedback-reward/audit" className={buttonClass("secondary")}><History size={16} />{copy.audit}</Link> : undefined}
      />
      <FeedbackRewardTabs active="overview" />
      {/* BUG-D3-030: no separate Suspense here. The route's loading.tsx shows the
          top bar and content skeleton together, and both are replaced in one
          step when the dashboard data is ready, instead of the top bar and
          title finishing first while the data still showed its own skeleton. */}
      <DashboardContent canCreate={canCreate} params={params} copy={copy} />
    </section>
  );
}

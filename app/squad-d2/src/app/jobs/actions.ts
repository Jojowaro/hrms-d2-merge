'use server';

import { JobItem } from '../../types/job';
import { getActiveJobPosts } from '../../lib/supabaseServer';

/**
 * Server Action to fetch open job positions from Neon (d1_job_positions + d2_job_openings).
 */
export async function getJobsAction(): Promise<JobItem[]> {
  try {
    const jobs = await getActiveJobPosts();
    return (jobs || []) as JobItem[];
  } catch (error) {
    console.error('[Squad D2 Action] Error fetching open jobs:', error);
    return [];
  }
}


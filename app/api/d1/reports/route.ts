import { NextResponse } from 'next/server';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { friendlyErrorMessage } from '@/utils/d1ApiError';

export async function GET() {
  try {
    const supabase = getSupabaseApiClient();

    const [posRes, kpiRes] = await Promise.all([
      supabase.from('d1_job_positions').select('id, status_posisi, id_departments'),
      supabase.from('d1_kpi_definitions').select('id, position_id, kpi_weight').or('is_active.is.null,is_active.eq.true'),
    ]);
    if (posRes.error) throw posRes.error;
    if (kpiRes.error) throw kpiRes.error;

    const positions = posRes.data || [];
    const kpis = kpiRes.data || [];

    const activePositions = positions.filter(p => p.status_posisi === 'Active' || (p as any).status === 'Active');
    const inactivePositions = positions.length - activePositions.length;

    const positionKpiWeights: Record<string, number> = {};
    kpis.forEach(k => {
      if (k.position_id) {
        positionKpiWeights[k.position_id] = (positionKpiWeights[k.position_id] || 0) + Number(k.kpi_weight || 0);
      }
    });

    const compliantPositions = Object.values(positionKpiWeights).filter(weight => weight === 100).length;

    return NextResponse.json({
      success: true,
      data: {
        summary: {
          total_positions: positions.length,
          active_positions: activePositions.length,
          inactive_positions: inactivePositions,
          total_kpi_definitions: kpis.length,
          kpi_100pct_compliant_positions: compliantPositions
        },
        departments_count: new Set(positions.map(p => p.id_departments).filter(Boolean)).size
      }
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: { code: 'INTERNAL_SERVER_ERROR', message: friendlyErrorMessage(err) } },
      { status: 500 }
    );
  }
}

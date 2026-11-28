import { NextResponse } from 'next/server';
import { getSupabaseApiClient } from '@/utils/supabase/api';
import { withActorNames } from '@/utils/d1ActorNames';
import { friendlyErrorMessage } from '@/utils/d1ApiError';
import { requireD1Access } from '@/utils/d1Access';

const ENTITY_TYPES = ['kpi', 'position', 'department', 'certification', 'competency', 'requirement', 'report'];
const ACTIONS = ['create', 'update', 'delete', 'restore'];

// Log aktivitas D1, terbaru di atas. Filter: entity_type, action, position_id, limit (maks 500).
export async function GET(request: Request) {
  try {
    // Log berisi email pengubah dan nilai lama/baru: hanya untuk HR/Manager yang login.
    const denied = await requireD1Access('view_logs');
    if (denied) return denied;
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get('entity_type');
    const action = searchParams.get('action');
    const positionId = searchParams.get('position_id');
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '200', 10) || 200, 1), 500);

    const supabase = getSupabaseApiClient();
    let query = supabase
      .from('d1_activity_logs')
      .select('id, entity_type, entity_id, position_id, action, summary, old_value, new_value, changed_by, changed_at')
      .order('changed_at', { ascending: false })
      .limit(limit);
    if (entityType && ENTITY_TYPES.includes(entityType)) query = query.eq('entity_type', entityType);
    if (action && ACTIONS.includes(action)) query = query.eq('action', action);
    if (positionId) query = query.eq('position_id', positionId);

    const { data, error } = await query;
    if (error) {
      if (error.code === 'PGRST205' || error.code === '42P01') {
        return NextResponse.json(
          {
            success: false,
            error: {
              code: 'LOG_TABLE_MISSING',
              message: 'Tabel log aktivitas belum ada. Jalankan migrasi 20261108_d1_activity_logs.sql di Supabase.',
            },
          },
          { status: 503 }
        );
      }
      throw error;
    }

    return NextResponse.json({ success: true, data: await withActorNames(supabase, data || []) });
  } catch (err: unknown) {
    const message = friendlyErrorMessage(err);
    return NextResponse.json({ success: false, error: { code: 'INTERNAL_SERVER_ERROR', message } }, { status: 500 });
  }
}

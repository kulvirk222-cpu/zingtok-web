import { getSupabase } from '../supabaseClient.js';

// Added to the Supabase provider. RLS requires the signed-in user to be the reporter or blocker.
const DUPLICATE = '23505';

export const supabaseModeration = {
  async reportContent(r) {
    const sb = await getSupabase();
    const { error } = await sb.from('reports').insert({
      id: r.id,
      kind: r.kind,
      target_id: r.targetId,
      target_owner_id: r.targetOwnerId,
      reporter_id: r.reporterId,
      reason: r.reason,
      created_at: r.createdAt,
    });
    if (error && error.code !== DUPLICATE) throw error;
    return { ok: true };
  },

  async setBlock({ blockerId, blockedId, active }) {
    const sb = await getSupabase();
    const id = `${blockerId}|${blockedId}`;
    if (active) {
      const { error } = await sb.from('blocks').insert({
        id,
        blocker_id: blockerId,
        blocked_id: blockedId,
        created_at: Date.now(),
      });
      if (error && error.code !== DUPLICATE) throw error;
    } else {
      const { error } = await sb.from('blocks').delete().eq('id', id);
      if (error) throw error;
    }
    return { ok: true };
  },
};

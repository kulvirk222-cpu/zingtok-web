import { getSupabase, isSupabaseConfigured } from '../supabaseClient.js';
import { currentUserId } from '../auth.js';

// Files go to videos/<userId>/<uuid>-<name>. Storage policies (schema.sql) enforce that folder.
export const supabaseStorage = {
  id: 'supabase-storage',
  isConfigured: isSupabaseConfigured,

  async upload(file, { onProgress } = {}) {
    const uid = currentUserId();
    if (!uid) {
      throw Object.assign(new Error('Sign in to upload videos'), { code: 'AUTH_REQUIRED', retriable: false });
    }
    const sb = await getSupabase();
    const path = `${uid}/${crypto.randomUUID()}-${safeName(file.name)}`;
    const { error } = await sb.storage.from('videos').upload(path, file, {
      contentType: file.type,
      upsert: false,
    });
    if (error) throw error;
    onProgress?.(1);
    return { url: sb.storage.from('videos').getPublicUrl(path).data.publicUrl, provider: 'supabase-storage' };
  },
};

const safeName = (name) => name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'video.mp4';

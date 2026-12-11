import { isSupabaseConfigured, getSupabase as connect } from '../supabaseClient.js';

// Unique-key errors (23505) mean the row already exists, which is fine when a queued write is replayed.
function check(error) {
  if (error && error.code !== '23505') throw error;
}

function ensure(res) {
  if (res.error) throw res.error;
  return res.data;
}

function toVideo(row, stats, mine) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    handle: row.handle,
    caption: row.caption,
    sound: row.sound,
    tone: row.tone,
    src: row.src,
    createdAt: row.created_at,
    likeCount: Number(stats?.like_count ?? 0),
    saveCount: Number(stats?.save_count ?? 0),
    commentCount: Number(stats?.comment_count ?? 0),
    likedByMe: mine.has(`${row.id}:like`),
    savedByMe: mine.has(`${row.id}:save`),
    provider: 'supabase',
  };
}

function toComment(row) {
  return {
    id: row.id,
    videoId: row.video_id,
    videoOwnerId: row.video_owner_id,
    userId: row.user_id,
    handle: row.handle,
    text: row.text,
    createdAt: row.created_at,
  };
}

// Adds counts and the current user's likes and saves to a batch of video rows.
async function decorate(sb, rows, userId) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [statsRes, mineRes] = await Promise.all([
    sb.from('video_stats').select('*').in('video_id', ids),
    sb.from('reactions').select('video_id, kind').eq('user_id', userId).in('video_id', ids),
  ]);
  const stats = new Map(ensure(statsRes).map((s) => [s.video_id, s]));
  const mine = new Set(ensure(mineRes).map((r) => `${r.video_id}:${r.kind}`));
  return rows.map((r) => toVideo(r, stats.get(r.id), mine));
}

export const supabaseProvider = {
  id: 'supabase',
  isConfigured: isSupabaseConfigured,

  async ping() {
    const sb = await connect();
    ensure(await sb.from('zt_health').select('id').eq('id', 1).maybeSingle());
    return true;
  },

  async getFeed({ userId }) {
    const sb = await connect();
    const rows = ensure(
      await sb.from('videos').select('*').order('created_at', { ascending: false }).limit(30),
    );
    return { videos: await decorate(sb, rows, userId), provider: 'supabase' };
  },

  async setReaction({ videoId, userId, kind, active }) {
    const sb = await connect();
    if (active) {
      const { error } = await sb.from('reactions').insert({ video_id: videoId, user_id: userId, kind });
      check(error);
    } else {
      ensure(await sb.from('reactions').delete().match({ video_id: videoId, user_id: userId, kind }));
    }
    return true;
  },

  async listComments(videoId) {
    const sb = await connect();
    const rows = ensure(
      await sb.from('comments').select('*').eq('video_id', videoId)
        .order('created_at', { ascending: true }).limit(200),
    );
    return rows.map(toComment);
  },

  async addComment(c) {
    const sb = await connect();
    const { error } = await sb.from('comments').insert({
      id: c.id,
      video_id: c.videoId,
      video_owner_id: c.videoOwnerId,
      user_id: c.userId,
      handle: c.handle,
      text: c.text,
    });
    check(error);
    return c;
  },

  async createPost(v) {
    const sb = await connect();
    const { error } = await sb.from('videos').insert({
      id: v.id,
      owner_id: v.ownerId,
      handle: v.handle,
      caption: v.caption,
      sound: v.sound,
      tone: v.tone,
      src: v.src,
    });
    check(error);
    return v;
  },

  async listUserVideos(ownerId, { userId }) {
    const sb = await connect();
    const rows = ensure(
      await sb.from('videos').select('*').eq('owner_id', ownerId)
        .order('created_at', { ascending: false }).limit(60),
    );
    return decorate(sb, rows, userId);
  },

  async listInbox(userId) {
    const sb = await connect();
    const rows = ensure(
      await sb.from('comments').select('*').eq('video_owner_id', userId).neq('user_id', userId)
        .order('created_at', { ascending: false }).limit(30),
    );
    return rows.map(toComment);
  },
};

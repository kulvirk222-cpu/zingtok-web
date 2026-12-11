import { config } from '../../config.js';

// Firebase modular SDK, loaded on first use from a pinned CDN build.
const APP_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
const FS_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
let connectPromise = null;

function connect() {
  if (!config.firebase) {
    return Promise.reject(Object.assign(new Error('Firebase is not configured'), { code: 'UNCONFIGURED' }));
  }
  connectPromise ??= Promise.all([import(APP_SDK), import(FS_SDK)])
    .then(([app, fs]) => {
      const instance = app.getApps().length ? app.getApp() : app.initializeApp(config.firebase);
      return { fs, db: fs.getFirestore(instance) };
    })
    .catch((err) => {
      connectPromise = null;
      throw err;
    });
  return connectPromise;
}

const toMillis = (ts) => ts?.toMillis?.() ?? Date.now();

function toVideo(id, d, keys) {
  return {
    id,
    ownerId: d.ownerId,
    handle: d.handle,
    caption: d.caption,
    sound: d.sound,
    tone: d.tone ?? 0,
    src: d.src ?? null,
    createdAt: toMillis(d.createdAt),
    likeCount: d.likeCount ?? 0,
    saveCount: d.saveCount ?? 0,
    commentCount: d.commentCount ?? 0,
    likedByMe: keys.has(`${id}:like`),
    savedByMe: keys.has(`${id}:save`),
    provider: 'firebase',
  };
}

function toComment(id, d) {
  return {
    id,
    videoId: d.videoId,
    videoOwnerId: d.videoOwnerId,
    userId: d.userId,
    handle: d.handle,
    text: d.text,
    createdAt: toMillis(d.createdAt),
  };
}

// The current user's likes and saves, as "videoId:kind" keys.
async function myReactionKeys(fs, db, userId) {
  const snap = await fs.getDocs(fs.query(fs.collection(db, 'reactions'), fs.where('userId', '==', userId)));
  return new Set(snap.docs.map((d) => `${d.data().videoId}:${d.data().kind}`));
}

export const firebaseProvider = {
  id: 'firebase',
  isConfigured: () => Boolean(config.firebase),

  async ping() {
    const { fs, db } = await connect();
    await fs.getDoc(fs.doc(db, 'zt_health', '1'));
    return true;
  },

  async getFeed({ userId }) {
    const { fs, db } = await connect();
    const [snap, keys] = await Promise.all([
      fs.getDocs(fs.query(fs.collection(db, 'videos'), fs.orderBy('createdAt', 'desc'), fs.limit(30))),
      myReactionKeys(fs, db, userId),
    ]);
    return { videos: snap.docs.map((d) => toVideo(d.id, d.data(), keys)), provider: 'firebase' };
  },

  // Reaction docs are keyed by videoId_userId_kind, so a retry never double-counts.
  // Counters on the video doc change inside the same transaction.
  async setReaction({ videoId, userId, kind, active }) {
    const { fs, db } = await connect();
    const rRef = fs.doc(db, 'reactions', `${videoId}_${userId}_${kind}`);
    const vRef = fs.doc(db, 'videos', videoId);
    const field = kind === 'like' ? 'likeCount' : 'saveCount';
    await fs.runTransaction(db, async (tx) => {
      const existing = await tx.get(rRef);
      if (active && !existing.exists()) {
        tx.set(rRef, { videoId, userId, kind, createdAt: fs.serverTimestamp() });
        tx.update(vRef, { [field]: fs.increment(1) });
      } else if (!active && existing.exists()) {
        tx.delete(rRef);
        tx.update(vRef, { [field]: fs.increment(-1) });
      }
    });
    return true;
  },

  async listComments(videoId) {
    const { fs, db } = await connect();
    const snap = await fs.getDocs(
      fs.query(
        fs.collection(db, 'comments'),
        fs.where('videoId', '==', videoId),
        fs.orderBy('createdAt', 'asc'),
        fs.limit(200),
      ),
    );
    return snap.docs.map((d) => toComment(d.id, d.data()));
  },

  async addComment(c) {
    const { fs, db } = await connect();
    const cRef = fs.doc(db, 'comments', c.id);
    const vRef = fs.doc(db, 'videos', c.videoId);
    await fs.runTransaction(db, async (tx) => {
      const existing = await tx.get(cRef);
      if (existing.exists()) return;
      tx.set(cRef, {
        videoId: c.videoId,
        videoOwnerId: c.videoOwnerId,
        userId: c.userId,
        handle: c.handle,
        text: c.text,
        createdAt: fs.serverTimestamp(),
      });
      tx.update(vRef, { commentCount: fs.increment(1) });
    });
    return c;
  },

  async createPost(v) {
    const { fs, db } = await connect();
    const ref = fs.doc(db, 'videos', v.id);
    await fs.runTransaction(db, async (tx) => {
      if ((await tx.get(ref)).exists()) return;
      tx.set(ref, {
        ownerId: v.ownerId,
        handle: v.handle,
        caption: v.caption,
        sound: v.sound,
        tone: v.tone,
        src: v.src,
        likeCount: 0,
        saveCount: 0,
        commentCount: 0,
        createdAt: fs.serverTimestamp(),
      });
    });
    return v;
  },

  async listUserVideos(ownerId, { userId }) {
    const { fs, db } = await connect();
    const [snap, keys] = await Promise.all([
      fs.getDocs(
        fs.query(
          fs.collection(db, 'videos'),
          fs.where('ownerId', '==', ownerId),
          fs.orderBy('createdAt', 'desc'),
          fs.limit(60),
        ),
      ),
      myReactionKeys(fs, db, userId),
    ]);
    return snap.docs.map((d) => toVideo(d.id, d.data(), keys));
  },

  async listInbox(userId) {
    const { fs, db } = await connect();
    const snap = await fs.getDocs(
      fs.query(
        fs.collection(db, 'comments'),
        fs.where('videoOwnerId', '==', userId),
        fs.orderBy('createdAt', 'desc'),
        fs.limit(40),
      ),
    );
    return snap.docs
      .map((d) => toComment(d.id, d.data()))
      .filter((c) => c.userId !== userId)
      .slice(0, 30);
  },
};

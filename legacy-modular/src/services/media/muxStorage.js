import { config } from '../../config.js';
import { getAccessToken } from '../auth.js';
import { xhrUpload } from './xhr.js';

// Mux: the Worker creates a direct-upload URL with the Mux token. The browser PUTs the file to Mux,
// then polls the Worker until Mux has created the asset and given it a playback URL (HLS).
const POLL_MS = 2000;
const MAX_POLLS = 90; // about 3 minutes

export const muxStorage = {
  id: 'mux',
  isConfigured: () => Boolean(config.gateway.url && config.gateway.enabled.mux),

  async upload(file, { onProgress } = {}) {
    const token = await getAccessToken();
    if (!token) throw Object.assign(new Error('Sign in to upload videos'), { code: 'AUTH_REQUIRED', retriable: false });
    const gw = config.gateway.url.replace(/\/$/, '');
    const headers = { Authorization: `Bearer ${token}` };

    const target = await xhrUpload({ url: `${gw}/mux`, headers });
    await xhrUpload({
      url: target.uploadUrl,
      method: 'PUT',
      headers: { 'Content-Type': file.type },
      body: file,
      onProgress,
    });

    for (let i = 0; i < MAX_POLLS; i += 1) {
      await new Promise((r) => setTimeout(r, POLL_MS));
      const res = await fetch(`${gw}/mux-status?id=${encodeURIComponent(target.uploadId)}`, { headers });
      const status = await res.json();
      if (status.status === 'ready') return { url: status.playbackUrl, provider: 'mux' };
      if (status.status === 'error') throw new Error('Mux could not process this video.');
    }
    throw new Error('Mux is still processing this video. Try again in a minute.');
  },
};

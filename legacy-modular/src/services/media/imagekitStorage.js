import { config } from '../../config.js';
import { getAccessToken } from '../auth.js';
import { xhrUpload } from './xhr.js';

// ImageKit: the Worker signs each upload with the private key (never shipped in the app).
// The browser then uploads straight to ImageKit with the public key and that one-time signature.
export const imagekitStorage = {
  id: 'imagekit',
  isConfigured: () =>
    Boolean(config.gateway.url && config.gateway.enabled.imagekit && config.imagekit.publicKey),

  async upload(file, { onProgress } = {}) {
    const token = await getAccessToken();
    if (!token) throw Object.assign(new Error('Sign in to upload videos'), { code: 'AUTH_REQUIRED', retriable: false });

    const auth = await xhrUpload({
      url: `${config.gateway.url.replace(/\/$/, '')}/imagekit`,
      headers: { Authorization: `Bearer ${token}` },
    });

    const form = new FormData();
    form.append('file', file);
    form.append('fileName', file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'video.mp4');
    form.append('publicKey', config.imagekit.publicKey);
    form.append('signature', auth.signature);
    form.append('expire', String(auth.expire));
    form.append('token', auth.token);
    form.append('folder', '/zingtok/videos');

    const data = await xhrUpload({ url: 'https://upload.imagekit.io/api/v1/files/upload', body: form, onProgress });
    return { url: data.url, provider: 'imagekit' };
  },
};

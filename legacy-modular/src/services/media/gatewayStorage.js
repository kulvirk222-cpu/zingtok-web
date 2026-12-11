import { config } from '../../config.js';
import { getAccessToken } from '../auth.js';
import { xhrUpload } from './xhr.js';

// These providers need secret keys, so the app asks the gateway worker for them.
// The worker checks the user's Supabase session before doing anything.
const base = () => config.gateway.url?.replace(/\/$/, '');
const enabled = (name) => Boolean(base() && config.gateway.enabled[name]);

async function authHeader() {
  const token = await getAccessToken();
  if (!token) {
    throw Object.assign(new Error('Sign in to upload videos'), { code: 'AUTH_REQUIRED', retriable: false });
  }
  return { Authorization: `Bearer ${token}` };
}

const fileParam = (file) =>
  encodeURIComponent(file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'video.mp4');

function adapter(name, id, upload) {
  return {
    id,
    isConfigured: () => enabled(name),
    upload: (file, opts = {}) => upload(file, opts.onProgress),
  };
}

export const gatewayStorage = {
  // Cloudflare R2: the worker streams the file into the R2 bucket and returns its public URL.
  r2: adapter('r2', 'gateway-r2', async (file, onProgress) => {
    const headers = { ...(await authHeader()), 'Content-Type': file.type };
    const { url } = await xhrUpload({
      url: `${base()}/r2?name=${fileParam(file)}`,
      headers,
      body: file,
      onProgress,
    });
    return { url, provider: 'cloudflare-r2' };
  }),

  // Bunny.net Storage: the worker forwards the file to your storage zone.
  bunny: adapter('bunny', 'gateway-bunny', async (file, onProgress) => {
    const headers = { ...(await authHeader()), 'Content-Type': file.type };
    const { url } = await xhrUpload({
      url: `${base()}/bunny?name=${fileParam(file)}`,
      headers,
      body: file,
      onProgress,
    });
    return { url, provider: 'bunny-net' };
  }),

  // Backblaze B2: step 1 asks the worker for an upload URL, step 2 uploads straight to B2.
  b2: adapter('b2', 'gateway-b2', async (file, onProgress) => {
    const target = await xhrUpload({
      url: `${base()}/b2?name=${fileParam(file)}`,
      headers: await authHeader(),
    });
    await xhrUpload({
      url: target.uploadUrl,
      headers: {
        Authorization: target.uploadToken,
        'X-Bz-File-Name': target.fileName,
        'Content-Type': file.type,
        'X-Bz-Content-Sha1': 'do_not_verify',
      },
      body: file,
      onProgress,
    });
    return { url: target.publicUrl, provider: 'backblaze-b2' };
  }),

  // Cloudflare Stream: the worker creates a direct-upload URL, the file goes straight to Stream.
  // Playback is HLS, and the video may take a short time to become ready after upload.
  stream: adapter('stream', 'gateway-stream', async (file, onProgress) => {
    const target = await xhrUpload({
      url: `${base()}/stream?name=${fileParam(file)}`,
      headers: await authHeader(),
    });
    const form = new FormData();
    form.append('file', file);
    await xhrUpload({ url: target.uploadURL, body: form, onProgress });
    return { url: target.playbackUrl, provider: 'cloudflare-stream' };
  }),
};

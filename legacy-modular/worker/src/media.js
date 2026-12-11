// Upload routes. Each one needs a signed-in user. Secret keys stay in Worker secrets.
import { json, httpError, checkUpload, safeName } from './util.js';

const ROUTES = ['/r2', '/bunny', '/stream', '/b2', '/imagekit', '/mux', '/mux-status'];

export async function handleMedia({ request, env, path, url, user, cors }) {
  if (!ROUTES.includes(path)) throw httpError(404, 'Unknown route');
  // Mux processing status is polled with GET.
  if (path === '/mux-status' && request.method === 'GET') {
    if (!user) throw httpError(401, 'Sign in required');
    return json(await muxStatus(env, url.searchParams.get('id')), 200, cors);
  }
  if (request.method !== 'POST') throw httpError(405, 'Method not allowed');
  if (!user) throw httpError(401, 'Sign in required');

  const name = safeName(url.searchParams.get('name'));
  // Object keys start with the user id, so a user can only write into their own folder.
  const key = `${user.id}/${crypto.randomUUID()}-${name}`;
  const contentType = request.headers.get('content-type') || '';
  const size = Number(request.headers.get('content-length') || 0);

  switch (path) {
    case '/r2':
      return json(await toR2(request, env, key, size, contentType), 200, cors);
    case '/bunny':
      return json(await toBunny(request, env, key, size, contentType), 200, cors);
    case '/stream':
      return json(await toStream(env), 200, cors);
    case '/b2':
      return json(await toB2Target(env, key), 200, cors);
    case '/imagekit':
      return json(await imagekitAuth(env), 200, cors);
    case '/mux':
      return json(await muxCreate(env), 200, cors);
    default:
      throw httpError(404, 'Unknown route');
  }
}

// Cloudflare R2: streams the request body into the bucket binding.
async function toR2(request, env, key, size, contentType) {
  checkUpload(size, contentType);
  await env.VIDEOS.put(key, request.body, { httpMetadata: { contentType } });
  return { url: `${env.R2_PUBLIC_URL}/${key}` };
}

// Bunny.net Storage: forwards the body to the storage zone.
async function toBunny(request, env, key, size, contentType) {
  checkUpload(size, contentType);
  const res = await fetch(`https://storage.bunnycdn.com/${env.BUNNY_STORAGE_ZONE}/${key}`, {
    method: 'PUT',
    headers: { AccessKey: env.BUNNY_ACCESS_KEY, 'Content-Type': contentType },
    body: request.body,
  });
  if (!res.ok) throw httpError(502, `Bunny upload failed (${res.status})`);
  return { url: `${env.BUNNY_PULL_URL}/${key}` };
}

// Cloudflare Stream: a one-time upload URL, and the HLS playback URL.
async function toStream(env) {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/stream/direct_upload`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CF_STREAM_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ maxDurationSeconds: 60, requireSignedURLs: false }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw httpError(502, 'Stream direct upload failed');
  return {
    uploadURL: data.result.uploadURL,
    playbackUrl: `https://customer-${env.CF_STREAM_CUSTOMER_CODE}.cloudflarestream.com/${data.result.uid}/manifest/video.m3u8`,
  };
}

// Backblaze B2: authorises, then returns an upload URL and token for the browser to use.
async function toB2Target(env, key) {
  const auth = await fetch('https://api.backblazeb2.com/b2api/v2/b2_authorize_account', {
    headers: { Authorization: `Basic ${btoa(`${env.B2_KEY_ID}:${env.B2_APP_KEY}`)}` },
  });
  if (!auth.ok) throw httpError(502, 'B2 authorisation failed');
  const account = await auth.json();

  const target = await fetch(`${account.apiUrl}/b2api/v2/b2_get_upload_url`, {
    method: 'POST',
    headers: { Authorization: account.authorizationToken, 'Content-Type': 'application/json' },
    body: JSON.stringify({ bucketId: env.B2_BUCKET_ID }),
  });
  if (!target.ok) throw httpError(502, 'B2 upload URL failed');
  const t = await target.json();

  const encoded = encodeURIComponent(key);
  return {
    uploadUrl: t.uploadUrl,
    uploadToken: t.authorizationToken,
    fileName: encoded,
    publicUrl: `${account.downloadUrl}/file/${env.B2_BUCKET_NAME}/${encoded}`,
  };
}

// ImageKit: signs one upload with HMAC-SHA1 over (token + expire), using the private key.
// The signature is valid for 10 minutes and for one upload only.
async function imagekitAuth(env) {
  if (!env.IMAGEKIT_PRIVATE_KEY || !env.IMAGEKIT_PUBLIC_KEY) throw httpError(404, 'ImageKit is not enabled');
  const token = crypto.randomUUID();
  const expire = Math.floor(Date.now() / 1000) + 600;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(env.IMAGEKIT_PRIVATE_KEY),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(token + expire));
  const signature = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { token, expire, signature, publicKey: env.IMAGEKIT_PUBLIC_KEY };
}

// Mux: a direct-upload URL. The browser PUTs the file there, then polls /mux-status.
async function muxCreate(env) {
  const res = await fetch('https://api.mux.com/video/v1/uploads', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      cors_origin: env.MUX_CORS_ORIGIN || '*',
      new_asset_settings: { playback_policy: ['public'] },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw httpError(502, `Mux upload create failed (${res.status})`);
  return { uploadUrl: data.data.url, uploadId: data.data.id };
}

// Mux: when the upload has become an asset with a playback ID, return the HLS URL.
async function muxStatus(env, uploadId) {
  if (!uploadId) throw httpError(400, 'id is required');
  const auth = { Authorization: `Basic ${btoa(`${env.MUX_TOKEN_ID}:${env.MUX_TOKEN_SECRET}`)}` };

  const up = await fetch(`https://api.mux.com/video/v1/uploads/${encodeURIComponent(uploadId)}`, { headers: auth });
  if (!up.ok) throw httpError(502, `Mux upload lookup failed (${up.status})`);
  const { data: upload } = await up.json();
  if (upload.status === 'errored' || upload.status === 'cancelled') return { status: 'error' };
  if (!upload.asset_id) return { status: 'processing' };

  const asset = await fetch(`https://api.mux.com/video/v1/assets/${encodeURIComponent(upload.asset_id)}`, { headers: auth });
  if (!asset.ok) throw httpError(502, `Mux asset lookup failed (${asset.status})`);
  const { data } = await asset.json();
  if (data.status === 'errored') return { status: 'error' };
  const playbackId = data.playback_ids?.[0]?.id;
  if (!playbackId) return { status: 'processing' };
  return { status: 'ready', playbackUrl: `https://stream.mux.com/${playbackId}.m3u8` };
}

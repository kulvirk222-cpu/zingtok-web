// Upload chain in failover order. The first provider that succeeds wins.
// Every post stores its playback URL, so older videos keep playing after a switch.
// Providers that are not configured are skipped automatically.
import { createRouter } from '../router.js';
import { cloudinaryStorage } from './cloudinaryStorage.js';
import { gatewayStorage } from './gatewayStorage.js';
import { imagekitStorage } from './imagekitStorage.js';
import { muxStorage } from './muxStorage.js';
import { supabaseStorage } from './supabaseStorage.js';
import { appwriteStorage } from './appwriteStorage.js';

export { checkVideo, previewUrl } from './validate.js';

const media = createRouter('media', [
  cloudinaryStorage,
  gatewayStorage.r2,
  gatewayStorage.b2,
  gatewayStorage.bunny,
  imagekitStorage,
  supabaseStorage,
  appwriteStorage,
  gatewayStorage.stream,
  muxStorage,
]);

// Resolves to { url, provider }. Throws a readable message only when every provider fails.
export async function uploadVideo(file, options) {
  try {
    const { result } = await media.call('upload', file, options);
    return result;
  } catch (err) {
    if (err.code === 'AUTH_REQUIRED' || err.permanent) throw err;
    throw new Error('Upload failed on every service. Check your connection and try again.');
  }
}

export const mediaHealth = () => media.status();

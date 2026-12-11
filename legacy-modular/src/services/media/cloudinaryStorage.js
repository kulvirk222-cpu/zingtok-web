import { config } from '../../config.js';
import { xhrUpload } from './xhr.js';

// Unsigned upload: only the preset name is sent, no API secret ever ships in the app.
// Delivery URLs get automatic codec, quality and MP4 format, which compresses the video for playback.
export const cloudinaryStorage = {
  id: 'cloudinary',
  isConfigured: () => Boolean(config.cloudinary.cloudName && config.cloudinary.uploadPreset),

  async upload(file, { onProgress } = {}) {
    const { cloudName, uploadPreset } = config.cloudinary;
    const form = new FormData();
    form.append('file', file);
    form.append('upload_preset', uploadPreset);

    const data = await xhrUpload({
      url: `https://api.cloudinary.com/v1_1/${cloudName}/video/upload`,
      body: form,
      onProgress,
    });
    return { url: optimizedUrl(data.secure_url), provider: 'cloudinary' };
  },
};

function optimizedUrl(url) {
  return url.replace('/upload/', '/upload/vc_auto,q_auto,f_mp4/');
}

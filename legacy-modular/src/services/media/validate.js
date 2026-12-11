import { config } from '../../config.js';

const MB = 1024 * 1024;

export function validateVideo(file) {
  if (!config.media.allowedTypes.includes(file.type)) {
    throw new Error('Choose an MP4, WebM or MOV video.');
  }
  if (file.size > config.media.maxBytes) {
    throw new Error(`Videos must be under ${Math.round(config.media.maxBytes / MB)} MB.`);
  }
}

// Reads the length of a video file in the browser, without uploading it.
export function readDuration(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(probe.duration);
    };
    probe.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This video could not be read. Try another file.'));
    };
    probe.src = url;
  });
}

export async function checkVideo(file) {
  validateVideo(file);
  const seconds = await readDuration(file);
  if (seconds > config.media.maxSeconds) {
    throw new Error(`Videos must be ${config.media.maxSeconds} seconds or shorter.`);
  }
  return seconds;
}

export const previewUrl = (file) => URL.createObjectURL(file);

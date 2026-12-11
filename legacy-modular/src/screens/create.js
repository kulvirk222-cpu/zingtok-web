import { el, toneGradient } from '../components/dom.js';
import { createPost } from '../services/data/index.js';
import { uploadVideo, checkVideo, previewUrl } from '../services/media/index.js';
import { session } from '../state/session.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';
import { isSignedIn } from '../services/auth.js';
import { config } from '../config.js';
import { openSignIn } from './signin.js';

export function renderCreate(body, { palette, go, toast }) {
  let tone = 0;
  let file = null;
  let busy = false;

  // Video picker
  const picker = el('input');
  picker.type = 'file';
  picker.accept = config.media.allowedTypes.join(',');
  picker.hidden = true;

  const chooseBtn = el('button', 'zt-choose', 'Choose a video');
  chooseBtn.type = 'button';
  chooseBtn.addEventListener('click', () => picker.click());

  const videoPreview = el('video', 'zt-video-preview');
  videoPreview.muted = true;
  videoPreview.loop = true;
  videoPreview.playsInline = true;
  videoPreview.autoplay = true;
  videoPreview.hidden = true;

  const clearBtn = el('button', 'zt-link', 'Remove video');
  clearBtn.type = 'button';
  clearBtn.hidden = true;

  // Colour card, shown when no video is chosen
  const preview = el('div', 'zt-preview');
  preview.style.background = toneGradient(palette, tone);
  const previewText = el('p', 'zt-preview-caption', 'Your caption shows here');
  preview.append(previewText);

  const caption = el('textarea', 'zt-input');
  caption.rows = 3;
  caption.maxLength = 150;
  caption.placeholder = 'Write a caption';
  caption.setAttribute('aria-label', 'Caption');
  caption.addEventListener('input', () => {
    previewText.textContent = caption.value.trim() || 'Your caption shows here';
  });

  const sound = el('input', 'zt-input');
  sound.placeholder = 'Sound name (optional)';
  sound.maxLength = 60;
  sound.setAttribute('aria-label', 'Sound name');

  const swatches = el('div', 'zt-swatches');
  const swatchBtns = [0, 1, 2, 3].map((i) => {
    const b = el('button', 'zt-swatch');
    b.type = 'button';
    b.style.background = toneGradient(palette, i);
    b.setAttribute('aria-label', `Colour ${i + 1}`);
    b.setAttribute('aria-pressed', String(i === tone));
    b.addEventListener('click', () => {
      tone = i;
      swatchBtns.forEach((s, j) => s.setAttribute('aria-pressed', String(j === i)));
      preview.style.background = toneGradient(palette, i);
    });
    return b;
  });
  swatches.append(...swatchBtns);

  const progress = el('div', 'zt-progress');
  progress.hidden = true;
  const bar = el('span');
  progress.append(bar);

  const note = el(
    'p',
    'zt-muted',
    `Videos up to ${config.media.maxSeconds} seconds and ${Math.round(config.media.maxBytes / 1048576)} MB. MP4, WebM or MOV.`,
  );

  const submit = el('button', 'zt-primary', 'Post');
  submit.type = 'button';

  picker.addEventListener('change', async () => {
    const chosen = picker.files?.[0];
    picker.value = '';
    if (!chosen) return;
    try {
      await checkVideo(chosen);
    } catch (err) {
      toast(err.message);
      return;
    }
    file = chosen;
    videoPreview.src = previewUrl(chosen);
    showVideo(true);
  });

  clearBtn.addEventListener('click', () => {
    file = null;
    videoPreview.removeAttribute('src');
    showVideo(false);
  });

  function showVideo(on) {
    videoPreview.hidden = !on;
    preview.hidden = on;
    swatches.hidden = on;
    clearBtn.hidden = !on;
    chooseBtn.textContent = on ? 'Change video' : 'Choose a video';
  }

  submit.addEventListener('click', async () => {
    if (busy) return;
    const text = caption.value.trim();
    if (!text && !file) {
      toast('Add a caption or choose a video');
      caption.focus();
      return;
    }
    if (isSupabaseConfigured() && !isSignedIn()) {
      openSignIn({ toast });
      return;
    }

    busy = true;
    submit.disabled = true;
    bar.style.width = '0%';
    progress.hidden = !file;
    try {
      const src = file
        ? (await uploadVideo(file, { onProgress: (p) => (bar.style.width = `${Math.round(p * 100)}%`) })).url
        : null;
      const video = {
        id: crypto.randomUUID(),
        ownerId: session.userId,
        handle: session.handle,
        caption: text || 'New video',
        sound: sound.value.trim() || 'Original sound',
        tone,
        src,
        createdAt: Date.now(),
      };
      const { queued } = await createPost(video);
      toast(queued ? 'Saved on this device. It will sync when you are online.' : 'Posted');
      go('home', { focusId: video.id });
    } catch (err) {
      toast(err.message || 'Could not post. Try again.');
    } finally {
      busy = false;
      submit.disabled = false;
      progress.hidden = true;
    }
  });

  body.append(
    chooseBtn,
    picker,
    videoPreview,
    clearBtn,
    preview,
    caption,
    sound,
    swatches,
    progress,
    note,
    submit,
  );
}

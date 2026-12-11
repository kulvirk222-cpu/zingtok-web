import { el } from '../components/dom.js';
import { openSheet, closeSheet } from '../components/sheet.js';
import {
  sendEmailCode, verifyEmailCode, sendPhoneCode, verifyPhoneCode, signInWithGoogle, isPhone,
} from '../services/auth.js';
import { isSupabaseConfigured } from '../services/supabaseClient.js';

export function openSignIn({ toast }) {
  if (!isSupabaseConfigured()) return;
  openSheet('Sign in to ZingTok', (body) => {
    body.append(el('p', 'zt-muted', 'Sign in to post videos, like and comment. Your account works on any device.'));

    // Each method has an input step and a code step. The code step appears after the code is sent.
    const method = (labelText, inputProps, sendFn, verifyFn) => {
      const wrap = el('div', 'zt-stack');
      const input = el('input', 'zt-input');
      for (const [key, value] of Object.entries(inputProps)) {
        if (key.startsWith('aria-')) input.setAttribute(key, value);
        else input[key] = value;
      }
      const sendBtn = el('button', 'zt-primary', 'Send code');
      sendBtn.type = 'button';
      const codeRow = el('div', 'zt-stack');
      codeRow.hidden = true;
      const code = el('input', 'zt-input');
      code.inputMode = 'numeric';
      code.autocomplete = 'one-time-code';
      code.placeholder = 'Enter the code';
      code.maxLength = 10;
      code.setAttribute('aria-label', `${labelText} code`);
      const verifyBtn = el('button', 'zt-primary', 'Verify code');
      verifyBtn.type = 'button';
      codeRow.append(code, verifyBtn);

      sendBtn.addEventListener('click', async () => {
        const value = input.value.trim();
        sendBtn.disabled = true;
        try {
          await sendFn(value);
          codeRow.hidden = false;
          code.focus();
          toast('Code sent.');
        } catch (err) {
          toast(err.message || 'Could not send the code');
        } finally {
          sendBtn.disabled = false;
        }
      });
      verifyBtn.addEventListener('click', async () => {
        verifyBtn.disabled = true;
        try {
          await verifyFn(input.value.trim(), code.value.trim());
          closeSheet();
          toast('Signed in');
        } catch {
          toast('That code did not work. Try again.');
        } finally {
          verifyBtn.disabled = false;
        }
      });
      wrap.append(input, sendBtn, codeRow);
      return wrap;
    };

    const emailPanel = method(
      'Email',
      { type: 'email', placeholder: 'you@example.com', autocomplete: 'email', 'aria-label': 'Email address' },
      (value) => {
        if (!value.includes('@')) throw new Error('Enter a valid email address');
        return sendEmailCode(value);
      },
      (value, token) => verifyEmailCode(value, token),
    );

    const phonePanel = method(
      'Phone',
      { type: 'tel', placeholder: '+919876543210', autocomplete: 'tel', 'aria-label': 'Phone number with country code' },
      (value) => {
        if (!isPhone(value)) throw new Error('Use the full number with country code, for example +919876543210.');
        return sendPhoneCode(value);
      },
      (value, token) => verifyPhoneCode(value, token),
    );
    phonePanel.hidden = true;

    const tabs = el('div', 'zt-tabs');
    const emailTab = el('button', 'zt-tab-pill is-on', 'Email');
    const phoneTab = el('button', 'zt-tab-pill', 'Phone');
    emailTab.type = phoneTab.type = 'button';
    emailTab.setAttribute('aria-pressed', 'true');
    phoneTab.setAttribute('aria-pressed', 'false');
    const choose = (showPhone) => {
      emailPanel.hidden = showPhone;
      phonePanel.hidden = !showPhone;
      emailTab.classList.toggle('is-on', !showPhone);
      phoneTab.classList.toggle('is-on', showPhone);
      emailTab.setAttribute('aria-pressed', String(!showPhone));
      phoneTab.setAttribute('aria-pressed', String(showPhone));
    };
    emailTab.addEventListener('click', () => choose(false));
    phoneTab.addEventListener('click', () => choose(true));
    tabs.append(emailTab, phoneTab);

    const google = el('button', 'zt-google', 'Continue with Google');
    google.type = 'button';
    google.addEventListener('click', async () => {
      try {
        await signInWithGoogle();
      } catch {
        toast('Google sign-in is not set up yet.');
      }
    });

    const skip = el('button', 'zt-link', 'Not now');
    skip.type = 'button';
    skip.addEventListener('click', closeSheet);

    body.append(tabs, emailPanel, phonePanel, google, skip);
  });
}

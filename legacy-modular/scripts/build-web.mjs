// Copies the web app into www/, which Capacitor packages into the Android app.
// www/ keeps the same layout as the project (index.html, src/, shared/), so relative imports still work.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('www', { recursive: true, force: true });
mkdirSync('www');
cpSync('index.html', 'www/index.html');
cpSync('src', 'www/src', { recursive: true });
cpSync('shared', 'www/shared', { recursive: true });
console.log('Web build copied to www/ (index.html, src/, shared/)');

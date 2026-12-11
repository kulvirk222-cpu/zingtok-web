// XMLHttpRequest wrapper: upload progress is only available through XHR, not fetch.
export function xhrUpload({ url, method = 'POST', headers = {}, body, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [key, value] of Object.entries(headers)) xhr.setRequestHeader(key, value);
    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(e.loaded / e.total);
      };
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        let data = {};
        try {
          data = JSON.parse(xhr.responseText || '{}');
        } catch {
          // Some providers reply with plain text. That is fine.
        }
        resolve(data);
        return;
      }
      let message = `Upload failed (${xhr.status})`;
      try {
        message = JSON.parse(xhr.responseText).error?.message ?? JSON.parse(xhr.responseText).error ?? message;
      } catch {
        // Keep the generic message.
      }
      const err = new Error(typeof message === 'string' ? message : `Upload failed (${xhr.status})`);
      err.status = xhr.status;
      reject(err);
    };
    xhr.onerror = () => reject(new Error('Network error during upload'));
    xhr.send(body ?? null);
  });
}

import { config } from '../../config.js';
import { xhrUpload } from './xhr.js';

// Appwrite REST: POST /storage/buckets/{bucketId}/files (multipart). The bucket's
// create permission must allow your users, and your web and Android origins must be
// added as platforms in the Appwrite console.
export const appwriteStorage = {
  id: 'appwrite-storage',
  isConfigured: () => Boolean(config.appwrite.endpoint && config.appwrite.projectId && config.appwrite.bucketId),

  async upload(file, { onProgress } = {}) {
    const { endpoint, projectId, bucketId } = config.appwrite;
    const base = endpoint.replace(/\/$/, '');
    const form = new FormData();
    form.append('fileId', 'unique');
    form.append('file', file);

    const data = await xhrUpload({
      url: `${base}/storage/buckets/${bucketId}/files`,
      headers: { 'X-Appwrite-Project': projectId },
      body: form,
      onProgress,
    });
    return {
      url: `${base}/storage/buckets/${bucketId}/files/${data.$id}/view?project=${projectId}`,
      provider: 'appwrite-storage',
    };
  },
};

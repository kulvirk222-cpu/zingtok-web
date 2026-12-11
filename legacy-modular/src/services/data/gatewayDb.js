import { config } from '../../config.js';
import { getAccessToken } from '../auth.js';

// Database engines whose credentials live only on the gateway Worker. The app sends each operation
// as JSON to /db/<engine>/<operation>, with the user's session token, and the Worker runs it.
const OPERATIONS = [
  'getFeed', 'listComments', 'listUserVideos', 'listInbox', 'setReaction',
  'addComment', 'createPost', 'reportContent', 'setBlock', 'ping',
];

export function gatewayDb(engine) {
  const isConfigured = () => Boolean(config.gateway.url && config.gateway.enabled.db?.[engine]);
  const provider = { id: `gateway-${engine}`, isConfigured };

  for (const op of OPERATIONS) {
    provider[op] = async (args = {}) => {
      const token = await getAccessToken();
      const res = await fetch(`${config.gateway.url.replace(/\/$/, '')}/db/${engine}/${op}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(args),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw Object.assign(new Error(data.error || `Gateway ${res.status}`), { status: res.status });
      }
      return data;
    };
  }
  return provider;
}

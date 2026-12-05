import { randomBytes } from 'node:crypto';

const scope = 'https://www.googleapis.com/auth/youtube.readonly';

export function youtubeAccount() {
  const clientId = process.env.RPG_YOUTUBE_CLIENT_ID;
  const secret = process.env.RPG_YOUTUBE_CLIENT_SECRET;
  const configured = Boolean(clientId && secret);
  let pending: { state: string; expires: number } | undefined;
  let account: { channel: string | null; expires: number } | undefined;
  let revision = 0;

  return {
    status: () => ({ configured, account: account && account.expires > Date.now() ? { channel: account.channel } : null }),
    disconnect() { revision++; pending = undefined; account = undefined; },
    authorize(redirect: string) {
      if (!configured) throw new Error('Configure le client OAuth YouTube de la régie.');
      const state = randomBytes(32).toString('base64url');
      revision++;
      pending = { state, expires: Date.now() + 10 * 60000 };
      const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      url.search = new URLSearchParams({
        client_id: clientId!, redirect_uri: redirect, response_type: 'code', scope, state,
        access_type: 'online', prompt: 'select_account',
      }).toString();
      return url.href;
    },
    async complete(params: URLSearchParams, redirect: string) {
      if (!pending || pending.expires <= Date.now() || params.get('state') !== pending.state) return 'expired';
      const request = revision;
      pending = undefined;
      const code = params.get('code');
      if (!code || params.has('error')) return 'cancelled';
      try {
        const token = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST', redirect: 'error', signal: AbortSignal.timeout(6000),
          body: new URLSearchParams({ client_id: clientId!, client_secret: secret!, code,
            grant_type: 'authorization_code', redirect_uri: redirect }),
        });
        if (!token.ok) return 'failed';
        const { access_token: access, expires_in: duration } = await token.json();
        if (typeof access !== 'string' || !access || typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0) return 'failed';
        const reply = await fetch('https://youtube.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
          headers: { Authorization: 'Bearer ' + access }, redirect: 'error', signal: AbortSignal.timeout(6000),
        });
        if (!reply.ok) return 'failed';
        const data = await reply.json();
        if (!Array.isArray(data.items)) return 'failed';
        const title = data.items[0]?.snippet?.title;
        if (request !== revision) return 'expired';
        account = { channel: typeof title === 'string' ? title : null, expires: Date.now() + duration * 1000 };
        return 'connected';
      } catch { return 'failed'; }
    },
  };
}

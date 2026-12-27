import { createHash, randomBytes } from 'crypto';
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import type { OAuthTokens } from '../../shared/types';

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
}

export interface OAuthFlowConfig {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  clientSecret?: string | null;
  scopes: string[];
  extraAuthParams?: Record<string, string>;
  timeoutMs?: number;
  openBrowser: (authUrl: string) => Promise<void> | void;
  fetchImpl?: typeof fetch;
}

export function createPkcePair(): PkcePair {
  const codeVerifier = randomBytes(48).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export async function runOAuthLoopbackFlow(config: OAuthFlowConfig): Promise<OAuthTokens> {
  const { codeVerifier, codeChallenge } = createPkcePair();
  const expectedState = randomBytes(24).toString('base64url');
  const fetchFn = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? 180_000;

  return new Promise<OAuthTokens>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const cleanupAnd = (fn: () => void): void => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      server.close(() => fn());
      server.closeAllConnections?.();
    };

    const server = createServer((req, res) => {
      if (!req.url) {
        res.statusCode = 400;
        res.end('Missing URL');
        return;
      }

      let url: URL;
      try {
        url = new URL(req.url, 'http://127.0.0.1');
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Malformed request URL');
        return;
      }

      if (url.pathname !== '/callback') {
        res.statusCode = 404;
        res.end('Not found');
        return;
      }

      const error = url.searchParams.get('error');
      const state = url.searchParams.get('state');
      const code = url.searchParams.get('code');

      if (error) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h2>Sign-in cancelled or failed. You may close this window.</h2>');
        cleanupAnd(() => reject(new Error(`OAuth authorization failed: ${error}`)));
        return;
      }

      if (!state || state !== expectedState) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h2>Security validation failed (state mismatch). You may close this window.</h2>');
        cleanupAnd(() => reject(new Error('OAuth state mismatch')));
        return;
      }

      if (!code) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<h2>Missing authorization code.</h2>');
        cleanupAnd(() => reject(new Error('OAuth authorization code missing')));
        return;
      }

      const addr = server.address() as AddressInfo;
      const redirectUri = `http://127.0.0.1:${addr.port}/callback`;

      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        client_id: config.clientId,
        code_verifier: codeVerifier
      });
      if (config.clientSecret) {
        body.set('client_secret', config.clientSecret);
      }

      void fetchFn(config.tokenEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      })
        .then(async (tokenRes) => {
          let data: {
            access_token?: string;
            refresh_token?: string;
            expires_in?: number;
            scope?: string;
            error?: string;
            error_description?: string;
          } = {};
          try {
            data = (await tokenRes.json()) as typeof data;
          } catch {
            // Non-JSON error body
          }

          if (!tokenRes.ok || !data.access_token) {
            const errMsg =
              data.error_description || data.error || `OAuth token exchange failed (HTTP ${tokenRes.status})`;
            res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`<h2>Sign-in failed</h2><p>${errMsg}</p>`, () => {
              cleanupAnd(() => reject(new Error(errMsg)));
            });
            return;
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            '<html><body style="font-family:system-ui;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><h2>OneNetwork Mail Connected</h2><p>You can close this browser tab and return to OneNetwork Mail.</p></div></body></html>',
            () => {
              const tokens: OAuthTokens = {
                accessToken: data.access_token!,
                refreshToken: data.refresh_token,
                expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
                scope: data.scope
              };
              cleanupAnd(() => resolve(tokens));
            }
          );
        })
        .catch((err) => {
          const errorObj = err instanceof Error ? err : new Error(String(err));
          if (!res.headersSent) {
            res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end('<h2>Sign-in failed during token exchange.</h2>', () => {
              cleanupAnd(() => reject(errorObj));
            });
          } else {
            cleanupAnd(() => reject(errorObj));
          }
        });
    });

    server.on('error', (err) => {
      cleanupAnd(() => reject(err));
    });

    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      const redirectUri = `http://127.0.0.1:${addr.port}/callback`;

      const authUrl = new URL(config.authorizationEndpoint);
      authUrl.searchParams.set('client_id', config.clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', config.scopes.join(' '));
      authUrl.searchParams.set('state', expectedState);
      authUrl.searchParams.set('code_challenge', codeChallenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');

      if (config.extraAuthParams) {
        for (const [k, v] of Object.entries(config.extraAuthParams)) {
          authUrl.searchParams.set(k, v);
        }
      }

      timer = setTimeout(() => {
        cleanupAnd(() => reject(new Error('OAuth sign-in timed out')));
      }, timeoutMs);

      Promise.resolve(config.openBrowser(authUrl.toString())).catch((err) => {
        cleanupAnd(() => reject(err instanceof Error ? err : new Error(String(err))));
      });
    });
  });
}

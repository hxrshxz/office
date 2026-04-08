# Release Checklist

This checklist matches the hardened hosted-collaboration release flow that currently ships.

## Hosted Collab Contract

- [ ] `setup-token v2` is the only documented hosted bootstrap format.
- [ ] Hosted setup tokens include backend URL, signed invite metadata, and optional hosted LiveKit `serverUrl` only.
- [ ] Hosted setup tokens do not distribute `LIVEKIT_API_SECRET`, reusable signing keys, or client-side host authority secrets.
- [ ] Hosted room join requires signed invite or room-auth metadata.
- [ ] Host-only room state mutations are verified for both the local backend and the Cloudflare backend.
- [ ] Browser companion launch uses `launchId` plus localhost fetch, not LiveKit token URL params.

## Cloudflare Backend

- [ ] Review `collab-backend/wrangler.toml` and replace the placeholder production route before deploy.
- [ ] Set production secrets with Wrangler:

```bash
cd collab-backend
npx wrangler secret put JWT_SECRET
npx wrangler secret put ADMIN_SECRET
npx wrangler secret put LIVEKIT_API_KEY
npx wrangler secret put LIVEKIT_API_SECRET
npx wrangler secret put LIVEKIT_SERVER_URL
```

- [ ] Keep `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_SERVER_URL` configured only on the backend when managed hosted calls are enabled.
- [ ] Use `collab-backend/.dev.vars.example` as the local `wrangler dev` template.

## Release Verification

Run these from the repository root unless noted otherwise:

```bash
PIXEL_E2E_LIVE_OPENCODE=1 npm run release-check
cd collab-backend && npm run test:runtime
npx @vscode/vsce package --out artifacts/pixel-agents.vsix
node scripts/verify-vsix.mjs artifacts/pixel-agents.vsix
```

- [ ] `release-check` passes with the live OpenCode smoke enabled.
- [ ] `collab-backend` runtime tests pass against the hardened Worker or Durable Object path.
- [ ] VSIX packaging succeeds.
- [ ] `scripts/verify-vsix.mjs` confirms the packaged extension contains `dist/call-ui/` assets.

## Manual Hosted Smoke

- [ ] Deploy the Cloudflare backend.
- [ ] Issue a fresh setup token from `POST /api/setup-token/issue` with `Authorization: Bearer <ADMIN_SECRET>`.
- [ ] Apply the token in Pixel Agents and confirm the extension resolves hosted backend and signed invite metadata.
- [ ] Host creates or resumes the hosted room, guest joins through the signed invite flow, and guest room-state writes remain rejected.
- [ ] Host and guest can launch the browser companion and connect through the localhost launch handshake.

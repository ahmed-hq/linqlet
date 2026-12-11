# Linqlet

Custom link cards for 1:1 sharing. Wrap any link in a cover that looks like you made it —
crawlers get the card, people get an instant redirect.

## Getting started

```sh
npm install
npm run dev     # SPA + Worker API on one origin, D1 and R2 bound locally
```

Then open the printed URL. `GET /api/health` should return `{"ok":true,"env":"development"}`.

## Checks

```sh
npm run lint && npm run typecheck && npm test && npm run build
```

## Layout

```
src/features/*   UI, one folder per feature
src/lib/*        shared browser code
worker/index.ts  Worker entry (route mounting only)
worker/routes/*  Hono route groups
worker/lib/*     Worker-side logic and the bindings type
migrations/*     D1 migrations
```

Product context, the trust rules, the redirect rule, the X card rules and the working agreements are in
[CLAUDE.md](./CLAUDE.md). The full product doc and decisions log are in [docs/link-app.md](./docs/link-app.md). Read both before changing anything.

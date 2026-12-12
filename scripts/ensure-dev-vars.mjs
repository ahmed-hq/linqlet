// `npm run dev` needs a .dev.vars (BETTER_AUTH_SECRET at least). On a fresh
// checkout, start from the example so the dev server just works.
import { copyFileSync, existsSync } from 'node:fs';

if (!existsSync('.dev.vars')) {
  copyFileSync('.dev.vars.example', '.dev.vars');
  console.log('[dev] Created .dev.vars from .dev.vars.example');
}

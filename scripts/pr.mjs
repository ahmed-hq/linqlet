// `npm run pr 8`: check out pull request #8, install, start the dev server and
// open it in the browser. Run it again after a new push to get the latest.
import { execSync, spawn } from 'node:child_process';

const pr = process.argv[2];
if (!/^\d+$/.test(pr ?? '')) {
  console.error('Usage: npm run pr <number>   e.g. npm run pr 8');
  process.exit(1);
}

const run = (cmd) => execSync(cmd, { stdio: 'inherit' });

if (execSync('git status --porcelain').toString().trim()) {
  console.error('You have unsaved changes in this folder. Commit or stash them first.');
  process.exit(1);
}

console.log(`\n→ Getting PR #${pr}…`);
run(`git fetch origin pull/${pr}/head`);
run(`git checkout -B pr-${pr} FETCH_HEAD`);

console.log('\n→ Installing…');
run('npm install --no-audit --no-fund');

console.log('\n→ Starting. Your browser opens in a moment; sign-in codes print below.\n');
spawn('npm', ['run', 'dev', '--', '--open'], { stdio: 'inherit' }).on('exit', (code) =>
  process.exit(code ?? 0),
);

import { escapeHtml } from './card-html';

/**
 * The public report page (LNK-9). Plain server-rendered HTML with a no-JS
 * form, so it works anywhere and never loads the app. Only reached by someone
 * who goes to `/report/:slug` on purpose; it's not on the redirect path.
 */

export const REPORT_REASONS = {
  phishing: 'Phishing or a scam',
  malware: 'Malware or a dangerous download',
  spam: 'Spam',
  impersonation: 'Pretending to be someone else',
  other: 'Something else',
} as const;

export type ReportReason = keyof typeof REPORT_REASONS;

const STYLE = `
  body { font: 16px/1.5 ui-sans-serif, system-ui, sans-serif; color: #111; background: #fafafa; margin: 0; }
  main { max-width: 480px; margin: 48px auto; padding: 0 20px; }
  h1 { font-size: 24px; margin: 0 0 8px; }
  p { color: #444; }
  form { display: grid; gap: 16px; margin-top: 24px; }
  label { display: grid; gap: 6px; font-weight: 500; }
  select, textarea, input { font: inherit; padding: 10px 12px; border: 1px solid #d4d4d4; border-radius: 8px; background: #fff; }
  button { font: inherit; font-weight: 600; padding: 12px; border: 0; border-radius: 8px; background: #111; color: #fff; cursor: pointer; }
  .muted { color: #737373; font-size: 14px; font-weight: 400; }
  .error { color: #b91c1c; }
  code { background: #f1f1f1; padding: 2px 6px; border-radius: 4px; word-break: break-all; }
`;

function page(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)} · Linqlet</title>
<style>${STYLE}</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

export function renderReportForm(input: {
  slug: string;
  destinationUrl: string | null;
  error?: string;
}): string {
  const options = Object.entries(REPORT_REASONS)
    .map(([value, label]) => `<option value="${value}">${escapeHtml(label)}</option>`)
    .join('');
  const destination = input.destinationUrl
    ? `<p>This link goes to <code>${escapeHtml(input.destinationUrl)}</code>.</p>`
    : '';
  return page(
    'Report a link',
    `<h1>Report /${escapeHtml(input.slug)}</h1>
${destination}
<p>Tell us what's wrong and we'll look at it. Unsafe links get turned off for everyone.</p>
${input.error ? `<p class="error" role="alert">${escapeHtml(input.error)}</p>` : ''}
<form method="post">
  <label>What's wrong?
    <select name="reason" required>${options}</select>
  </label>
  <label>Details <span class="muted">(optional)</span>
    <textarea name="details" rows="4" maxlength="1000"></textarea>
  </label>
  <label>Your email <span class="muted">(optional, only if you want a reply)</span>
    <input type="email" name="email" maxlength="200">
  </label>
  <button type="submit">Send report</button>
</form>`,
  );
}

export function renderReportThanks(): string {
  return page(
    'Thanks',
    `<h1>Thanks, we got it</h1><p>We'll review this link. If it's unsafe, it gets turned off for everyone.</p>`,
  );
}

export function renderReportNotFound(): string {
  return page('Link not found', `<h1>Link not found</h1><p>There's no Linqlet link here.</p>`);
}

/**
 * Substrings matched against the `User-Agent` header to decide whether a
 * request is a link-preview crawler (gets the card) or a person (gets the
 * 302). Unknown or missing UAs are treated as people.
 */
export const CRAWLER_USER_AGENTS: readonly string[] = [
  'Twitterbot', // X/Twitter card previews
  'facebookexternalhit', // Facebook/Messenger previews; iMessage sends this alongside Twitterbot
  'Facebot', // Facebook crawler (alt UA)
  'LinkedInBot', // LinkedIn post/DM previews
  'Slackbot', // Slack link unfurling
  'Slack-ImgProxy', // Slack's image proxy fetch
  'WhatsApp', // WhatsApp link previews
  'TelegramBot', // Telegram link previews
  'Discordbot', // Discord embeds
  'SkypeUriPreview', // Skype link previews
  'Applebot', // Apple (Messages/Safari) previews
  'redditbot', // Reddit link previews
  'Embedly', // Embedly's embed service
  'Iframely', // Iframely's embed service
  'Cardyb', // Bluesky's link-preview fetcher
  'Mastodon', // Mastodon link previews
];

export function isCrawler(userAgent: string | null | undefined): boolean {
  return userAgent != null && CRAWLER_USER_AGENTS.some((token) => userAgent.includes(token));
}

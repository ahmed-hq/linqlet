import { describe, expect, it } from 'vitest';
import { isCrawler } from './bots';

describe('isCrawler', () => {
  it.each([
    'Twitterbot',
    'facebookexternalhit',
    'Facebot',
    'LinkedInBot',
    'Slackbot',
    'Slack-ImgProxy',
    'WhatsApp',
    'TelegramBot',
    'Discordbot',
    'SkypeUriPreview',
    'Applebot',
    'redditbot',
    'Embedly',
    'Iframely',
    'Cardyb',
    'Mastodon',
  ])('treats a UA containing %s as a crawler', (token) => {
    expect(isCrawler(`Mozilla/5.0 ${token}/1.0`)).toBe(true);
  });

  it("treats iMessage's compound UA as a crawler", () => {
    expect(
      isCrawler(
        'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php) Twitterbot/1.0',
      ),
    ).toBe(true);
  });

  it('treats an ordinary browser UA as a person', () => {
    expect(
      isCrawler('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'),
    ).toBe(false);
  });

  it('treats a missing UA as a person', () => {
    expect(isCrawler(undefined)).toBe(false);
    expect(isCrawler(null)).toBe(false);
    expect(isCrawler('')).toBe(false);
  });
});

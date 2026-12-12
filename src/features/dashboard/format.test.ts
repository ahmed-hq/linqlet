import { describe, expect, it } from 'vitest';
import type { Link } from '@/lib/api';
import { coverUrl, destinationHost, shortLabel, shortUrl } from './format';

const LINK: Link = {
  id: 'l1',
  slug: 'book-a-call',
  domain: null,
  destinationUrl: 'https://www.cal.com/ahmed',
  title: '',
  description: '',
  coverKey: 'covers/u/x',
  coverVersion: 3,
  status: 'active',
  createdAt: '2026-12-12T00:00:00Z',
};

describe('dashboard format', () => {
  it('builds the short link on this origin, or on a custom domain when set', () => {
    expect(shortUrl(LINK, 'https://linqlet.com')).toBe('https://linqlet.com/book-a-call');
    expect(shortLabel(LINK, 'https://linqlet.com')).toBe('linqlet.com/book-a-call');
    expect(shortUrl({ ...LINK, domain: 'go.ahmed.com' })).toBe('https://go.ahmed.com/book-a-call');
  });

  it('shows the destination host without www', () => {
    expect(destinationHost(LINK.destinationUrl)).toBe('cal.com');
  });

  it('points the thumbnail at the versioned cover URL', () => {
    expect(coverUrl(LINK)).toBe('/c/book-a-call/3.png');
  });
});

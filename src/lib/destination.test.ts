import { describe, expect, it } from 'vitest';
import {
  destinationLabel,
  isAllowedHost,
  isValidSlug,
  normalizeDestination,
  slugify,
} from './destination';

describe('normalizeDestination', () => {
  it('adds https to a bare host', () => {
    expect(normalizeDestination(' cal.com/ahmed ')?.href).toBe('https://cal.com/ahmed');
  });
  it('upgrades http to https', () => {
    expect(normalizeDestination('http://cal.com/a')?.protocol).toBe('https:');
  });
  it('rejects junk and other schemes', () => {
    expect(normalizeDestination('hello')).toBeNull();
    expect(normalizeDestination('javascript://alert(1)')).toBeNull();
    expect(normalizeDestination('')).toBeNull();
  });
});

describe('isAllowedHost', () => {
  it('allows listed hosts and their subdomains only', () => {
    expect(isAllowedHost('cal.com')).toBe(true);
    expect(isAllowedHost('app.cal.com')).toBe(true);
    expect(isAllowedHost('evilcal.com')).toBe(false);
  });
});

describe('destinationLabel', () => {
  it('drops scheme, www and trailing slash', () => {
    expect(destinationLabel(new URL('https://www.cal.com/ahmed/'))).toBe('cal.com/ahmed');
  });
  it('caps the length', () => {
    expect(destinationLabel(new URL(`https://cal.com/${'a'.repeat(80)}`), 20)).toHaveLength(20);
  });
});

describe('slugs', () => {
  it('slugifies free text', () => {
    expect(slugify('Book a call!')).toBe('book-a-call');
  });
  it('validates like the Worker', () => {
    expect(isValidSlug('book-a-call')).toBe(true);
    expect(isValidSlug('no spaces')).toBe(false);
  });
});

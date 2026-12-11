import { describe, expect, it } from 'vitest';
import { isAllowedDestination, ALLOWED_HOSTS } from './allowlist';

describe('isAllowedDestination', () => {
  it.each(ALLOWED_HOSTS)('allows https://%s/anything', (host) => {
    expect(isAllowedDestination(`https://${host}/anything`)).toBe(true);
  });

  it('allows a subdomain of an allow-listed host', () => {
    expect(isAllowedDestination('https://app.cal.com/x')).toBe(true);
  });

  it('rejects a host not on the list', () => {
    expect(isAllowedDestination('https://evil.example.com/x')).toBe(false);
  });

  it('rejects a lookalike host that merely ends with an allowed one', () => {
    expect(isAllowedDestination('https://notcal.com/x')).toBe(false);
  });

  it('rejects http:// even for an allow-listed host', () => {
    expect(isAllowedDestination('http://cal.com/x')).toBe(false);
  });

  it('rejects a malformed URL', () => {
    expect(isAllowedDestination('not-a-url')).toBe(false);
  });
});

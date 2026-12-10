import { describe, expect, it } from 'vitest';
import { getLink } from './links';

describe('getLink', () => {
  it('returns the fixture for a known active slug', async () => {
    const link = await getLink('demo');
    expect(link).toMatchObject({ slug: 'demo', status: 'active' });
  });

  it('returns a disabled fixture for a known disabled slug', async () => {
    const link = await getLink('demo-disabled');
    expect(link).toMatchObject({ slug: 'demo-disabled', status: 'disabled' });
  });

  it('returns null for an unknown slug', async () => {
    expect(await getLink('does-not-exist')).toBeNull();
  });
});

export interface Link {
  slug: string;
  destinationUrl: string;
  title: string;
  description: string;
  coverKey: string;
  coverVersion: string;
  status: 'active' | 'disabled';
}

// Fixture data so the redirect engine can ship before the database. LNK-4
// replaces this with a D1-backed implementation behind the same
// `getLink(slug)` signature.
const FIXTURES: Record<string, Link> = {
  demo: {
    slug: 'demo',
    destinationUrl: 'https://cal.com/demo',
    title: 'Book time with me',
    description: 'Grab 15 minutes on my calendar.',
    coverKey: 'fixtures/demo.png',
    coverVersion: '1',
    status: 'active',
  },
  'demo-disabled': {
    slug: 'demo-disabled',
    destinationUrl: 'https://cal.com/demo',
    title: 'Book time with me',
    description: 'Grab 15 minutes on my calendar.',
    coverKey: 'fixtures/demo.png',
    coverVersion: '1',
    status: 'disabled',
  },
};

export async function getLink(slug: string): Promise<Link | null> {
  return FIXTURES[slug] ?? null;
}

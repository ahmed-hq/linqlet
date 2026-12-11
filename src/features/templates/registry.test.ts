import { describe, expect, it } from 'vitest';
import { TEMPLATE_IDS, templateRegistry } from './registry';

describe('templateRegistry', () => {
  it('has an entry for all five starter templates', () => {
    expect(TEMPLATE_IDS).toEqual(['intro', 'book-a-call', 'proposal', 'product', 'plain-upload']);
    for (const id of TEMPLATE_IDS) {
      expect(templateRegistry[id].label).toBeTruthy();
      expect(templateRegistry[id].Component).toBeTypeOf('function');
    }
  });

  it('defaults the destination badge to visible, per the trust rule', () => {
    for (const id of TEMPLATE_IDS) {
      const fields = templateRegistry[id].createDefaultFields();
      expect(fields.destination.visible).toBe(true);
      expect(fields.destination.label).toBeTruthy();
    }
  });

  it('gives every template a usable default accent color and theme', () => {
    for (const id of TEMPLATE_IDS) {
      const fields = templateRegistry[id].createDefaultFields();
      expect(fields.accentColor).toMatch(/^#[0-9a-f]{6}$/i);
      expect(['light', 'dark']).toContain(fields.theme);
    }
  });
});

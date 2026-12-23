import { describe, expect, it } from 'vitest';
import { openItems, readChecklist } from '../../../src/modules/review/reviewChecklist';

const ticked = { done: true, note: null, byId: 'u1', byName: 'Reviewer', at: '2026-12-23T00:00:00.000Z' };

describe('review checklist (Onboarding SOP §3)', () => {
  it('lists every check as open until it is ticked', () => {
    expect(openItems(readChecklist(null))).toEqual([
      'CONTACT_VERIFIED',
      'DOCUMENTS_MATCH',
      'DUPLICATE_CHECKED',
      'GENUINE_BUSINESS',
    ]);
  });

  it('counts an unticked item as still open, and none once all four are done', () => {
    const some = readChecklist({ CONTACT_VERIFIED: ticked, DOCUMENTS_MATCH: { ...ticked, done: false } });
    expect(openItems(some)).toEqual(['DOCUMENTS_MATCH', 'DUPLICATE_CHECKED', 'GENUINE_BUSINESS']);
    const all = readChecklist({
      CONTACT_VERIFIED: ticked,
      DOCUMENTS_MATCH: ticked,
      DUPLICATE_CHECKED: ticked,
      GENUINE_BUSINESS: ticked,
    });
    expect(openItems(all)).toEqual([]);
  });

  it('treats anything that is not an object as an empty checklist', () => {
    expect(readChecklist([] as never)).toEqual({});
    expect(readChecklist('x' as never)).toEqual({});
  });
});

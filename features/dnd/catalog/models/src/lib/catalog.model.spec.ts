import { catalogLink, sameRequest, slugWords, versionLabel } from './catalog.model';

const source = { id: 's', slug: 'phb_2024', name: "Player's Handbook", name_short: 'PHB' };

describe('sameRequest', () => {
  it('treats the shown version filled into the URL as the same request', () => {
    expect(sameRequest({ slug: 'fireball' }, { slug: 'fireball', source: 'phb_2024' }, 'phb_2024')).toBe(true);
    expect(
      sameRequest({ slug: 'fireball', edition: '2014' }, { slug: 'fireball', edition: '2014', source: 'phb' }, 'phb'),
    ).toBe(true);
  });

  it('treats another source, slug or edition as a new request', () => {
    expect(sameRequest({ slug: 'fireball' }, { slug: 'fireball', source: 'phb' }, 'phb_2024')).toBe(false);
    expect(sameRequest({ slug: 'fireball', source: 'phb' }, { slug: 'fireball', source: 'phb_2024' }, 'phb_2024')).toBe(
      false,
    );
    expect(sameRequest({ slug: 'fireball' }, { slug: 'acid-splash' }, 'phb_2024')).toBe(false);
    expect(sameRequest({ slug: 'fireball' }, { slug: 'fireball', edition: '2014' }, 'phb_2024')).toBe(false);
  });
});

describe('catalogLink', () => {
  it('links to the exact version', () => {
    expect(catalogLink('spells', { slug: 'fireball', source })).toEqual({
      commands: ['/', 'dnd', 'spells', 'fireball'],
      queryParams: { source: 'phb_2024' },
    });
  });
});

describe('versionLabel', () => {
  it('names the source and edition, and says when it is UA or homebrew', () => {
    expect(versionLabel({ dnd_version_year: 2024, source })).toBe('PHB (2024)');
    expect(versionLabel({ dnd_version_year: 2014, source, is_unearthed_arcana: true, is_homebrew: true })).toBe(
      'PHB (2014) · Unearthed Arcana · Homebrew',
    );
  });
});

describe('slugWords', () => {
  it('splits on hyphens and underscores', () => {
    expect(slugWords('monk_four-elements')).toEqual(['monk', 'four', 'elements']);
    expect(slugWords('bigby-s-hand')).toEqual(['bigby', 's', 'hand']);
  });
});

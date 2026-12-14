import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { applyLinkEvent } from './dnd-vtt-links.store';
import { toLoad } from './dnd-vtt.mapping';

type Link = DndVttModels.Links.VttSceneLink;

const { linkFinished, otherEnd } = DndVttModels.Links;

const link = (id: string, farScene: string, farTile: [number, number] | null = [2, 3]): Link => ({
  id,
  players: 'shown',
  through_on_arrival: false,
  ends: [
    { side: 0, scene_id: 's1', x: 1, y: 1, description: 'Downstairs' },
    { side: 1, scene_id: farScene, x: farTile?.[0] ?? null, y: farTile?.[1] ?? null, description: 'Upstairs' },
  ],
});

describe('applyLinkEvent', () => {
  it('adds a link with an end on the scene shown, and replaces it when updated', () => {
    const added = applyLinkEvent([], 'link.added', { link: link('l1', 's2', null) }, 's1');
    expect(added).toEqual([link('l1', 's2', null)]);
    const updated = applyLinkEvent(added ?? [], 'link.updated', { link: link('l1', 's2') }, 's1');
    expect(updated).toEqual([link('l1', 's2')]);
  });

  it("keeps out a DM's events for links on other scenes", () => {
    const elsewhere: Link = { ...link('l2', 's3'), ends: link('l2', 's3').ends.map((e) => ({ ...e, scene_id: 's3' })) };
    expect(applyLinkEvent([], 'link.added', { link: elsewhere }, 's1')).toBeNull();
    expect(applyLinkEvent([elsewhere], 'link.updated', { link: elsewhere }, 's1')).toEqual([]);
  });

  it('keeps a link whose far end is on the scene shown', () => {
    expect(applyLinkEvent([], 'link.added', { link: link('l1', 's2') }, 's2')).toHaveLength(1);
  });

  it('removes by id, and ignores what it has not got and other events', () => {
    const links = [link('l1', 's2'), link('l2', 's1')];
    expect(applyLinkEvent(links, 'link.removed', { link_id: 'l1' }, 's1')).toEqual([link('l2', 's1')]);
    expect(applyLinkEvent(links, 'link.removed', { link_id: 'nope' }, 's1')).toBeNull();
    expect(applyLinkEvent(links, 'area.added', { area: {} }, 's1')).toBeNull();
  });

  it('keeps nothing with no scene shown', () => {
    expect(applyLinkEvent([link('l1', 's2')], 'link.updated', { link: link('l1', 's2') }, null)).toEqual([]);
  });
});

describe('links', () => {
  it('is finished once both ends have a tile', () => {
    expect(linkFinished(link('l1', 's2'))).toBe(true);
    expect(linkFinished(link('l1', 's2', null))).toBe(false);
    expect(otherEnd(link('l1', 's2'), 0)?.scene_id).toBe('s2');
  });

  it('comes in with the state, and none when the server leaves them out', () => {
    const state = {
      user_id: 'u1',
      role: 'dm' as const,
      seq: 1,
      scene: null,
      tokens: [],
      settings: DndVttModels.Vtt.DND_TABLE_SETTINGS_DEFAULT,
    };
    expect(toLoad({ ...state, links: [link('l1', 's2')] }).system).toMatchObject({ links: [link('l1', 's2')] });
    expect(toLoad(state).system).toMatchObject({ links: [] });
  });
});

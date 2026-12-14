import { Cell, VttContextMenu, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { floorCell, runsContain } from '@ttrpg-ui/shared/vtt/util';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/** One line of the right-click menu */
export type MenuItem = { label: string; icon: string } & ({ run: () => void } | { items: MenuItem[] });

/** What the menu's items do on the page, beyond the store */
export interface TableMenuActions {
  addStatus(tokenId: string): void;
  /** its character sheet's route, when the viewer may see it */
  sheetOf(token: VttToken<DndVttModels.Vtt.DndTokenData>): string[] | null;
  /** in a new tab, as the frame's Sheet does */
  openSheet(link: string[]): void;
  /** its details and status list, open */
  viewStatuses(tokenId: string): void;
  removeToken(tokenId: string): void;
  /** DM tools at a tab (1 tokens, 2 monsters, 3 saved markers), with the spot picked for the next one */
  openGmTab(cell: Cell, tab: number): void;
  /** the summon panel, its cursor at the spot */
  summonCreature(cell: Cell): void;
  /** DMs: a summon out of its summoner's control */
  breakFree(tokenId: string): void;
  redrawArea(areaId: string): void;
  /** a cast picked up again, on the cursor with its bar */
  editCast(area: DndVttModels.Areas.VttAreaSchema): void;
  /** asks first */
  removeArea(area: DndVttModels.Areas.VttAreaSchema): void;
  /** DMs: the scene link end on the tile, as a submenu */
  linksAt(cell: Cell): MenuItem[];
  /** "Go Upstairs" for each link the token is on that the viewer may send it through */
  passagesOf(token: VttToken<DndVttModels.Vtt.DndTokenData>): MenuItem[];
}

/** A right-click on the map: what can be done on the token there, or the empty spot, then the areas and link there */
export function tableMenuItems(
  at: VttContextMenu,
  store: InstanceType<typeof DndVttTableStore>,
  gm: boolean,
  actions: TableMenuActions,
): MenuItem[] {
  const here = floorCell(at.cell);
  const areas = store.areas().filter((area) => runsContain(area.cells, here));
  return [
    ...spotItems(at, store, gm, actions),
    ...areas.flatMap((area) => areaItem(area, store, gm, actions) ?? []),
    ...actions.linksAt(here),
  ];
}

/**
 * Areas here: a submenu per area the viewer may change (DMs any; a player their own spell areas). Shift + F10 on
 * an area in Layers opens the same.
 */
export function areaItem(
  area: DndVttModels.Areas.VttAreaSchema,
  store: InstanceType<typeof DndVttTableStore>,
  gm: boolean,
  actions: TableMenuActions,
): MenuItem | null {
  const mine = new Set(store.mine().map((c) => c.id));
  const theirs = DndVttModels.Areas.ownSpellArea(area, mine, store.userId());
  if (!gm && !theirs) return null;
  const change = (fields: DndVttModels.Areas.DndAreaFields) => () => store.updateArea(area.id, fields);
  return {
    label: `${area.name} (${DndVttModels.Areas.AREA_KINDS[area.kind].label})`,
    icon: 'texture',
    items: [
      area.active
        ? { label: 'Switch off', icon: 'toggle_off', run: change({ active: false }) }
        : { label: 'Switch on', icon: 'toggle_on', run: change({ active: true }) },
      area.shown
        ? {
            label: gm ? 'Hide from players' : 'Hide from the others',
            icon: 'visibility_off',
            run: change({ shown: false }),
          }
        : { label: gm ? 'Show to players' : 'Show to the others', icon: 'visibility', run: change({ shown: true }) },
      area.shape && area.spell_id
        ? { label: 'Edit cast', icon: 'auto_fix_high', run: () => actions.editCast(area) }
        : { label: 'Redraw', icon: 'draw', run: () => actions.redrawArea(area.id) },
      { label: 'Delete…', icon: 'delete', run: () => actions.removeArea(area) },
    ],
  };
}

/** The token at the spot, or the empty spot */
function spotItems(
  at: VttContextMenu,
  store: InstanceType<typeof DndVttTableStore>,
  gm: boolean,
  actions: TableMenuActions,
): MenuItem[] {
  const token = at.tokenId ? (store.tokens().get(at.tokenId) ?? null) : null;
  const items: MenuItem[] = [];
  if (token) {
    items.push({ label: `${token.name || 'Token'}: details`, icon: 'info', run: () => store.select(token.id) });
    items.push(...actions.passagesOf(token));
    const sheet = actions.sheetOf(token);
    if (sheet) items.push({ label: 'View sheet', icon: 'open_in_new', run: () => actions.openSheet(sheet) });
    // the server decides who may add what; a player with a character can cast on anything they see
    const canAdd = gm || token.canMove || store.mine().length > 0;
    items.push({
      label: 'Statuses',
      icon: 'auto_awesome',
      items: [
        ...(canAdd ? [{ label: 'Add status…', icon: 'add_circle', run: () => actions.addStatus(token.id) }] : []),
        { label: 'View statuses', icon: 'list', run: () => actions.viewStatuses(token.id) },
      ],
    });
    if (gm) {
      items.push(whoSeesIt(token, store));
      if (token.data.monsterId) {
        items.push({ label: 'Stat block', icon: 'menu_book', run: () => store.openStatBlockOf(token.id) });
      }
      if (token.data.controllerCharacterId && !token.data.characterId) {
        items.push({ label: 'Breaks free', icon: 'link_off', run: () => actions.breakFree(token.id) });
      }
      if (token.data.kind === 'marker') {
        // its settings, to place again in any scene (DM tools → Saved)
        const health = token.data.health;
        items.push({
          label: 'Save as marker',
          icon: 'bookmark_add',
          run: () => store.saveTokenAsMarker(token, health),
        });
      }
    }
    const joinable = !store.combatantsByToken().has(token.id) && (gm || token.canMove);
    if (store.encounter() && joinable) {
      const join =
        (roll: boolean, mode: DndVttModels.Vtt.DndRollMode = 'normal') =>
        () =>
          store.joinFight(token.id, roll, mode);
      items.push({
        label: 'Add to initiative',
        icon: 'group_add',
        items: [
          { label: 'Roll now', icon: 'casino', run: join(true) },
          { label: 'Roll with advantage', icon: 'keyboard_double_arrow_up', run: join(true, 'advantage') },
          { label: 'Roll with disadvantage', icon: 'keyboard_double_arrow_down', run: join(true, 'disadvantage') },
          { label: 'Roll later', icon: 'schedule', run: join(false) },
        ],
      });
    }
    const mine = store.mine().some((c) => c.id === token.data.controllerCharacterId);
    const dismiss = token.data.kind === 'marker' && mine && store.canSummon();
    if (gm || dismiss) {
      const label = gm ? `Remove ${token.name || 'the token'}` : `Dismiss ${token.name}`;
      items.push({ label, icon: 'delete', run: () => actions.removeToken(token.id) });
    }
    return items;
  }
  const cell = at.cell;
  const place = (character: { id: string; name: string }): MenuItem => ({
    label: `Place ${character.name} here`,
    icon: 'person_add',
    run: () => store.placeCharacterAt(character.id, cell),
  });
  if (gm) {
    for (const c of store.characters()) {
      if (!store.placed().has(c.id)) items.push(place(c));
    }
    items.push({ label: 'Place a marker here…', icon: 'add_location', run: () => actions.openGmTab(cell, 1) });
    items.push({ label: 'Place a monster here…', icon: 'pets', run: () => actions.openGmTab(cell, 2) });
    items.push({ label: 'Place a saved marker here…', icon: 'bookmarks', run: () => actions.openGmTab(cell, 3) });
    items.push({ label: 'Summon here…', icon: 'pets', run: () => actions.summonCreature(cell) });
    return items;
  }
  for (const c of store.placeable()) items.push(place(c));
  if (store.canSummon() && store.mine().length) {
    items.push({ label: 'Summon here…', icon: 'pets', run: () => actions.summonCreature(cell) });
  }
  return items;
}

/** DMs: Everyone, or for a token someone plays, only them; for one nobody plays, only the DMs */
function whoSeesIt(
  token: VttToken<DndVttModels.Vtt.DndTokenData>,
  store: InstanceType<typeof DndVttTableStore>,
): MenuItem {
  const now = DndVttModels.Vtt.visibilityOf(token);
  const played = !!(token.data.characterId || token.data.controllerCharacterId);
  const choices: { visibility: DndVttModels.Vtt.DndVisibility; label: string }[] = [
    { visibility: 'everyone', label: 'Everyone' },
    played
      ? { visibility: 'players_of_it', label: 'Only whoever plays it' }
      : { visibility: 'dms', label: 'Only the DMs' },
  ];
  return {
    label: 'Who sees it',
    icon: now === 'everyone' ? 'visibility' : 'visibility_off',
    items: choices.map(({ visibility, label }) => ({
      label,
      icon: visibility === now ? 'radio_button_checked' : 'radio_button_unchecked',
      run: () => store.setVisibility(token.id, visibility),
    })),
  };
}

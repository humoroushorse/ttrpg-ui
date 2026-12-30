import { Cell, VttContextMenu, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { floorCell, runsContain } from '@ttrpg-ui/shared/vtt/util';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

export type MenuItem = { label: string; icon: string } & ({ run: () => void } | { items: MenuItem[] });

export interface TableMenuActions {
  addStatus(tokenId: string): void;
  /** null when the viewer may not see it */
  sheetOf(token: VttToken<DndVttModels.Vtt.DndTokenData>): string[] | null;
  /** in a new tab */
  openSheet(link: string[]): void;
  viewStatuses(tokenId: string): void;
  removeToken(tokenId: string): void;
  /** tab: 1 tokens, 2 monsters, 3 saved markers; cell: where the next one goes */
  openGmTab(cell: Cell, tab: number): void;
  /** the cursor starts at cell */
  summonCreature(cell: Cell): void;
  breakFree(tokenId: string): void;
  redrawArea(areaId: string): void;
  editCast(area: DndVttModels.Areas.VttAreaSchema): void;
  /** asks first */
  removeArea(area: DndVttModels.Areas.VttAreaSchema): void;
  /** DMs only */
  linksAt(cell: Cell): MenuItem[];
  /** "Go Upstairs" */
  passagesOf(token: VttToken<DndVttModels.Vtt.DndTokenData>): MenuItem[];
}

/** the token or the empty spot first, then the areas and links there */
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

/** Shift + F10 on an area in Layers opens the same */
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
    const ownCharacter =
      token.data.kind === 'character' &&
      store.tableSettings().arrival === 'players' &&
      store.mine().some((c) => c.id === token.data.characterId);
    if (gm || dismiss || ownCharacter) {
      const label = gm || ownCharacter ? `Remove ${token.name || 'the token'}` : `Dismiss ${token.name}`;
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

import { Cell, VttContextMenu, VttToken } from '@ttrpg-ui/shared/vtt/models';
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
  /** DM tools at a tab (1 tokens, 2 monsters), with the spot picked for the next one */
  openGmTab(cell: Cell, tab: number): void;
  /** a player's tray, with the spot picked for their next summon */
  summonAt(cell: Cell): void;
}

/** A right-click on the map: what can be done on the token there, or the empty spot */
export function tableMenuItems(
  at: VttContextMenu,
  store: InstanceType<typeof DndVttTableStore>,
  gm: boolean,
  actions: TableMenuActions,
): MenuItem[] {
  const token = at.tokenId ? (store.tokens().get(at.tokenId) ?? null) : null;
  const items: MenuItem[] = [];
  if (token) {
    items.push({ label: `${token.name || 'Token'}: details`, icon: 'info', run: () => store.select(token.id) });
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
    return items;
  }
  for (const c of store.placeable()) items.push(place(c));
  if (store.canSummon() && store.mine().length) {
    items.push({ label: 'Summon here…', icon: 'pets', run: () => actions.summonAt(cell) });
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

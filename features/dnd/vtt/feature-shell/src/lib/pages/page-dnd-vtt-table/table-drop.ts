import { VttDrop } from '@ttrpg-ui/shared/vtt/models';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { TableSummons } from './table-summons';

/**
 * Something dropped on the map: a character from a tray, monsters or a saved marker from DM tools (DMs), or a
 * creature from the summon panel
 */
export function dropOnTable(
  drop: VttDrop,
  store: InstanceType<typeof DndVttTableStore>,
  gm: boolean,
  summons: TableSummons,
): void {
  let drag: DndVttModels.Vtt.DndTrayDrag;
  try {
    drag = JSON.parse(drop.payload) as DndVttModels.Vtt.DndTrayDrag;
  } catch {
    return;
  }
  if (drag?.kind === 'character' && typeof drag.characterId === 'string') {
    store.placeCharacterAt(drag.characterId, drop.cell);
  } else if (drag?.kind === 'monster' && typeof drag.monsterId === 'string' && gm) {
    store.placeMonsters({ ...drag, at: drop.cell });
  } else if (drag?.kind === 'saved' && typeof drag.savedMarkerId === 'string' && gm) {
    store.placeSavedMarker(drag.savedMarkerId, drag.count, drop.cell);
  } else if (drag?.kind === 'summon' && typeof drag.monsterId === 'string') {
    summons.place(drop.cell, drag.monsterId);
  }
}

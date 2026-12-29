import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import type { DndVttAddEffectParty } from '@ttrpg-ui/features/dnd/vtt/ui';

/** who the viewer may name as an effect's source at this table; what they give loads as the dialog opens */
export function tableParty(store: InstanceType<typeof DndVttTableStore>): DndVttAddEffectParty {
  store.loadGives();
  return {
    characters: store.characters(),
    mine: store.mine(),
    gives: store.gives,
    concentrations: store.concentrations(),
  };
}

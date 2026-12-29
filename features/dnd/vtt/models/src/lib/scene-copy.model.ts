import { VttSceneSchema } from './vtt-scene.model';

/** Which markers a copy takes: from the start layout, as they are now, or none */
export type DndCopyMarkers = 'start' | 'current' | 'none';

/** go_dnd's VttSceneCopy; left out, campaign_id is the scene's own and parent_id the top level */
export interface VttSceneCopy {
  name: string;
  campaign_id?: string;
  parent_id?: string | null;
  markers?: DndCopyMarkers;
  with_children?: boolean;
  /** the arrival zone, difficult terrain, traps and other areas */
  areas?: boolean;
  /** only within the same campaign: their casters are its characters */
  spell_areas?: boolean;
  /** the scene links with both ends in what's copied, pointing at the copies */
  links?: boolean;
}

/** The new scenes, the copy of the one asked for first */
export interface VttSceneCopyResult {
  seq: number;
  scenes: VttSceneSchema[];
}

/** A campaign a copy can go to: the caller is one of its DMs */
export interface DndCopyCampaign {
  id: string;
  name: string;
}

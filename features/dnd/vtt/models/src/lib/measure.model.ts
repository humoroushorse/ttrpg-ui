import type { VttMeasure } from '@ttrpg-ui/shared/vtt/models';
import type { DndShare } from './dice.model';
/**
 * A measure someone shows everyone on the scene (measure.shown, measure.dragged, the state's), in the client's own
 * shape (VttMeasure); null in a measure.dragged: the drag ended. A DM's comes without its warnings
 */
export interface VttSharedMeasureSchema {
  user_id: string;
  /** who drew it, as the others see them */
  name: string;
  measure: VttMeasure | null;
  /** everyone on the scene, or its owner and the DMs */
  audience?: Exclude<DndShare, 'self'>;
}

/** measure.cleared */
export interface VttMeasureClearedPayload {
  user_id: string;
}

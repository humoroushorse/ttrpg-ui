import { VttGridType } from '@ttrpg-ui/shared/vtt/models';
import { VttGridGeometry } from './geometry';
import { gridlessGrid } from './gridless';
import { squareGrid } from './square';

/** One geometry per grid type. A new type (hex) adds its entry here and to `VttGridType` */
export const VTT_GRIDS: Readonly<Record<VttGridType, VttGridGeometry>> = {
  square: squareGrid,
  none: gridlessGrid,
};

export function geometryOf(scene: { gridType: VttGridType }): VttGridGeometry {
  return VTT_GRIDS[scene.gridType];
}

import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

type Option = DndVttModels.Casts.DndCastOption;

/** A size in the VTT block: so many feet, maybe "up to", maybe with a smallest */
interface Dimension {
  feet?: number | null;
  up_to?: boolean | null;
  min?: number | null;
}
type Dimensions = Partial<
  Record<'radius' | 'length' | 'width' | 'height' | 'thickness' | 'diameter' | 'side', Dimension>
>;

/** vtt_spell.v1.schema.json's AreaOption, as far as casting reads it */
interface AreaOption {
  shape?: string;
  size?: Dimensions & { panels?: unknown; ring?: boolean | null };
  origin?: string;
  anchored_to?: string;
  excludes?: string[];
}

const ROUND = ['sphere', 'emanation', 'cylinder', 'hemisphere', 'circle'];
const ORIGINS: readonly DndVttModels.Casts.DndCastOrigin[] = ['self', 'point', 'creature', 'object'];

/** the dimension a shape is sized by: a round one's radius, a cone's or line's length, a cube's side */
function sizeOf(shape: string, size: AreaOption['size']): Dimension | null {
  if (!size) return null;
  if (ROUND.includes(shape)) {
    if (size.radius?.feet) return size.radius;
    const across = size.diameter;
    return across?.feet ? { ...across, feet: across.feet / 2, min: across.min ? across.min / 2 : null } : null;
  }
  if (shape === 'cube' || shape === 'square') return size.side ?? null;
  // a ring wall is as wide across as the spell says
  if (shape === 'wall' && size.ring) return size.diameter ?? null;
  return size.length ?? null;
}

/**
 * The ways a spell's area can be cast, from every mode's area options (Wall of Fire: a wall, or a ring), in the
 * VTT block's order. An option without a size isn't offered.
 */
export function castOptions(vtt: DndVttModels.Casts.DndCastSpellDetail['vtt'] | null | undefined): Option[] {
  const options: Option[] = [];
  for (const mode of vtt?.modes ?? []) {
    const areas = (mode['areas'] as { options?: AreaOption[] } | null | undefined)?.options ?? [];
    for (const area of areas) {
      const shape = area.shape ?? '';
      const size = sizeOf(shape, area.size);
      if (!shape || !size?.feet) continue;
      const width = shape === 'wall' ? area.size?.thickness : area.size?.width;
      const origin = ORIGINS.find((o) => o === area.origin) ?? 'point';
      options.push({
        index: options.length,
        shape,
        sizeFeet: size.feet,
        minFeet: size.min ?? 0,
        resizable: !!size.up_to,
        widthFeet: width?.feet ?? null,
        origin,
        follows: area.anchored_to === 'caster',
        excludes: (area.excludes ?? []).filter(
          (e): e is DndVttModels.Areas.DndCastExclude => e === 'caster' || e === 'chosen_creatures',
        ),
        drawable: !(shape === 'wall' && (area.size?.ring || area.size?.panels)),
        label: `${size.up_to ? 'up to ' : ''}${size.feet}-ft ${area.size?.ring ? 'ring' : shape}`,
      });
    }
  }
  return options;
}

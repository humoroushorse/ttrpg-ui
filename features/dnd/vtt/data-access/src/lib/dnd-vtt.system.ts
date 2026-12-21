import { Provider } from '@angular/core';
import {
  VTT_SYSTEM,
  VTT_TRANSPORT,
  VttBadge,
  VttPassage,
  VttSystem,
  VttToken,
  VttTone,
} from '@ttrpg-ui/shared/vtt/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTransport } from './dnd-vtt.transport';

type Data = DndVttModels.Vtt.DndTokenData;

const RING: Record<DndVttModels.Vtt.DndDisposition, VttTone> = {
  party: 'primary',
  friendly: 'info',
  neutral: 'warn',
  hostile: 'bad',
};

type Effect = DndVttModels.Vtt.VttEffectSchema;

/** A cue as a bar's fill */
const CUE_SHARE: Record<'healthy' | 'wounded' | 'bloodied' | 'down', number> = {
  healthy: 1,
  wounded: 0.75,
  bloodied: 0.4,
  down: 0,
};

export const POLARITY_TONE: Record<DndVttModels.Vtt.DndPolarity, VttTone> = {
  good: 'ok',
  bad: 'bad',
  neutral: 'neutral',
};

/** A tile per status (the same one from several sources is one); the rest are counted, a "+n" tile per polarity */
const MAX_EFFECT_TILES = 4;
const POLARITY_ORDER: Record<DndVttModels.Vtt.DndPolarity, number> = { bad: 0, good: 1, neutral: 2 };

export const DND_BADGE_GROUPS = [
  { id: 'combat', label: 'Combat' },
  { id: 'hp', label: 'Hit points' },
  { id: 'ac', label: 'Armor class' },
  { id: 'effects', label: 'Effects and conditions' },
  { id: 'spells', label: 'Spell areas it is in' },
  { id: 'sharing', label: 'Sharing a space' },
];

/** A cast area's mark: enemies red, allies green, neutral ones amber */
const CAST_TONE: Record<DndVttModels.Casts.DndCastSide, VttTone> = { enemy: 'bad', ally: 'ok', neutral: 'warn' };
const CAST_ORDER: Record<DndVttModels.Casts.DndCastSide, number> = { enemy: 0, neutral: 1, ally: 2 };

function toneOf(share: number): VttTone {
  return share > 0.5 ? 'ok' : share > 0 ? 'warn' : 'bad';
}

/** Key first, then bad, good, neutral */
export function effectOrder(effects: readonly Effect[]): Effect[] {
  return [...effects].sort(
    (a, b) => Number(!!b.key) - Number(!!a.key) || POLARITY_ORDER[a.polarity] - POLARITY_ORDER[b.polarity],
  );
}

/**
 * The statuses in effectOrder. Ordered first, so a status's first effect is its key one, or its worst
 * polarity
 */
export function tokenStatuses(effects: readonly Effect[]): DndVttModels.Effects.EffectGroup[] {
  return DndVttModels.Effects.groupEffects(effectOrder(effects));
}

function effectTile(effect: Effect): VttBadge {
  const tone = POLARITY_TONE[effect.polarity];
  const icon = effect.condition ? DndVttModels.Vtt.DND_CONDITION_ICONS[effect.condition] : undefined;
  return icon
    ? { kind: 'icon', icon, value: '', tone, group: 'effects' }
    : { kind: 'text', value: DndVttModels.Vtt.effectLabel(effect.name), tone, group: 'effects' };
}

/** HP and temporary HP bars, the AC shield, then tiles: down, concentration, effects, exhaustion */
export function healthBadges(health: DndVttModels.Vtt.VttTokenHealthSchema | null): VttBadge[] {
  if (!health) return [];
  const { DND_DOWN_ICON, DND_CONCENTRATION_ICON, DND_EXHAUSTION_ICON, DND_HIDDEN_HEALTH_ICON } = DndVttModels.Vtt;
  const badges: VttBadge[] = [];
  const { hp_current: hp, hp_max: max, hp_temp: hpTemp } = health;
  if (hp !== undefined && max) {
    badges.push({ kind: 'bar', value: hp, max, tone: toneOf(hp / max), group: 'hp' });
    if (hpTemp) badges.push({ kind: 'bar', value: Math.min(hpTemp, max), max, tone: 'info', group: 'hp' });
  } else if (health.cue === 'hidden') {
    badges.push({ kind: 'bar', value: 1, max: 1, tone: 'neutral', icon: DND_HIDDEN_HEALTH_ICON, group: 'hp' });
  } else if (health.cue) {
    const share = CUE_SHARE[health.cue];
    badges.push({ kind: 'bar', value: share, max: 1, tone: toneOf(share), group: 'hp' });
  }
  if (health.armor_class !== undefined) {
    const ac = health.armor_class;
    badges.push({ kind: 'icon', icon: 'shield', value: ac, slot: 'corner', tone: 'primary', group: 'ac' });
  }
  if (health.cue === 'down') badges.push({ kind: 'icon', icon: DND_DOWN_ICON, value: '', tone: 'bad', group: 'hp' });
  if (health.concentrating_on) {
    badges.push({ kind: 'icon', icon: DND_CONCENTRATION_ICON, value: '', tone: 'info', group: 'effects' });
  }
  const statuses = tokenStatuses(health.effects ?? []);
  for (const status of statuses.slice(0, MAX_EFFECT_TILES)) badges.push(effectTile(status.first));
  const rest = statuses.slice(MAX_EFFECT_TILES);
  for (const polarity of ['bad', 'good', 'neutral'] as const) {
    const count = rest.filter((status) => status.first.polarity === polarity).length;
    if (count) badges.push({ kind: 'text', value: `+${count}`, tone: POLARITY_TONE[polarity], group: 'effects' });
  }
  if (health.exhaustion > 0) {
    badges.push({ kind: 'icon', icon: DND_EXHAUSTION_ICON, value: health.exhaustion, tone: 'bad', group: 'effects' });
  }
  return badges;
}

export function combatBadges(combat: DndVttModels.Vtt.DndTokenCombat | null): VttBadge[] {
  if (!combat?.reactionUsed) return [];
  return [{ kind: 'icon', icon: DndVttModels.Vtt.DND_REACTION_USED_ICON, value: '', tone: 'neutral', group: 'combat' }];
}

/** One tile per side the token is on in cast areas: enemy, then neutral, then ally */
export function castBadges(casts: readonly DndVttModels.Casts.DndCastMark[] | null): VttBadge[] {
  const sides = [...new Set((casts ?? []).map((m) => m.side))].sort((a, b) => CAST_ORDER[a] - CAST_ORDER[b]);
  return sides.map((side) => ({
    kind: 'icon',
    icon: DndVttModels.Casts.DND_CAST_ICONS[side],
    value: '',
    tone: CAST_TONE[side],
    group: 'spells',
  }));
}

/** An amber tile while it shares a space with another token: not a place to end a turn */
export function sharingBadges(sharing: readonly string[] | undefined): VttBadge[] {
  if (!sharing?.length) return [];
  return [{ kind: 'icon', icon: DND_SHARING_ICON, value: '', tone: 'warn', group: 'sharing' }];
}

const DND_SHARING_ICON = 'layers';

/** "30", "1.5": whole numbers stay whole */
/** to two decimals: a ruler's 17.35 ft */
function amount(value: number): string {
  return String(Math.round(value * 100) / 100);
}

const CUE_WORDS: Record<DndVttModels.Vtt.DndHealthCue, string> = {
  healthy: 'healthy',
  wounded: 'wounded',
  bloodied: 'bloodied',
  down: 'down',
  hidden: 'health unknown',
  '': '',
};

/**
 * A ghost: invisible, and someone plays it, so the party knows where it is. An invisible monster isn't one;
 * whether players see it is "Who sees it" (a DM making it invisible hides it from them too)
 */
function isGhost(token: VttToken<Data>): boolean {
  const played = !!(token.data.characterId || token.data.controllerCharacterId);
  return played && (token.data.health?.effects ?? []).some((e) => e.condition === 'invisible');
}

/** The conditions that include Incapacitated (2024): a path may cross the space of a creature with one */
const INCAPACITATING: ReadonlySet<string> = new Set([
  'incapacitated',
  'paralyzed',
  'petrified',
  'stunned',
  'unconscious',
]);
/** A size from a footprint: Tiny 0, Medium (and Small, the same square) 2, Large 3, Huge 4, Gargantuan 5 */
const sizeOf = (sizeCells: number) => (sizeCells < 1 ? 0 : sizeCells < 2 ? 2 : Math.min(sizeCells + 1, 5));
/** A token's side: the party and its friends, or their foes; neutral ones are neither */
export const dndSide = (token: VttToken<Data>): 'ally' | 'foe' | null =>
  token.data.disposition === 'hostile' ? 'foe' : token.data.disposition === 'neutral' ? null : 'ally';
const sideOf = dndSide;

/**
 * The 2024 rules for a path past a creature: through an ally's or a neutral one's space, and an enemy's when it's
 * incapacitated (or down), Tiny, or two sizes bigger or smaller; never ending in any. A path from an empty square is
 * the party's.
 */
export function dndPassage(mover: VttToken<Data> | null, other: VttToken<Data>): VttPassage {
  const ours = mover ? sideOf(mover) : 'ally';
  const theirs = sideOf(other);
  if (!ours || !theirs || ours === theirs) return 'through';
  return enemyPassable(mover, other) ? 'through' : 'blocked';
}

/**
 * Why a path may cross an enemy, by the 2024 rules' exceptions ("two sizes bigger", "Tiny", "incapacitated",
 * "down"); null for anyone crossed simply (an ally) or not at all
 */
export function dndPassageNote(mover: VttToken<Data> | null, other: VttToken<Data>): string | null {
  const ours = mover ? sideOf(mover) : 'ally';
  const theirs = sideOf(other);
  if (!ours || !theirs || ours === theirs) return null;
  return enemyPassable(mover, other);
}

/** how far apart two sizes are, in words (sizes run Tiny to Gargantuan: at most five apart) */
const SIZE_GAPS = ['no', 'one', 'two', 'three', 'four', 'five'];

/** the exception that lets a path cross an enemy, or null when none does */
function enemyPassable(mover: VttToken<Data> | null, other: VttToken<Data>): string | null {
  const health = other.data.health;
  if (health?.cue === 'down') return 'down';
  if ((health?.effects ?? []).some((e) => !!e.condition && INCAPACITATING.has(e.condition))) return 'incapacitated';
  if (other.sizeCells < 1) return 'Tiny';
  const apart = sizeOf(other.sizeCells) - sizeOf(mover?.sizeCells ?? 1);
  if (Math.abs(apart) < 2) return null;
  return `${SIZE_GAPS[Math.abs(apart)]} sizes ${apart > 0 ? 'bigger' : 'smaller'}`;
}

/** What its ring, badges and fading show, for a screen reader: "hostile, bloodied, prone, their turn" */
export function describeToken(token: VttToken<Data>): string {
  const { disposition, health, combat } = token.data;
  return [
    disposition,
    health ? CUE_WORDS[health.cue] : '',
    ...tokenStatuses(health?.effects ?? []).map(DndVttModels.Effects.statusName),
    health?.exhaustion ? `exhaustion ${health.exhaustion}` : '',
    health?.concentrating_on ? `concentrating on ${health.concentrating_on}` : '',
    combat?.turn ? 'their turn' : '',
    combat?.reactionUsed ? 'reaction used' : '',
    ...(token.data.casts ?? []).map((m) => `in ${m.area}, ${m.side}`),
    token.data.sharing?.length ? `sharing a space with ${token.data.sharing.join(', ')}` : '',
    token.data.away ? 'away' : '',
    DndVttModels.Vtt.VISIBILITY_WORDS[DndVttModels.Vtt.visibilityOf(token)],
  ]
    .filter(Boolean)
    .join(', ');
}

/** Diagonals cost the same as straight steps (5-5-5), the 2024 and 2014 default */
export const DND_VTT_SYSTEM: VttSystem<Data> = {
  gms: 'DMs',
  // difficult terrain: a step onto it costs one more
  distance: (route, scene) =>
    (route.kind === 'steps' ? route.straight + route.diagonal + (route.difficult ?? 0) : route.length) *
    scene.gridDistance,
  label: (distance, scene) => `${amount(distance)} ${scene.gridUnits}`,
  // 5-5-5: every step a cell, twice onto difficult terrain
  stepCosts: (route, scene) =>
    route.kind === 'steps'
      ? route.cells.slice(1).map((_, i) => scene.gridDistance * (route.onDifficult?.[i] ? 2 : 1))
      : [],
  // the DMG's grid: areas start at a corner, and a square is in one within its size, every second diagonal costing two
  shapeOrigin: 'corner',
  shapeCover: 'moves',
  shapeMoves: (across, down) => Math.max(across, down) + Math.floor(Math.min(across, down) / 2),
  passage: dndPassage,
  passageNote: dndPassageNote,
  look: (token) => {
    const ring = RING[token.data.disposition];
    const ghost = isGhost(token);
    const cast = castBadges(token.data.casts);
    return {
      ring,
      // the turn's ring first; otherwise the worst side it's on in a cast area
      emphasis: token.data.combat?.turn ? ring : (cast[0]?.tone ?? null),
      badges: [
        ...combatBadges(token.data.combat),
        ...cast,
        ...sharingBadges(token.data.sharing),
        ...healthBadges(token.data.health),
      ],
      // a split party: its player is on another scene
      dim: ghost || token.data.away,
      hiddenMark: ghost || token.data.seenBy === 'players_of_it',
    };
  },
  badgeGroups: DND_BADGE_GROUPS,
  describe: describeToken,
};

export function provideDndVtt(): Provider[] {
  return [
    DndVttTransport,
    { provide: VTT_TRANSPORT, useExisting: DndVttTransport },
    { provide: VTT_SYSTEM, useValue: DND_VTT_SYSTEM },
  ];
}

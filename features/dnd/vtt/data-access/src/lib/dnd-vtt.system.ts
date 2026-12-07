import { Provider } from '@angular/core';
import { VTT_SYSTEM, VTT_TRANSPORT, VttBadge, VttSystem, VttToken, VttTone } from '@ttrpg-ui/shared/vtt/models';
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

/** The rest are counted: a "+n" tile per polarity */
const MAX_EFFECT_TILES = 4;
const POLARITY_ORDER: Record<DndVttModels.Vtt.DndPolarity, number> = { bad: 0, good: 1, neutral: 2 };

export const DND_BADGE_GROUPS = [
  { id: 'combat', label: 'Combat' },
  { id: 'hp', label: 'Hit points' },
  { id: 'ac', label: 'Armor class' },
  { id: 'effects', label: 'Effects and conditions' },
];

function toneOf(share: number): VttTone {
  return share > 0.5 ? 'ok' : share > 0 ? 'warn' : 'bad';
}

/** Key first, then bad, good, neutral */
export function effectOrder(effects: readonly Effect[]): Effect[] {
  return [...effects].sort(
    (a, b) => Number(!!b.key) - Number(!!a.key) || POLARITY_ORDER[a.polarity] - POLARITY_ORDER[b.polarity],
  );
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
  const effects = effectOrder(health.effects ?? []);
  for (const e of effects.slice(0, MAX_EFFECT_TILES)) badges.push(effectTile(e));
  const rest = effects.slice(MAX_EFFECT_TILES);
  for (const polarity of ['bad', 'good', 'neutral'] as const) {
    const count = rest.filter((e) => e.polarity === polarity).length;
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

/** "30", "1.5": whole numbers stay whole */
function amount(value: number): string {
  return String(Math.round(value * 10) / 10);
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

/** What its ring, badges and fading show, for a screen reader: "hostile, bloodied, prone, their turn" */
export function describeToken(token: VttToken<Data>): string {
  const { disposition, health, combat } = token.data;
  return [
    disposition,
    health ? CUE_WORDS[health.cue] : '',
    ...effectOrder(health?.effects ?? []).map((e) => e.name),
    health?.exhaustion ? `exhaustion ${health.exhaustion}` : '',
    health?.concentrating_on ? `concentrating on ${health.concentrating_on}` : '',
    combat?.turn ? 'their turn' : '',
    combat?.reactionUsed ? 'reaction used' : '',
    DndVttModels.Vtt.VISIBILITY_WORDS[DndVttModels.Vtt.visibilityOf(token)],
  ]
    .filter(Boolean)
    .join(', ');
}

/** Diagonals cost the same as straight steps (5-5-5), the 2024 and 2014 default */
export const DND_VTT_SYSTEM: VttSystem<Data> = {
  distance: (route, scene) =>
    (route.kind === 'steps' ? route.straight + route.diagonal : route.length) * scene.gridDistance,
  label: (distance, scene) => `${amount(distance)} ${scene.gridUnits}`,
  look: (token) => {
    const ring = RING[token.data.disposition];
    const ghost = isGhost(token);
    return {
      ring,
      emphasis: token.data.combat?.turn ? ring : null,
      badges: [...combatBadges(token.data.combat), ...healthBadges(token.data.health)],
      dim: ghost,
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

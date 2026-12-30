import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';

type Sheet = DndCharacterModels.Sheet.CharacterSheet;
type Situation = DndCharacterModels.Situation.RollSituation;
type Term = DndCampaignModels.Log.LogDiceTerm;
type Mode = DndCampaignModels.Log.RollMode;
type Request = Omit<DndCampaignModels.Log.SheetRollRequest, 'mode' | 'character_id'>;

/** A sheet roll made offline: the request, the Next roll mode, the Use and Skip picks, and a damage roll's critical */
export interface OfflineAsk {
  request: Request;
  mode: Mode;
  use: readonly string[];
  skip: readonly string[];
  /** damage after a natural 20: its dice twice */
  critical?: boolean;
}

/** A roll built from the stored sheet and situation, not rolled yet */
export interface OfflineBuilt {
  /** dice: the dice line's own */
  kind: DndCampaignModels.Log.SheetRollKind | 'dice';
  purpose: string;
  terms: Term[];
  mode: Mode;
  reasons: string[];
  /** an attack's: the damage its card offers */
  damage?: { key: string; attack: string; versatile: boolean };
  /** a save that fails without a roll, and why (Paralyzed) */
  autoFail?: string;
}

const ability = (code: string | undefined): string =>
  DndCharacterModels.Sheet.ABILITIES.find((a) => a.code === code)?.name ?? 'Ability';
const skillName = (code: string | undefined): string =>
  DndCharacterModels.Sheet.SKILLS.find((s) => s.code === code)?.name ?? 'Skill';
const d20 = (): Term => ({ sign: 1, count: 1, sides: 20 });
const number = (value: number, label: string): Term[] =>
  value ? [{ sign: value < 0 ? -1 : 1, value: Math.abs(value), label }] : [];

/** rolls stored before keys have the name */
const findAttack = (sheet: Sheet, ref: string | undefined): DndCharacterModels.Sheet.Attack | undefined =>
  sheet.attacks.find((a) => a.key === ref) ?? sheet.attacks.find((a) => a.name === ref);
/** what the situation's `on` names for the roll (go_dnd sheetroll.targets) */
function targets(sheet: Sheet, request: Request): string[] {
  switch (request.kind) {
    case 'attack': {
      const attack = findAttack(sheet, request.attack);
      return attack ? ['attack', `attack:${attack.kind}`] : ['attack'];
    }
    case 'damage':
      return ['damage'];
    case 'save':
      return ['saving_throw', `saving_throw:${request.ability}`];
    case 'check':
      return ['ability_check', `ability_check:${request.ability}`];
    case 'skill': {
      const skill = request.skill ? sheet.skills[request.skill as DndCharacterModels.Sheet.SkillCode] : undefined;
      return ['ability_check', `ability_check:${skill?.ability}`, `ability_check:${request.skill}`];
    }
    case 'initiative':
      return ['initiative', 'ability_check', 'ability_check:dex'];
  }
  return [];
}

/** "1d8+3 Slashing": the dice and what's added; null when it doesn't read */
function damageDice(text: string | undefined): { count: number; sides: number; bonus: number } | null {
  const match = /(\d+)d(\d+)\s*(?:([+-])\s*(\d+))?/.exec(text ?? '');
  if (!match) return null;
  const bonus = match[4] ? Number(match[4]) * (match[3] === '-' ? -1 : 1) : 0;
  return { count: Number(match[1]), sides: Number(match[2]), bonus };
}

/** the roll from the sheet alone */
function base(sheet: Sheet, ask: OfflineAsk): OfflineBuilt | null {
  const request = ask.request;
  const attack = findAttack(sheet, request.attack);
  const built = (purpose: string, value: number): OfflineBuilt => ({
    kind: request.kind,
    purpose,
    terms: [d20(), ...number(value, 'Bonus')],
    mode: 'normal',
    reasons: [],
  });
  switch (request.kind) {
    case 'attack':
      if (!attack) return null;
      return {
        ...built(`${attack.name} attack`, attack.bonus.value),
        damage: { key: attack.key, attack: attack.name, versatile: !!attack.versatile },
      };
    case 'damage': {
      const dice = damageDice(request.grip === 'two_handed' && attack?.versatile ? attack.versatile : attack?.damage);
      if (!attack || !dice) return null;
      const count = ask.critical ? dice.count * 2 : dice.count;
      const picked = request.damage_type;
      const roll = attack.damage_roll;
      const type = picked && roll?.types?.includes(picked) ? picked : roll?.type;
      const terms: Term[] = [{ sign: 1, count, sides: dice.sides }, ...number(dice.bonus, 'Bonus')];
      return {
        kind: 'damage',
        purpose: `${attack.name} damage`,
        terms: type ? terms.map((term) => ({ ...term, damage_type: type })) : terms,
        mode: 'normal',
        reasons: [],
      };
    }
    case 'save':
      return built(`${ability(request.ability)} save`, sheet.saving_throws[request.ability ?? 'str']?.value ?? 0);
    case 'check':
      return built(`${ability(request.ability)} check`, sheet.abilities[request.ability ?? 'str']?.modifier ?? 0);
    case 'skill': {
      const skill = sheet.skills[request.skill as DndCharacterModels.Sheet.SkillCode];
      return skill ? built(`${skillName(request.skill)} check`, skill.value) : null;
    }
    case 'initiative':
      return built('Initiative', sheet.initiative.value);
  }
  return null;
}

/**
 * A sheet roll offline, from the stored sheet and roll situation (go_dnd sheetroll.Build, as far as the stored
 * situation goes): the bonuses that apply (once-only ones aren't offered: an offline roll can't spend them), the
 * modes (conditions', exhaustion's, a save that fails outright), and Next roll. Null for a roll the stored sheet
 * can't build.
 */
export function buildOfflineRoll(sheet: Sheet, situation: Situation | null, ask: OfflineAsk): OfflineBuilt | null {
  const out = base(sheet, ask);
  if (!out) return null;
  const to = targets(sheet, ask.request);
  const applies = (on: readonly string[]): boolean => on.some((o) => to.includes(o));
  const skipped = (key: string, skippable: boolean): boolean => skippable && ask.skip.includes(key);
  const damage = ask.request.kind === 'damage';
  for (const bonus of situation?.bonuses ?? []) {
    if (!applies(bonus.on) || bonus.once || skipped(bonus.key, bonus.skippable)) continue;
    if (bonus.apply === 'offered' && !ask.use.includes(bonus.key)) continue;
    const die = /^(-?)(\d*)d(\d+)$/.exec(bonus.die ?? '');
    if (die) {
      const count = Number(die[2] || 1) * (damage && ask.critical ? 2 : 1);
      out.terms.push({ sign: die[1] ? -1 : 1, count, sides: Number(die[3]), label: bonus.label });
    } else if (bonus.amount) {
      out.terms.push(...number(bonus.amount, bonus.label));
    }
  }
  if (damage) return out;
  let advantage = ask.mode === 'advantage';
  let disadvantage = ask.mode === 'disadvantage';
  for (const mode of situation?.modes ?? []) {
    if (!applies(mode.on) || skipped(mode.key, mode.skippable)) continue;
    if (mode.offered && !ask.use.includes(mode.key)) continue;
    if (mode.mode === 'fail') {
      out.autoFail = mode.label;
      continue;
    }
    if (mode.mode === 'advantage') advantage = true;
    else disadvantage = true;
    out.reasons.push(`${mode.mode === 'advantage' ? 'Advantage' : 'Disadvantage'}: ${mode.label}`);
  }
  // both cancel out
  out.mode = advantage === disadvantage ? 'normal' : advantage ? 'advantage' : 'disadvantage';
  return out;
}

/** The dice line's roll offline: @STR to @CHA and @PB from the stored sheet; null for a reference it doesn't have */
export function offlineDice(terms: readonly Term[], sheet: Sheet): OfflineBuilt | null {
  const resolved: Term[] = [];
  for (const term of terms) {
    if (!term.ref) {
      resolved.push({ ...term });
      continue;
    }
    const code = term.ref.toLowerCase() as DndCharacterModels.Characters.AbilityCode;
    const value = term.ref === 'PB' ? sheet.proficiency_bonus.value : sheet.abilities[code]?.modifier;
    if (value === undefined) return null;
    resolved.push({ sign: term.sign, value, label: term.label ?? term.ref });
  }
  return { kind: 'dice', purpose: '', terms: resolved, mode: 'normal', reasons: [] };
}

/** The built roll rolled: each die (two d20s, one kept, with advantage or disadvantage), and the total */
export function rollOffline(built: OfflineBuilt, die: (sides: number) => number): { terms: Term[]; total: number } {
  let total = 0;
  let twice = built.mode !== 'normal';
  const terms = built.terms.map((term): Term => {
    if (!term.sides) {
      total += term.sign * (term.value ?? 0);
      return term;
    }
    const rolls = Array.from({ length: term.count ?? 1 }, () => die(term.sides ?? 20));
    if (twice && term.sides === 20 && term.count === 1) {
      twice = false;
      rolls.push(die(20));
      const kept = built.mode === 'advantage' ? (rolls[1] > rolls[0] ? 1 : 0) : rolls[1] < rolls[0] ? 1 : 0;
      total += term.sign * rolls[kept];
      return { ...term, rolls, kept, dropped: [1 - kept], label: term.label ?? built.mode };
    }
    if (term.keep && term.keep_count && term.keep_count < rolls.length) {
      // the highest (kh) or lowest (kl) keep_count; a tie keeps the earlier die
      const order = rolls
        .map((_, i) => i)
        .sort((a, b) => (term.keep === 'kh' ? rolls[b] - rolls[a] : rolls[a] - rolls[b]));
      const dropped = order.slice(term.keep_count).sort((a, b) => a - b);
      total += term.sign * rolls.reduce((sum, n, i) => (dropped.includes(i) ? sum : sum + n), 0);
      return { ...term, rolls, dropped };
    }
    total += term.sign * rolls.reduce((sum, n) => sum + n, 0);
    return { ...term, rolls };
  });
  // damage is never below 0
  return { terms, total: built.kind === 'damage' ? Math.max(total, 0) : total };
}

/**
 * An offline roll as its log card shows it (never sent): origin offline, and when the copy it was built from was
 * loaded (offline_as_of)
 */
export function offlineEntry(
  characterId: string,
  speaker: string,
  built: OfflineBuilt,
  rolled: { terms: Term[]; total: number },
  asOf: number,
  request: Request,
): DndCampaignModels.Log.CampaignLogEntry {
  const id = crypto.randomUUID();
  const breakdown = rolled.terms
    .map((t) => (t.sides ? `${t.count}d${t.sides} (${(t.rolls ?? []).join(', ')})` : `${t.value ?? 0}`))
    .join(' + ');
  const failed = built.autoFail
    ? { outcome: 'failed' as const, auto_fail: built.autoFail, terms: [], total: 0 }
    : { terms: rolled.terms, total: rolled.total };
  return {
    id,
    campaign_id: null,
    kind: 'rolls',
    encounter_id: null,
    audience: 'self',
    recipients: [],
    character_id: characterId,
    user_id: null,
    speaker,
    body: built.autoFail
      ? `${built.purpose}: fails automatically (${built.autoFail})`
      : `${built.purpose || 'Manual roll'}: rolled offline ${breakdown} = ${rolled.total}`,
    payload: {
      source: built.kind === 'dice' ? 'dice' : 'sheet',
      ...(built.kind === 'dice' ? {} : { kind: built.kind }),
      purpose: built.purpose,
      mode: built.mode,
      ...failed,
      origin: 'offline',
      offline_as_of: new Date(asOf).toISOString(),
      sheet: { character_id: characterId, ...(request.attack ? { attack: request.attack } : {}) },
      ...(built.damage ? { damage: built.damage } : {}),
      ...(built.reasons.length ? { mode_reasons: built.reasons } : {}),
    },
    edited_at: null,
    created_at: new Date().toISOString(),
  };
}

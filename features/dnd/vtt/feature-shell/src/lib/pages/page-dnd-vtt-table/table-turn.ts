import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { debounceTime, Subject, switchMap } from 'rxjs';
import { VttSharedMeasure, VttToken } from '@ttrpg-ui/shared/vtt/models';
import { VttSettingsService } from '@ttrpg-ui/shared/vtt/data-access';
import { VttPanelToggle } from '@ttrpg-ui/shared/vtt/ui';
import { DndVttTableStore, DndVttTransport } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import {
  DndActiveSpellGroup,
  DndSlotsInHand,
  DndVttActionPick,
  DndVttActionsService,
  DndVttCastChoice,
  DndVttCastService,
} from '@ttrpg-ui/features/dnd/vtt/ui';
import { TableCasts } from './table-casts';

type Token = VttToken<DndVttModels.Vtt.DndTokenData>;
type Spell = DndVttModels.Spells.VttSpellEntrySchema;
type ActiveSpell = DndVttModels.Spells.VttActiveSpellSchema;

const NO_LEFT: ReadonlyMap<string, number> = new Map();
/** the active spells panel's id, among the page's panels */
export const ACTIVE_SPELLS = 'active-spells';
const EDIT_KEYS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

/**
 * The page's casting and turn (docs/vtt/lld-dnd.md, "Actions and movement on a turn"): a character's Action, Bonus
 * action and Reaction lists, the cast dialog and where the cast goes, the active spells panel, the movement a drag is
 * counted against, players' asks to move further shown to the DMs as paths, and Ctrl/Cmd+Z for the last move
 */
@Injectable()
export class TableTurn {
  private readonly store = inject(DndVttTableStore);
  private readonly transport = inject(DndVttTransport);
  private readonly tableCasts = inject(TableCasts);
  private readonly actionsDialog = inject(DndVttActionsService);
  private readonly castDialog = inject(DndVttCastService);
  private readonly everyName = new Subject<string>();
  private readonly everyFound = signal<Spell[]>([]);
  private readonly settings = inject(VttSettingsService);
  private readonly gm = computed(() => this.store.role() === 'gm');
  /** closed until asked for */
  readonly panelOpen = computed(() => this.settings.openPanels().includes(ACTIVE_SPELLS));
  /** the toolbar's show/hide button for it, while there are spells to show */
  readonly panelToggles = computed<VttPanelToggle[]>(() =>
    this.store.activeSpells().length || this.panelOpen()
      ? [{ id: ACTIVE_SPELLS, label: 'Active spells', icon: 'auto_awesome', shown: this.panelOpen() }]
      : [],
  );

  /** Every spell's entries, starred as the character's lists have them */
  private readonly every = computed(() => {
    const starred = new Set((this.store.characterActions()?.spells ?? []).filter((s) => s.favorite).map((s) => s.key));
    return this.everyFound().map((s) => (starred.has(s.key) ? { ...s, favorite: true } : s));
  });

  /** by token: the movement left of whoever's turn it is, for a drag the viewer makes of it */
  readonly movementLeft = computed<ReadonlyMap<string, number>>(() => {
    const fight = this.store.encounter();
    const turn = fight?.combatants.find((c) => c.id === fight.turn_combatant_id);
    if (!fight?.round || !turn?.can_act || turn.speed === undefined) return NO_LEFT;
    return new Map([[turn.token_id, turn.speed + (turn.movement_extra ?? 0) - (turn.movement_used ?? 0)]]);
  });

  /** the scene's shared measures, and for DMs the paths players asked to take */
  readonly measures = computed<readonly VttSharedMeasure[]>(() => {
    const asks = this.store.moveRequests().flatMap((ask): VttSharedMeasure[] => {
      const token = this.store.tokens().get(ask.token_id);
      if (!token) return [];
      const via = (ask.path ?? []).map(([x, y]) => ({ x, y }));
      const to = { x: ask.x, y: ask.y };
      const name = `${token.name || 'A token'} asks: ${ask.feet - ask.left} ft past its speed`;
      const base = { userId: `ask:${ask.request_id}`, name, from: via[0] ?? token.cell, to };
      return [
        via.length
          ? { ...base, kind: 'path' as const, via, size: token.sizeCells }
          : { ...base, kind: 'squares' as const },
      ];
    });
    return asks.length ? [...this.store.measures(), ...asks] : this.store.measures();
  });

  readonly waiting = computed(() =>
    this.store.waitingSpells().map((spell) => ({ spell, caster: this.nameOf(spell.character_id) })),
  );

  /** a player's by character; DMs' by player, then character */
  readonly spellGroups = computed<DndActiveSpellGroup[]>(() => {
    const going = this.store.activeSpells().filter((s) => s.placement !== 'waiting');
    const characters = new Map(this.store.characters().map((c) => [c.id, c]));
    const groups = new Map<string, { label: string; spells: { spell: ActiveSpell; caster: string }[] }>();
    for (const spell of going) {
      const owner = characters.get(spell.character_id);
      const id = this.gm() ? (owner?.owner_id ?? spell.character_id) : spell.character_id;
      const label = this.gm() ? (owner?.owner_username ?? 'A player') : this.nameOf(spell.character_id);
      const group = groups.get(id) ?? { label, spells: [] };
      group.spells.push({ spell, caster: this.nameOf(spell.character_id) });
      groups.set(id, group);
    }
    return [...groups].map(([id, group]) => ({ id, ...group }));
  });

  constructor() {
    const searching = this.everyName
      .pipe(
        debounceTime(250),
        switchMap((name) => this.transport.everySpells(name, this.store.characterActions()?.edition ?? 2024)),
      )
      .subscribe({ next: (found) => this.everyFound.set(found), error: () => this.everyFound.set([]) });
    inject(DestroyRef).onDestroy(() => searching.unsubscribe());
    // a DM's Place from a snackbar, or the panel's: the cast tool on the waiting spell
    effect(() => {
      const id = this.store.spellToPlace();
      if (!id) return;
      untracked(() => {
        this.store.spellPlaced();
        this.place(id);
      });
    });
  }

  /** A character's or a marker's Action, Bonus action or Reaction list; what's picked is taken or cast */
  openList(token: Token, uses: DndVttModels.Spells.DndTurnUse): void {
    const characterId = token.data.characterId;
    const target: DndVttModels.Vtt.DndPlayTarget = characterId ? { character_id: characterId } : { token_id: token.id };
    this.store.loadActions(target);
    this.actionsDialog
      .open({
        characterName: token.name || (characterId ? this.nameOf(characterId) : 'The marker'),
        uses,
        gm: this.gm(),
        lists: this.store.characterActions,
        loading: this.store.actionsLoading,
        everySpells: this.every,
        searchEvery: (name) => this.everyName.next(name),
        star: characterId ? (key, favorite) => this.store.setFavorite(key, favorite) : null,
        spells: !!characterId,
      })
      .subscribe((pick) => {
        if (pick?.kind === 'action') {
          const { code, uses: takes, kind, key } = pick.entry;
          this.store.takeAction(target, code, takes, kind === 'standard' ? undefined : key);
        } else if (pick && characterId) this.picked(token, characterId, uses, pick);
      });
  }

  /** Put a waiting cast on the map, from its caster's token here when it has one */
  place(activeSpellId: string): void {
    const spell = this.store.activeSpells().find((s) => s.id === activeSpellId);
    if (!spell?.spell_id) return;
    this.tableCasts.startFor(spell.spell_id, this.tokenOf(spell.character_id)?.id ?? null, {
      kind: 'place',
      activeSpellId,
    });
  }

  /** Ctrl/Cmd+Z, outside a field: the viewer's last move goes back */
  onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z' || event.shiftKey) return;
    if (target && (EDIT_KEYS.has(target.tagName) || target.isContentEditable)) return;
    event.preventDefault();
    this.store.undoMove();
  }

  private picked(
    token: Token,
    characterId: string,
    uses: DndVttModels.Spells.DndTurnUse,
    pick: DndVttActionPick,
  ): void {
    if (pick.kind === 'action') return;
    const spell = pick.entry;
    const canDraw = this.gm() || this.store.tableSettings().spell_areas === 'players';
    if (spell.level === 0) {
      this.cast(token, characterId, spell, uses, { level: 0, slot: 'none', map: this.mapOf(spell, canDraw) });
      return;
    }
    this.castDialog
      .open({
        spell,
        characterName: token.name || this.nameOf(characterId),
        hand: this.handOf(characterId),
        withoutSlot: this.gm() || this.store.tableSettings().cast_without_slot === 'players',
        canDraw,
      })
      .subscribe((choice) => choice && this.cast(token, characterId, spell, uses, choice));
  }

  private cast(
    token: Token,
    characterId: string,
    spell: Spell,
    uses: DndVttModels.Spells.DndTurnUse,
    choice: DndVttCastChoice,
  ): void {
    const cast: DndVttModels.Spells.DndSpellCast = {
      character_id: characterId,
      spell_id: spell.spell_id,
      level: choice.level,
      slot: choice.slot,
      concentration: spell.concentration,
      ...(spell.duration ? { duration_amount: spell.duration.amount, duration_unit: spell.duration.unit } : {}),
      // one that takes longer takes no action of the turn
      ...(spell.uses === 'longer' ? {} : { uses }),
    };
    if (choice.map === 'now') this.tableCasts.startFor(spell.spell_id, token.id, { kind: 'cast', cast });
    else this.store.castSpell(choice.map === 'waiting' ? { ...cast, waiting: true } : cast);
  }

  private mapOf(spell: Spell, canDraw: boolean): DndVttCastChoice['map'] {
    if (!spell.area_shapes.length) return 'none';
    return canDraw ? 'now' : 'waiting';
  }

  /** the character's slots from its card (the frame's character), else none known */
  private handOf(characterId: string): DndSlotsInHand {
    const card = this.store.card();
    const mine = card?.character_id === characterId ? card : null;
    return {
      slots: mine?.stats?.slots ?? [],
      used: mine?.health.slots_used ?? [],
      pactSlots: mine?.stats?.pact_slots ?? 0,
      pactSlotLevel: mine?.stats?.pact_slot_level ?? 0,
      pactUsed: mine?.health.pact_slots_used ?? 0,
    };
  }

  private tokenOf(characterId: string): Token | undefined {
    for (const t of this.store.tokens().values()) if (t.data.characterId === characterId) return t;
    return undefined;
  }

  private nameOf(characterId: string): string {
    return (
      this.store.characters().find((c) => c.id === characterId)?.name ??
      this.tokenOf(characterId)?.name ??
      'A character'
    );
  }
}

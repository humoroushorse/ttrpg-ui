import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';

type Situation = DndCharacterModels.Situation.RollSituation;
type AlwaysOnSwitch = DndCharacterModels.Situation.AlwaysOnSwitch;

/** one line of the strip: a bonus, a condition's mode, or exhaustion */
interface SituationRow {
  key: string;
  label: string;
  /** what it does: "+1d4 to attacks and saves" */
  does: string;
  harmful: boolean;
  /** Use on next roll */
  offered: boolean;
  skippable: boolean;
  /** End takes it off */
  effectId: string | null;
}

const { bonusText, modeText, exhaustionText } = DndCharacterModels.Situation;

/**
 * "Affecting your rolls": what changes the character's next rolls (Bless, Bane, Poisoned, exhaustion), each with
 * what it does, and the viewer's choices for the next roll (Skip next roll, Use on next roll), which reset after it.
 * End takes an effect off. Above it, Always on: a switch per at-will cantrip of the character's (Guidance), on for
 * every roll until switched off, shown only there. The state comes in; the page sends the changes.
 */
@Component({
  selector: 'lib-dnd-roll-situation',
  imports: [MatButtonModule, MatSlideToggleModule],
  templateUrl: './dnd-roll-situation.component.html',
  styleUrl: './dnd-roll-situation.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndRollSituationComponent {
  readonly situation = input.required<Situation>();
  /** keys used and skipped on the next roll */
  readonly used = input<ReadonlySet<string>>(new Set());
  readonly skipped = input<ReadonlySet<string>>(new Set());
  /** the viewer may put effects on and take them off (Always on, End) */
  readonly canEnd = input(false);
  readonly busy = input(false);
  readonly useToggle = output<string>();
  readonly skipToggle = output<string>();
  readonly effectEnd = output<{ effectId: string; label: string }>();
  readonly alwaysOnChange = output<{ switch: AlwaysOnSwitch; on: boolean }>();
  protected readonly switches = computed(() => (this.canEnd() ? (this.situation().always_on ?? []) : []));
  /** what each switch does while on: its bonus ("+1d4 to checks"), or that it changes the attacks (True Strike) */
  protected readonly switchText = computed(() => {
    const bonuses = this.situation().bonuses;
    return new Map(
      this.switches().map((s) => {
        const bonus = bonuses.find((b) => b.key === `always:${s.spell_id}`);
        return [s.spell_id, bonus ? bonusText(bonus) : 'changes your weapon attacks'] as const;
      }),
    );
  });
  /** a switch is on: "nothing" would be wrong */
  protected readonly anyOn = computed(() => this.switches().some((s) => s.on));

  protected readonly rows = computed<SituationRow[]>(() => {
    const s = this.situation();
    // what's always on shows as its switch, to whoever may switch it
    const bonuses = s.bonuses
      .filter((b) => !b.kept || !this.canEnd())
      .map((b) => ({
        key: b.key,
        label: b.label,
        does: bonusText(b),
        harmful: b.harmful,
        offered: b.apply === 'offered',
        skippable: b.skippable && b.apply !== 'offered',
        effectId: b.effect_id ?? null,
      }));
    const modes = s.modes.map((m) => ({
      key: m.key,
      label: m.label,
      does: modeText(m),
      harmful: m.harmful,
      offered: !!m.offered,
      skippable: m.skippable && !m.offered,
      effectId: null,
    }));
    const exhaustion: SituationRow[] = s.exhaustion
      ? [
          {
            key: 'exhaustion',
            label: `Exhaustion ${s.exhaustion}`,
            does: exhaustionText(s.exhaustion, s.edition),
            harmful: true,
            offered: false,
            skippable: s.exhaustion_skippable,
            effectId: null,
          },
        ]
      : [];
    return [...bonuses, ...modes, ...exhaustion];
  });
}

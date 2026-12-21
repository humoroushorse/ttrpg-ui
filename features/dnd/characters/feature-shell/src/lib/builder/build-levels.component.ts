import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal } from '@angular/core';
import { TitleCasePipe } from '@angular/common';
import { applyWhen, form, FormField, max, required, submit } from '@angular/forms/signals';
import { switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { SharedFormRules, SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndCharacterModels } from '@ttrpg-ui/features/dnd/characters/models';
import { DndCharacterBuildStore } from '@ttrpg-ui/features/dnd/characters/data-access';
import { DndSheetStatComponent } from '@ttrpg-ui/features/dnd/characters/ui';

type Level = DndCharacterModels.Characters.CharacterLevel;
type HpMethod = DndCharacterModels.Characters.HpMethod;

const HP_METHODS: HpMethod[] = ['average', 'rolled', 'manual'];

/** The preview label for planning level `level`, so the button knows its own preview */
const planLabel = (level: number, className: string): string => `level ${level} (${className})`;

/**
 * The planned levels: the current level, each level's hit points (average, rolled or manual; level 1
 * is the die's maximum) and what it gains, planning the next level and removing the top one. The
 * HP numbers are the sheet's.
 */
@Component({
  selector: 'lib-dnd-build-levels',
  imports: [
    FormField,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatTooltipModule,
    MatInputModule,
    MatSelectModule,
    DndSheetStatComponent,
    TitleCasePipe,
  ],
  templateUrl: './build-levels.component.html',
  styleUrl: './build-levels.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndBuildLevelsComponent {
  protected readonly build = inject(DndCharacterBuildStore);

  // the drafts last until the next save lands, so a saving row doesn't flick back to its old value

  /** A method picked but not saved yet (manual, waiting for its value), by level */
  private readonly draftMethod = linkedSignal<number | undefined, Record<number, HpMethod>>({
    source: () => this.build.character()?.version,
    computation: () => ({}),
  });

  /** Manual values, by level: the server's for its manual levels, and what's typed or picked here */
  private readonly manualValues = linkedSignal<number | undefined, Record<number, number | null>>({
    source: () => this.build.character()?.version,
    computation: () => {
      const values: Record<number, number | null> = {};
      for (const level of this.build.character()?.levels ?? []) {
        if (level.hp_method === 'manual') values[level.level] = level.hp_value;
      }
      return values;
    },
  });

  /** The levels whose HP is manual now: the server's, or picked and not saved */
  private readonly manualLevels = computed(() => {
    const drafts = this.draftMethod();
    return (this.build.character()?.levels ?? [])
      .filter((level) => (drafts[level.level] ?? level.hp_method) === 'manual')
      .map((level) => level.level);
  });

  /**
   * Every level's manual value has a field from the start, so a level switched to manual later is
   * validated too; only manual levels are. A whole number from 1 to the hit die.
   */
  protected readonly manualForm = form(this.manualValues, (values) => {
    // form() runs this in the constructor, before later fields exist: read them only inside rules
    for (let level = 2; level <= 20; level++) {
      applyWhen(
        values[level],
        () => this.manualLevels().includes(level),
        (path) => {
          required(path);
          SharedFormRules.wholeNumber(path, { min: 1 });
          max(path, () => this.die() || undefined);
        },
      );
    }
  });

  private readonly className = computed(() => this.build.character()?.levels[0]?.class.name ?? '');

  /** The class's hit die, from the sheet's hit dice ("4d6") */
  protected readonly die = computed(
    () => Number(/d(\d+)/.exec(this.build.sheet()?.hit_points.hit_dice ?? '')?.[1]) || 0,
  );

  private readonly ruleMethods = computed(() => this.build.character()?.rules.hp_methods ?? HP_METHODS);

  /** Level -> its hit die's part of max HP, from the sheet's breakdown ("Level 3 (average d6)") */
  private readonly hpByLevel = computed(() => {
    const byLevel = new Map<number, number>();
    for (const contribution of this.build.sheet()?.hit_points.max.contributions ?? []) {
      const level = /^Level (\d+) /.exec(contribution.source)?.[1];
      if (level) byLevel.set(Number(level), contribution.value);
    }
    return byLevel;
  });

  protected readonly currentLevelOptions = computed(() => {
    const character = this.build.character();
    const top = Math.max(this.build.topLevel(), character?.current_level ?? 1);
    return Array.from({ length: top }, (_, index) => index + 1);
  });

  /** The level to plan next, if there is one */
  protected readonly nextLevel = computed(() => {
    const top = this.build.topLevel();
    return top > 0 && top < 20 ? top + 1 : null;
  });

  /** Whether the preview showing is this card's plan for the next level */
  protected readonly planning = computed(() => {
    const level = this.nextLevel();
    return !!level && this.build.previewLabel() === planLabel(level, this.className());
  });

  protected hpValue(level: number): number | undefined {
    return this.hpByLevel().get(level);
  }

  protected method(level: Level): HpMethod {
    return this.draftMethod()[level.level] ?? level.hp_method;
  }

  /** The rules' methods, plus the level's own if the rules have changed since */
  protected methodsFor(level: Level): HpMethod[] {
    const allowed = this.ruleMethods();
    return HP_METHODS.filter((method) => allowed.includes(method) || method === level.hp_method);
  }

  protected manualChanged(level: Level): boolean {
    return (
      level.hp_method !== 'manual' ||
      (level.level in this.manualValues() && this.manualValues()[level.level] !== level.hp_value)
    );
  }

  protected rollsText(level: Level): string {
    const rolls = level.hp_rolls ?? [];
    const last = rolls.at(-1);
    if (!last) return '';
    return rolls.length === 1
      ? `rolled on a d${last.die}`
      : `rolled ${rolls.length} times on a d${last.die}; the last counts`;
  }

  /** What the sheet gains at a level: its features */
  protected gains(level: number): string {
    return (this.build.sheet()?.features ?? [])
      .filter((feature) => feature.level === level)
      .map((feature) => feature.name)
      .join(', ');
  }

  /** The picks a level asks for that aren't made yet */
  protected openAt(level: number): number {
    return (this.build.sheet()?.choice_points ?? []).filter(
      (point) => point.level === level && point.chosen < point.count,
    ).length;
  }

  protected onCurrentLevel(level: number): void {
    this.build.write({ run: (api, id, version) => api.patch(id, { current_level: level }, version) });
  }

  protected onMethod(level: Level, method: HpMethod): void {
    this.clearDrafts(level);
    if (method === level.hp_method) return;
    if (method === 'manual') {
      this.draftMethod.update((drafts) => ({ ...drafts, [level.level]: 'manual' }));
      const start = level.hp_method === 'manual' ? level.hp_value : (this.hpValue(level.level) ?? null);
      this.manualValues.update((values) => ({ ...values, [level.level]: start }));
      this.manualForm[level.level]?.().reset();
    } else if (method === 'rolled') {
      this.onRoll(level);
    } else {
      this.build.write({
        run: (api, id, version) => api.setLevel(id, level.level, { hp_method: 'average' }, version),
      });
    }
  }

  /** The row's own Save: only this level's field has to be valid */
  protected onSaveManual(level: Level): void {
    const field = this.manualForm[level.level];
    if (!field) return;
    void submit(field, {
      action: async () => {
        const value = this.manualValues()[level.level];
        if (value === null) return;
        this.build.write({
          run: (api, id, version) => api.setLevel(id, level.level, { hp_method: 'manual', hp_value: value }, version),
        });
      },
      onInvalid: SharedFormSubmit.focusFirstInvalid,
    });
  }

  protected onCancelManual(level: Level): void {
    this.clearDrafts(level);
  }

  protected onRoll(level: Level): void {
    this.build.write({ run: (api, id, version) => api.rollLevelHp(id, level.level, version) });
  }

  /** Plans the next level with the class every level has; its HP method is the rules' default */
  protected onPlan(level: number): void {
    const classId = this.build.character()?.levels[0]?.class.id;
    if (!classId) return;
    this.build.previewChanges({
      label: planLabel(level, this.className()),
      operations: [{ op: 'level.set', level, body: { class_id: classId } }],
      level: Math.max(this.build.buildLevel(), level),
    });
  }

  protected onSavePlan(level: number): void {
    const classId = this.build.character()?.levels[0]?.class.id;
    if (!classId) return;
    this.build.write({ run: (api, id, version) => api.setLevel(id, level, { class_id: classId }, version) });
  }

  /**
   * Removes the top level. Its picks stay, listed as unplanned, and count again if it's planned
   * again; its HP rolls are lost. A current level on it moves down with it.
   */
  protected onRemoveTop(level: Level): void {
    const lowerCurrent = this.build.character()?.current_level === level.level;
    this.build.write({
      run: (api, id, version) => {
        const removed = api.deleteLevel(id, level.level, version);
        return lowerCurrent
          ? removed.pipe(switchMap((character) => api.patch(id, { current_level: level.level - 1 }, character.version)))
          : removed;
      },
    });
  }

  private clearDrafts(level: Level): void {
    const without = <T>(drafts: Record<number, T>) =>
      Object.fromEntries(Object.entries(drafts).filter(([key]) => Number(key) !== level.level));
    this.draftMethod.update(without);
    this.manualValues.update((values) => {
      const server = this.build.character()?.levels.find((entry) => entry.level === level.level);
      const next = { ...values };
      if (server?.hp_method === 'manual') next[level.level] = server.hp_value;
      else delete next[level.level];
      return next;
    });
    this.manualForm().reset();
  }
}

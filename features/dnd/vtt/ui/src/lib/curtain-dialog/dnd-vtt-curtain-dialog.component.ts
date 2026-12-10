import { ChangeDetectionStrategy, Component, computed, inject, Injectable, signal } from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { Observable } from 'rxjs';
import { SharedDialogHeaderComponent } from '@ttrpg-ui/shared/dialog/ui';
import { SharedFormSubmit } from '@ttrpg-ui/shared/forms/util';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

export interface DndVttCurtainPlayer {
  userId: string;
  name: string;
}

/** down false: up for everyone */
export interface DndVttCurtainChoice {
  down: boolean;
  liftedUserIds: string[];
}

interface CurtainData {
  players: DndVttCurtainPlayer[];
  curtain: DndVttModels.Vtt.VttCurtainSchema;
}

/**
 * Who sees the DM's curtain: every player checked to begin with, or as it is when it's already down. Nobody
 * checked lifts it.
 */
@Component({
  selector: 'lib-dnd-vtt-curtain-dialog',
  imports: [FormField, FormRoot, MatButtonModule, MatCheckboxModule, MatDialogModule, SharedDialogHeaderComponent],
  templateUrl: './dnd-vtt-curtain-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DndVttCurtainDialogComponent {
  protected readonly data = inject<CurtainData>(MAT_DIALOG_DATA);
  private readonly dialogRef = inject<MatDialogRef<DndVttCurtainDialogComponent, DndVttCurtainChoice>>(MatDialogRef);

  protected readonly down = this.data.curtain.down;

  /** one row per player, in the players' order: checked sees the curtain */
  protected readonly rows = signal(
    this.data.players.map((player) => ({
      behind: !this.down || !(this.data.curtain.lifted_user_ids ?? []).includes(player.userId),
    })),
  );
  protected readonly curtainForm = form(this.rows, {
    submission: { action: async () => this.choose(), onInvalid: SharedFormSubmit.focusFirstInvalid },
  });

  protected readonly nobody = computed(() => this.rows().length > 0 && this.rows().every((row) => !row.behind));

  protected setAll(behind: boolean): void {
    this.rows.update((rows) => rows.map(() => ({ behind })));
  }

  protected liftForEveryone(): void {
    this.dialogRef.close({ down: false, liftedUserIds: [] });
  }

  private choose(): void {
    const rows = this.rows();
    if (this.nobody()) {
      this.dialogRef.close({ down: false, liftedUserIds: [] });
      return;
    }
    const lifted = this.data.players.filter((_, index) => !rows[index].behind).map((player) => player.userId);
    this.dialogRef.close({ down: true, liftedUserIds: lifted });
  }
}

@Injectable({ providedIn: 'root' })
export class DndVttCurtainDialogService {
  private readonly dialog = inject(MatDialog);

  /** Closes with the curtain chosen; undefined when cancelled */
  open(
    players: DndVttCurtainPlayer[],
    curtain: DndVttModels.Vtt.VttCurtainSchema,
  ): Observable<DndVttCurtainChoice | undefined> {
    return this.dialog
      .open<DndVttCurtainDialogComponent, CurtainData, DndVttCurtainChoice>(DndVttCurtainDialogComponent, {
        data: { players, curtain },
        width: '28rem',
        maxWidth: '95vw',
      })
      .afterClosed();
  }
}

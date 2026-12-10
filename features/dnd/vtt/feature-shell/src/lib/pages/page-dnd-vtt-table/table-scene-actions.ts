import { inject, Injectable } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { DndVttTableStore } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';

/** The DM's scene actions on the table page: opening, creating, and the ones that ask first. Provided on the page */
@Injectable()
export class TableSceneActions {
  private readonly store = inject(DndVttTableStore);
  private readonly confirm = inject(SharedConfirmService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Opens a scene in this tab only (DMs); null follows the table again */
  open(sceneId: string | null): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { scene: sceneId },
      queryParamsHandling: 'merge',
    });
  }

  create(fields: DndVttModels.Vtt.VttSceneFields): void {
    this.store.createScene(fields, (scene) => this.open(scene.id));
  }

  saveStart(): void {
    const savedAt = this.shownSchema()?.start_saved_at;
    if (!savedAt) {
      this.store.saveSceneStart();
      return;
    }
    this.confirm
      .ask({
        title: 'Replace the start?',
        message: `The start saved ${new Date(savedAt).toLocaleString()} becomes where the tokens are now.`,
        confirm: 'Replace',
        danger: true,
      })
      .subscribe((yes) => yes && this.store.saveSceneStart());
  }

  resetToStart(): void {
    const name = this.store.scene()?.name ?? 'this scene';
    this.confirm
      .ask({
        title: `Reset ${name} to its start?`,
        message:
          'For everyone on it: tokens placed since go, removed ones come back, and every token goes back to its spot.',
        confirm: 'Reset',
        danger: true,
      })
      .subscribe((yes) => {
        if (!yes) return;
        this.store.select(null);
        this.store.resetSceneToStart();
      });
  }

  delete(scene: DndVttModels.Vtt.VttSceneSchema): void {
    const inside = this.store.scenes().some((s) => s.parent_id === scene.id) ? ' and the scenes inside it' : '';
    this.confirm
      .ask({
        title: `Delete ${scene.name}${inside}?`,
        message: 'It stays in Recently deleted for a while, so it can be restored.',
        confirm: 'Delete',
        danger: true,
      })
      .subscribe((yes) => yes && this.store.deleteScene(scene.id));
  }

  /** The scene shown, as the DM's scene list has it (with its start layout's date) */
  private shownSchema(): DndVttModels.Vtt.VttSceneSchema | null {
    const id = this.store.scene()?.id;
    return this.store.scenes().find((s) => s.id === id) ?? null;
  }
}

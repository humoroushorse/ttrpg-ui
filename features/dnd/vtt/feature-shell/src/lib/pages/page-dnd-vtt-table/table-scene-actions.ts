import { inject, Injectable } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { map, of } from 'rxjs';
import { SharedConfirmService } from '@ttrpg-ui/shared/dialog/ui';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndCampaignApiService } from '@ttrpg-ui/features/dnd/campaigns/data-access';
import { DndVttTableStore, DndVttTransport } from '@ttrpg-ui/features/dnd/vtt/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttCopySceneDialogService } from '@ttrpg-ui/features/dnd/vtt/ui';

/** The DM's scene actions on the table page: opening, creating, and the ones that ask first. Provided on the page */
@Injectable()
export class TableSceneActions {
  private readonly store = inject(DndVttTableStore);
  private readonly confirm = inject(SharedConfirmService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly campaigns = inject(DndCampaignApiService);
  private readonly transport = inject(DndVttTransport);
  private readonly copyDialog = inject(DndVttCopySceneDialogService);
  private readonly notifications = inject(SharedNotificationService);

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
      .subscribe((yes) => yes && this.store.deleteScene(scene.id, () => this.deleted(scene, inside)));
  }

  /** Undo restores it, with the scenes inside it that went with it */
  private deleted(scene: DndVttModels.Vtt.VttSceneSchema, inside: string): void {
    this.notifications
      .open({ message: `Deleted ${scene.name}${inside}. It's in Recently deleted.`, actions: [{ label: 'Undo' }] })
      .subscribe((used) => used === 'Undo' && this.store.restoreScene(scene.id));
  }

  /** Copy scene: to this campaign or another the DM runs; one here stays closed, with Open in the snackbar */
  copy(scene: DndVttModels.Vtt.VttSceneSchema): void {
    const tableId = this.store.tableId();
    if (!tableId) return;
    // the caller's campaigns: this one's name, and the others they're a DM of
    this.campaigns.getList({ limit: 100, offset: 0, sort: null, filters: {} }).subscribe({
      next: (list) => {
        const dm = list.entities.filter((c) => c.role === 'dm').map((c) => ({ id: c.id, name: c.name }));
        const campaign = dm.find((c) => c.id === tableId) ?? { id: tableId, name: 'this campaign' };
        this.copyDialog
          .open({
            scene,
            campaign,
            scenes: this.store.scenes(),
            otherCampaigns: of(dm.filter((c) => c.id !== tableId)),
            scenesOf: (campaignId) => this.transport.scenes(campaignId).pipe(map((scenes) => scenes.entities)),
          })
          .subscribe((choice) => {
            if (!choice) return;
            this.store.copyScene(scene.id, choice.body, (result) =>
              this.copied(scene, choice.campaign, tableId, result),
            );
          });
      },
      error: () => this.notifications.open({ message: "Couldn't load your campaigns", state: 'error' }).subscribe(),
    });
  }
  private copied(
    scene: DndVttModels.Vtt.VttSceneSchema,
    campaign: DndVttModels.SceneCopy.DndCopyCampaign,
    tableId: string,
    result: DndVttModels.SceneCopy.VttSceneCopyResult,
  ): void {
    const copy = result.scenes[0];
    if (!copy) return;
    if (campaign.id !== tableId) {
      this.notifications.open({ message: `Copied ${scene.name} to ${campaign.name}.`, state: 'success' }).subscribe();
      return;
    }
    this.notifications
      .open({ message: `Copied ${scene.name} as ${copy.name}.`, state: 'success', actions: [{ label: 'Open' }] })
      .subscribe((used) => used === 'Open' && this.open(copy.id));
  }
  /** The scene shown, as the DM's scene list has it (with its start layout's date) */
  private shownSchema(): DndVttModels.Vtt.VttSceneSchema | null {
    const id = this.store.scene()?.id;
    return this.store.scenes().find((s) => s.id === id) ?? null;
  }
}

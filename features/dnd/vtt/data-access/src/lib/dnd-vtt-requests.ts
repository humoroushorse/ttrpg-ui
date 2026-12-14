import { Signal } from '@angular/core';
import { patchState, WritableStateSource } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { isVttError, VttScene } from '@ttrpg-ui/shared/vtt/models';
import { newId } from '@ttrpg-ui/shared/vtt/util';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndVttTransport } from './dnd-vtt.transport';

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** A command on the scene shown, before it names the scene and gets its command id */
export type SceneCommandBody = DistributiveOmit<DndVttModels.Vtt.VttCommandBody, 'scene_id' | 'command_id'>;

type CommandResult = ReturnType<DndVttTransport['command']> extends Observable<infer R> ? R : never;

/** The table store, as its request helpers need it */
export type RequestStore = WritableStateSource<{ busy: boolean }> & {
  tableId: Signal<string | null>;
  scene: Signal<VttScene | null>;
};

/** A change to a character, which the server makes on the caller's scene when none is named */
const onCharacter = (body: SceneCommandBody): boolean => 'character_id' in body && !('token_id' in body);

/**
 * The table's requests: `busy` while one is in flight, then a snackbar saying what failed. `command`
 * sends one on the scene shown; with no scene (behind the DM's curtain), only a change to a character.
 * Call inside withMethods.
 */
export function tableRequests(
  store: RequestStore,
  transport: DndVttTransport,
  notifications: SharedNotificationService,
) {
  const done = () => patchState(store, { busy: false });
  const fail = (summary: string) => (error: unknown) => {
    patchState(store, { busy: false });
    const why = isVttError(error) && error.message ? `: ${error.message}` : '';
    notifications.open({ message: `${summary}${why}`, state: 'error' }).subscribe();
  };
  /** refused: undo what was shown before the server answered */
  const command = (
    body: SceneCommandBody,
    failed: string,
    then?: (result: CommandResult) => void,
    refused?: () => void,
  ): void => {
    const tableId = store.tableId();
    const scene = store.scene();
    if (!tableId || (!scene && !onCharacter(body))) return;
    patchState(store, { busy: true });
    const sent = { ...body, command_id: newId(), scene_id: scene?.id } as DndVttModels.Vtt.VttCommandBody;
    transport.command(tableId, sent).subscribe({
      next: (result) => {
        done();
        then?.(result);
      },
      error: (error: unknown) => {
        refused?.();
        fail(failed)(error);
      },
    });
  };
  return { done, fail, command };
}

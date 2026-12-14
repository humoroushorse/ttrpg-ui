import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withHooks, withMethods, withState } from '@ngrx/signals';
import { Observable } from 'rxjs';
import { VttScene, VttSystemFeed } from '@ttrpg-ui/shared/vtt/models';
import { SharedNotificationService } from '@ttrpg-ui/shared/notification/data-access';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { DndTableSystem } from './dnd-vtt.mapping';
import { tableRequests } from './dnd-vtt-requests';
import { DndVttTransport } from './dnd-vtt.transport';

type Link = DndVttModels.Links.VttSceneLink;

interface LinksState {
  /** the scene's links the viewer may see, in the order made */
  links: readonly Link[];
}

/**
 * The scene's links after a link event. Link events carry no scene and DMs get every link's, so only links with an
 * end on the scene shown are kept; null when the event isn't a link's or changes nothing.
 */
export function applyLinkEvent(
  links: readonly Link[],
  name: string,
  payload: unknown,
  sceneId: string | null,
): readonly Link[] | null {
  if (name === 'link.removed') {
    const { link_id: id } = payload as DndVttModels.Links.VttLinkRemovedPayload;
    return links.some((l) => l.id === id) ? links.filter((l) => l.id !== id) : null;
  }
  if (name !== 'link.added' && name !== 'link.updated') return null;
  const { link } = payload as DndVttModels.Links.VttLinkPayload;
  const at = links.findIndex((l) => l.id === link.id);
  if (!sceneId || !DndVttModels.Links.linkOnScene(link, sceneId)) {
    return at < 0 ? null : links.filter((l) => l.id !== link.id);
  }
  return at < 0 ? [...links, link] : links.map((l, i) => (i === at ? link : l));
}

/** Scene links on the scene shown (docs/vtt/lld-dnd.md, "Scene links"): DMs make and change them; players see theirs */
export function withDndLinks() {
  return signalStoreFeature(
    {
      state: type<{ tableId: string | null; scene: VttScene | null; busy: boolean }>(),
      props: type<{ systemFeed: Observable<VttSystemFeed> }>(),
    },
    withState<LinksState>({ links: [] }),
    withMethods((store, transport = inject(DndVttTransport), notifications = inject(SharedNotificationService)) => {
      const { command } = tableRequests(store, transport, notifications);
      return {
        /** Its first end on the scene shown; then: the server took it (its link.added may still be on the way) */
        addLink(fields: DndVttModels.Links.DndLinkAdd, then?: () => void): void {
          command({ type: 'link.add', ...fields }, "Couldn't make the scene link", then);
        },
        /** An end's tile goes on that end's own scene, the one shown */
        updateLink(linkId: string, fields: DndVttModels.Links.DndLinkChange, then?: () => void): void {
          command({ type: 'link.update', link_id: linkId, ...fields }, "Couldn't change the scene link", then);
        },
        /** link.go, on the token's scene; then: the server took it (it may have gone to another scene) */
        goThroughLink(linkId: string, tokenId: string, then?: () => void): void {
          command({ type: 'link.go', link_id: linkId, token_id: tokenId }, "Couldn't go through", then);
        },
        removeLink(linkId: string): void {
          command({ type: 'link.remove', link_id: linkId }, "Couldn't delete the scene link");
        },
      };
    }),
    withHooks({
      onInit(store) {
        const subscription = store.systemFeed.subscribe((event) => {
          if (event.type === 'load') {
            patchState(store, { links: (event.system as DndTableSystem | null)?.links ?? [] });
            return;
          }
          const links = applyLinkEvent(store.links(), event.name, event.payload, store.scene()?.id ?? null);
          if (links) patchState(store, { links });
        });
        inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
      },
    }),
  );
}

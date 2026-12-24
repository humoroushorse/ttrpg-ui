import { computed, inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { catchError, map, Observable, Subject, throwError } from 'rxjs';
import { VttCommand, VttCommandResult, VttEvent, VttTableLoad, VttTransport } from '@ttrpg-ui/shared/vtt/models';
import { DndCampaignModels } from '@ttrpg-ui/features/dnd/campaigns/models';
import { DndVttModels } from '@ttrpg-ui/features/dnd/vtt/models';
import { toEvent, toLoad, toToken, toVttError } from './dnd-vtt.mapping';
import { DND_API_CONFIG } from '@ttrpg-ui/features/dnd/api/models';

type Data = DndVttModels.Vtt.DndTokenData;

/**
 * go_dnd's tabletop routes (ttrpg-api/go_dnd/api/openapi/src/tabletop.yaml) behind the core's
 * VttTransport, plus the DM's own: scenes and tokens. Errors are VttErrors. Same-origin through the
 * app's proxy, so the session cookie goes with every request and the stream.
 */
@Injectable()
export class DndVttTransport implements VttTransport<Data> {
  private readonly http = inject(HttpClient);
  private readonly config = inject(DND_API_CONFIG);
  // a signal: app.config.json can load after this service is made
  private readonly api = computed(() => this.config.appConfig().APP_TTRPG_DND__API_BASE_PATH);
  private readonly base = computed(() => `${this.api()}/vtt`);
  /**
   * Player view: a DM reading the table as one of its players would, on the scene they had open. Reads carry it;
   * writes are refused, since the view only looks. Null when not viewing
   */
  private viewing: { viewAs: string; sceneId: string; name: string } | null = null;
  /**
   * The campaign log's events, which come on the table's stream with no seq (they aren't table events), and
   * `opened` each time the stream connects: entries sent while it was away aren't replayed
   */
  readonly log = new Subject<DndCampaignModels.Log.CampaignLogEvent | 'opened'>();

  /** The player to read the table as (DndViewAs.userId null: a new player) and the scene; null ends it */
  setViewAs(player: DndVttModels.PlayerView.DndViewAs | null, sceneId: string | null = null): void {
    const viewAs = player?.userId ?? DndVttModels.PlayerView.VIEW_AS_NEW_PLAYER;
    this.viewing = player && sceneId ? { viewAs, sceneId, name: player.name } : null;
  }

  /** go_dnd reads the replica, and the primary when the replica is behind minSeq */
  load(campaignId: string, sceneId: string | null, minSeq: number): Observable<VttTableLoad<Data>> {
    let params = new HttpParams();
    const scene = this.viewing?.sceneId ?? sceneId;
    if (scene) params = params.set('scene', scene);
    if (this.viewing) params = params.set('view_as', this.viewing.viewAs);
    if (minSeq > 0) params = params.set('min_seq', minSeq);
    return this.http
      .get<DndVttModels.Vtt.VttStateSchema>(`${this.campaign(campaignId)}/state`, { params })
      .pipe(map(toLoad), catchError(fail));
  }

  /**
   * One EventSource. It reconnects by itself after a drop, sending Last-Event-ID; when it gives up (an
   * HTTP error: an expired session, a campaign the user left) the observable errors and the store loads
   * the state again through HttpClient, where the session is refreshed.
   */
  events(campaignId: string, afterSeq: number): Observable<VttEvent<Data>> {
    let params = new HttpParams().set('after', afterSeq);
    if (this.viewing) params = params.set('view_as', this.viewing.viewAs).set('scene', this.viewing.sceneId);
    const url = `${this.campaign(campaignId)}/events?${params.toString()}`;
    return new Observable<VttEvent<Data>>((subscriber) => {
      const source = new EventSource(url);
      for (const type of DndVttModels.Vtt.VTT_EVENT_TYPES) {
        source.addEventListener(type, (message: MessageEvent<string>) => {
          let data: DndVttModels.Vtt.VttEventSchema;
          try {
            data = JSON.parse(message.data) as DndVttModels.Vtt.VttEventSchema;
          } catch {
            return;
          }
          const event = toEvent(type, data);
          if (event) subscriber.next(event);
        });
      }
      const logged = (message: MessageEvent<string>) => {
        try {
          this.log.next(JSON.parse(message.data) as DndCampaignModels.Log.CampaignLogEvent);
        } catch {
          // a log event that doesn't parse is caught up with the next page read
        }
      };
      const opened = () => this.log.next('opened');
      for (const type of DndCampaignModels.Log.LOG_EVENT_TYPES) source.addEventListener(type, logged);
      source.addEventListener('open', opened);
      source.onerror = () => {
        // CONNECTING: EventSource is retrying on its own; CLOSED: it gave up
        if (source.readyState === EventSource.CLOSED) {
          subscriber.error({ status: 0, message: 'The table stream closed.' });
        }
      };
      return () => source.close();
    });
  }

  send(campaignId: string, command: VttCommand): Observable<VttCommandResult> {
    if (this.viewing) return refused(this.viewing.name);
    return this.command(campaignId, commandBody(command)).pipe(map(({ seq }) => ({ seq })));
  }

  /** A D&D command; the token comes back for token.add, the tokens for monster.place */
  command(campaignId: string, body: DndVttModels.Vtt.VttCommandBody) {
    if (this.viewing) return refused(this.viewing.name);
    return this.http.post<DndVttModels.Vtt.VttCommandResultSchema>(`${this.campaign(campaignId)}/commands`, body).pipe(
      map((r) => ({
        seq: r.seq,
        token: r.token ? toToken(r.token) : null,
        tokens: (r.tokens ?? []).map(toToken),
        warnings: r.warnings ?? [],
        item: r.item,
      })),
      catchError(fail),
    );
  }

  /** One page of the monsters of an edition, by name: the SRD's, or every one */
  monsters(
    query: DndVttModels.Monster.DndMonsterQuery,
    edition: DndVttModels.Monster.DndEdition,
    srdOnly: boolean,
  ): Observable<DndVttModels.Monster.DndMonsterList> {
    const filter: Record<string, object> = {
      dnd_version_year: { filterType: 'date', type: 'equals', dateFrom: `${edition}-01-01` },
    };
    if (srdOnly) filter['is_srd'] = { filterType: 'boolean', type: 'true' };
    if (query.challengeRating) filter['challenge_rating'] = { filterType: 'set', values: [query.challengeRating] };
    if (query.creatureType) filter['creature_type'] = { filterType: 'set', values: [query.creatureType] };
    let params = new HttpParams()
      .set('fields', DndVttModels.Monster.MONSTER_LIST_FIELDS)
      .set('filter', JSON.stringify(filter))
      .set('limit', DndVttModels.Monster.MONSTER_PAGE_SIZE);
    const name = query.name.trim();
    if (name) params = params.set('name', name);
    return this.http
      .get<DndVttModels.Monster.DndMonsterList>(`${this.api()}/monsters/query`, { params })
      .pipe(catchError(fail));
  }

  /** One page of the spells of an edition with an area (of the shapes asked for), by name */
  castSpells(
    query: DndVttModels.Casts.DndCastQuery,
    edition: DndVttModels.Monster.DndEdition,
  ): Observable<DndVttModels.Casts.DndCastSpellList> {
    const shapes = query.shapes.length ? query.shapes : [...DndVttModels.Casts.DND_SPELL_AREA_SHAPES];
    const filter: Record<string, object> = {
      dnd_version_year: { filterType: 'date', type: 'equals', dateFrom: `${edition}-01-01` },
    };
    if (query.list === 'summons') filter['has_summon'] = { filterType: 'boolean', type: 'true' };
    else filter['area_shapes'] = { filterType: 'set', values: shapes };
    if (query.level !== null) filter['level'] = { filterType: 'number', type: 'equals', filter: query.level };
    let params = new HttpParams()
      .set('fields', DndVttModels.Casts.CAST_SPELL_FIELDS)
      .set('filter', JSON.stringify(filter))
      .set('limit', DndVttModels.Casts.CAST_PAGE_SIZE);
    const name = query.name.trim();
    if (name) params = params.set('name', name);
    return this.http
      .get<DndVttModels.Casts.DndCastSpellList>(`${this.api()}/spells/query`, { params })
      .pipe(catchError(fail));
  }
  /** DMs' Every spell: one page of an edition's spells by name, as the action lists have them */
  everySpells(
    name: string,
    edition: DndVttModels.Monster.DndEdition,
  ): Observable<DndVttModels.Spells.VttSpellEntrySchema[]> {
    const filter = { dnd_version_year: { filterType: 'date', type: 'equals', dateFrom: `${edition}-01-01` } };
    let params = new HttpParams()
      .set('fields', DndVttModels.Spells.EVERY_SPELL_FIELDS)
      .set('filter', JSON.stringify(filter))
      .set('limit', DndVttModels.Casts.CAST_PAGE_SIZE);
    if (name.trim()) params = params.set('name', name.trim());
    return this.http
      .get<{ entities: DndVttModels.Spells.DndCatalogSpellRow[] }>(`${this.api()}/spells/query`, { params })
      .pipe(
        map((page) => page.entities.map(DndVttModels.Spells.spellEntryOf)),
        catchError(fail),
      );
  }
  /** A spell with its VTT block, for casting it */
  castSpell(spellId: string): Observable<DndVttModels.Casts.DndCastSpellDetail> {
    const params = new HttpParams().set('fields', `${DndVttModels.Casts.CAST_SPELL_FIELDS},vtt`);
    return this.http
      .get<DndVttModels.Casts.DndCastSpellDetail>(`${this.api()}/spells/${encodeURIComponent(spellId)}`, { params })
      .pipe(catchError(fail));
  }
  /** What a spell can summon, in its edition, at its own level */
  spellSummons(campaignId: string, spellId: string): Observable<DndVttModels.Summons.VttSpellSummons> {
    return this.http
      .get<DndVttModels.Summons.VttSpellSummons>(
        `${this.campaign(campaignId)}/spells/${encodeURIComponent(spellId)}/summons`,
      )
      .pipe(catchError(fail));
  }
  /** One page of an edition's creatures by name, for a summon with no spell (SRD or not: the server decides) */
  summonCreatures(
    name: string,
    edition: DndVttModels.Monster.DndEdition,
  ): Observable<DndVttModels.Summons.DndSummonCreature[]> {
    const filter = { dnd_version_year: { filterType: 'date', type: 'equals', dateFrom: `${edition}-01-01` } };
    let params = new HttpParams()
      .set('fields', DndVttModels.Summons.SUMMON_CREATURE_FIELDS)
      .set('filter', JSON.stringify(filter))
      .set('limit', DndVttModels.Monster.MONSTER_PAGE_SIZE);
    if (name.trim()) params = params.set('name', name.trim());
    return this.http.get<DndVttModels.Summons.DndSummonCreatureList>(`${this.api()}/monsters/query`, { params }).pipe(
      map((list) => list.entities.map(({ source, ...creature }) => ({ ...creature, source_slug: source.slug }))),
      catchError(fail),
    );
  }
  /** A monster with its stat block (DMs read it from the frame) */
  monster(monsterId: string): Observable<DndVttModels.Monster.DndMonster> {
    const params = new HttpParams().set('fields', DndVttModels.Monster.MONSTER_FIELDS);
    return this.http
      .get<DndVttModels.Monster.DndMonster>(`${this.api()}/monsters/${encodeURIComponent(monsterId)}`, { params })
      .pipe(catchError(fail));
  }

  /** DMs get the tree (parent_id, sort_order); a player only the scene they're on */
  scenes(campaignId: string): Observable<DndVttModels.Vtt.VttSceneListSchema> {
    return this.http
      .get<DndVttModels.Vtt.VttSceneListSchema>(`${this.campaign(campaignId)}/scenes`)
      .pipe(catchError(fail));
  }

  createScene(
    campaignId: string,
    fields: DndVttModels.Vtt.VttSceneFields,
  ): Observable<DndVttModels.Vtt.VttSceneSchema> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .post<DndVttModels.Vtt.VttSceneSchema>(`${this.campaign(campaignId)}/scenes`, fields)
      .pipe(catchError(fail));
  }

  /** Only the fields sent change; everyone on the scene gets scene.updated */
  updateScene(sceneId: string, fields: DndVttModels.Vtt.VttSceneFields): Observable<DndVttModels.Vtt.VttSceneSchema> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http.patch<DndVttModels.Vtt.VttSceneSchema>(this.scene(sceneId), fields).pipe(catchError(fail));
  }

  /** A copy to this campaign or another the caller is a DM of; the DMs there get scene.created for each scene */
  copyScene(
    sceneId: string,
    body: DndVttModels.SceneCopy.VttSceneCopy,
  ): Observable<DndVttModels.SceneCopy.VttSceneCopyResult> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .post<DndVttModels.SceneCopy.VttSceneCopyResult>(`${this.scene(sceneId)}/copy`, body)
      .pipe(catchError(fail));
  }
  /** To the trash with everything under it; the ids trashed. A 409 while anyone is on one of them */
  deleteScene(sceneId: string): Observable<string[]> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http.delete<string[]>(this.scene(sceneId)).pipe(catchError(fail));
  }

  /** The campaign's trashed scenes, newest first, and how long they're kept (DMs) */
  /** The campaign's saved markers, in the DMs' order */
  savedMarkers(campaignId: string): Observable<DndVttModels.Vtt.VttSavedMarkerListSchema> {
    return this.http
      .get<DndVttModels.Vtt.VttSavedMarkerListSchema>(`${this.campaign(campaignId)}/saved-markers`)
      .pipe(catchError(fail));
  }

  createSavedMarker(
    campaignId: string,
    marker: DndVttModels.Vtt.VttSavedMarkerInput,
  ): Observable<DndVttModels.Vtt.VttSavedMarkerSchema> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .post<DndVttModels.Vtt.VttSavedMarkerSchema>(`${this.campaign(campaignId)}/saved-markers`, marker)
      .pipe(catchError(fail));
  }

  updateSavedMarker(
    markerId: string,
    changes: DndVttModels.Vtt.VttSavedMarkerInput,
  ): Observable<DndVttModels.Vtt.VttSavedMarkerSchema> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .patch<DndVttModels.Vtt.VttSavedMarkerSchema>(this.savedMarker(markerId), changes)
      .pipe(catchError(fail));
  }

  deleteSavedMarker(markerId: string): Observable<void> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http.delete<void>(this.savedMarker(markerId)).pipe(catchError(fail));
  }

  trash(campaignId: string): Observable<DndVttModels.Vtt.VttTrashSchema> {
    return this.http.get<DndVttModels.Vtt.VttTrashSchema>(`${this.campaign(campaignId)}/trash`).pipe(catchError(fail));
  }

  /** Back from the trash, with what was trashed with it */
  restoreScene(sceneId: string): Observable<DndVttModels.Vtt.VttSceneSchema> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .post<DndVttModels.Vtt.VttSceneSchema>(`${this.scene(sceneId)}/restore`, null)
      .pipe(catchError(fail));
  }

  /** Where the scene's tokens are now becomes its start layout; the scene comes back with start_saved_at */
  saveSceneStart(sceneId: string): Observable<DndVttModels.Vtt.VttSceneSchema> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http.put<DndVttModels.Vtt.VttSceneSchema>(`${this.scene(sceneId)}/start`, null).pipe(catchError(fail));
  }

  /** Back to the start layout; everyone on the scene gets scene.reset and loads it again */
  resetScene(sceneId: string): Observable<VttCommandResult> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http.post<VttCommandResult>(`${this.scene(sceneId)}/reset`, null).pipe(catchError(fail));
  }

  /** How characters arrive and who places summons (DMs); only the fields sent change */
  updateTableSettings(
    campaignId: string,
    patch: Partial<DndVttModels.Vtt.VttTableSettingsSchema>,
  ): Observable<DndVttModels.Vtt.VttTableSettingsSchema> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .patch<DndVttModels.Vtt.VttTableSettingsSchema>(`${this.campaign(campaignId)}/settings`, patch)
      .pipe(catchError(fail));
  }

  /** What a character can do with its action, bonus action and reaction (DMs and its editors) */
  characterActions(campaignId: string, characterId: string): Observable<DndVttModels.Spells.VttCharacterActionsSchema> {
    const params = this.viewing ? new HttpParams().set('view_as', this.viewing.viewAs) : undefined;
    return this.http
      .get<DndVttModels.Spells.VttCharacterActionsSchema>(
        `${this.campaign(campaignId)}/characters/${encodeURIComponent(characterId)}/actions`,
        { params },
      )
      .pipe(catchError(fail));
  }
  /** What a marker can do: the standard actions and its monster's (DMs, and a summon's player) */
  tokenActions(campaignId: string, tokenId: string): Observable<DndVttModels.Spells.VttCharacterActionsSchema> {
    return this.http
      .get<DndVttModels.Spells.VttCharacterActionsSchema>(
        `${this.campaign(campaignId)}/tokens/${encodeURIComponent(tokenId)}/actions`,
      )
      .pipe(catchError(fail));
  }
  /** Stars an entry of a character's lists, or takes the star off */
  setActionFavorite(campaignId: string, characterId: string, key: string, favorite: boolean): Observable<void> {
    if (this.viewing) return refused(this.viewing.name);
    const path = `${this.campaign(campaignId)}/characters/${encodeURIComponent(characterId)}/actions/${encodeURIComponent(key)}`;
    return this.http.put<void>(path, { favorite }).pipe(catchError(fail));
  }
  /** A character's card as the caller may see it */
  character(campaignId: string, characterId: string): Observable<DndVttModels.Vtt.VttCharacterCardSchema> {
    const params = this.viewing ? new HttpParams().set('view_as', this.viewing.viewAs) : undefined;
    return this.http
      .get<DndVttModels.Vtt.VttCharacterCardSchema>(
        `${this.campaign(campaignId)}/characters/${encodeURIComponent(characterId)}`,
        { params },
      )
      .pipe(catchError(fail));
  }

  /** One player to a scene (a split party); null sends them back to the scene everyone's on */
  setMemberScene(campaignId: string, userId: string, sceneId: string | null): Observable<VttCommandResult> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .put<VttCommandResult>(`${this.campaign(campaignId)}/members/${encodeURIComponent(userId)}/scene`, {
        scene_id: sceneId,
      })
      .pipe(catchError(fail));
  }

  /** The DM's curtain, whole: down for every player but those it's lifted for, or up */
  setCurtain(campaignId: string, curtain: DndVttModels.Vtt.VttCurtainSchema): Observable<VttCommandResult> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http.put<VttCommandResult>(`${this.campaign(campaignId)}/curtain`, curtain).pipe(catchError(fail));
  }
  /** Everyone to this scene (null takes the table down) */
  setActiveScene(campaignId: string, sceneId: string | null): Observable<VttCommandResult> {
    if (this.viewing) return refused(this.viewing.name);
    return this.http
      .put<VttCommandResult>(`${this.campaign(campaignId)}/active-scene`, { scene_id: sceneId })
      .pipe(catchError(fail));
  }

  private savedMarker(markerId: string): string {
    return `${this.base()}/saved-markers/${encodeURIComponent(markerId)}`;
  }

  private campaign(campaignId: string): string {
    return `${this.base()}/campaigns/${encodeURIComponent(campaignId)}`;
  }

  private scene(sceneId: string): string {
    return `${this.base()}/scenes/${encodeURIComponent(sceneId)}`;
  }
}

function fail(error: unknown): Observable<never> {
  return throwError(() => toVttError(error));
}

/** A write while viewing as a player: never sent (409 so nothing retries it) */
function refused(name: string): Observable<never> {
  return throwError(() => ({ status: 409, message: `You're viewing as ${name}. Switch back to do that.` }));
}
function commandBody(command: VttCommand): DndVttModels.Vtt.VttCommandBody {
  switch (command.type) {
    case 'token.move':
      return {
        type: 'token.move',
        command_id: command.commandId,
        scene_id: command.sceneId,
        token_id: command.tokenId,
        x: command.cell.x,
        y: command.cell.y,
        ...(command.path ? { path: command.path.map((cell) => [cell.x, cell.y]) } : {}),
      };
    case 'tokens.move':
      return {
        type: 'tokens.move',
        command_id: command.commandId,
        scene_id: command.sceneId,
        moves: command.moves.map((move) => ({ token_id: move.tokenId, x: move.cell.x, y: move.cell.y })),
      };
    case 'ping':
      return { type: 'ping', scene_id: command.sceneId, x: command.at.x, y: command.at.y };
  }
}

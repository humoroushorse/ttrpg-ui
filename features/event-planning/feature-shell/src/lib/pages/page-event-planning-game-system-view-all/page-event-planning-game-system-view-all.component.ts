import { Component, effect, inject, OnInit, signal, Type, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SharedAngularMaterialTableComponent } from '@ttrpg-ui/shared/table/ui';
import { TableModels } from '@ttrpg-ui/shared/table/models';
import { SharedLocalStorageService } from '@ttrpg-ui/shared/local-storage/data-access';
import { MatCardModule } from '@angular/material/card';
import { EventPlanningApiService, EventPlanningGameSystemStore } from '@ttrpg-ui/features/event-planning/data-access';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import {
  EventPlanningGameSystemCreateDialogComponent,
  EventPlanningGameSystemTableActionsComponent,
  GameSystemCardListComponent,
} from '@ttrpg-ui/features/event-planning/ui';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { EventPlanningModels } from '@ttrpg-ui/features/event-planning/models';
import { Router } from '@angular/router';
import { Meta, Title } from '@angular/platform-browser';
import { SharedCoreService } from '@ttrpg-ui/shared/core/data-access';
import { AuthService } from '@ttrpg-ui/features/auth/data-access';

@Component({
  selector: 'lib-page-event-planning-game-system-view-all',
  imports: [
    CommonModule,
    SharedAngularMaterialTableComponent,
    GameSystemCardListComponent,
    MatCardModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
  ],
  templateUrl: './page-event-planning-game-system-view-all.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './page-event-planning-game-system-view-all.component.scss',
})
export class PageEventPlanningGameSystemViewAllComponent implements OnInit {
  private readonly dialog = inject(MatDialog);

  private readonly router = inject(Router);

  private readonly meta = inject(Meta);

  private readonly title = inject(Title);

  private readonly sharedCoreService = inject(SharedCoreService);

  private readonly sharedLocalStorageService = inject(SharedLocalStorageService);

  public readonly eventPlanningGameSystemStore = inject(EventPlanningGameSystemStore);

  public readonly authService = inject(AuthService);

  ngOnInit(): void {
    this.title.setTitle(`Event Planning | View List of Game Systems | ${this.sharedCoreService.appTitle}`);
    this.meta.updateTag({ name: 'description', content: 'View a list of game systems.' });
  }

  public currentView = signal<'card' | 'table'>(
    this.sharedLocalStorageService.get<'card' | 'table'>('PageEventPlanningGameSystemViewAllComponent.currentView') ||
      'card',
  );

  constructor() {
    effect(() => {
      this.sharedLocalStorageService.set('PageEventPlanningGameSystemViewAllComponent.currentView', this.currentView());
    });
  }

  private eventPlanningApiService = inject(EventPlanningApiService);

  public baseUrl = this.eventPlanningApiService.serviceConfig.appConfig().APP_TTRPG_EVENT_PLANNING__API_BASE_PATH;

  private defaultColumnDefs: TableModels.ColumnDef<EventPlanningModels.GameSystem.GameSystemSchema>[] = [
    { field: 'id', headerName: 'ID', cellDataType: 'text', sortable: true, pinned: 'left', hide: true },
    { field: 'name', headerName: 'Name', cellDataType: 'text', sortable: true, filter: 'agTextColumnFilter' },
    { field: 'version', headerName: 'Version', cellDataType: 'text', sortable: true },
    {
      field: 'release_year',
      headerName: 'Release Year',
      cellDataType: 'text',
      sortable: true,
      filter: 'appSetColumnFilter',
      // valueGetter: (params) => new Date(params.release_year, 0)
    },
    { field: 'description', headerName: 'Description', cellDataType: 'text', sortable: true },
    {
      field: 'actions',
      headerName: 'Actions',
      cellDataType: 'component',
      component: EventPlanningGameSystemTableActionsComponent,
      sortable: false,
      appHideColumnSettingsMenu: true,
      pinned: 'right',
      keepPinned: true,
    },
  ];

  columnDefs: TableModels.ColumnDef<EventPlanningModels.GameSystem.GameSystemSchema>[] = this.getColumnDefs();

  private getColumnDefs(): TableModels.ColumnDef<EventPlanningModels.GameSystem.GameSystemSchema>[] {
    const storedColumnDefs: TableModels.ColumnDef<EventPlanningModels.GameSystem.GameSystemSchema>[] | null =
      this.sharedLocalStorageService.get('PageEventPlanningGameSystemViewAllComponent.columnDefs');
    if (storedColumnDefs) {
      return storedColumnDefs.map((c) => {
        if (c.cellDataType === 'component') {
          return {
            ...c,
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            component: this.defaultColumnDefs.find((d) => d.field === c.field)?.component as Type<any>,
          };
        }
        return c;
      });
    }
    return [...this.defaultColumnDefs];
  }

  onColumnDefsChange(columnDefs: TableModels.ColumnDef<EventPlanningModels.GameSystem.GameSystemSchema>[]) {
    this.sharedLocalStorageService.set('PageEventPlanningGameSystemViewAllComponent.columnDefs', columnDefs);
  }

  onResetColumnDefsClicked() {
    this.columnDefs = [...this.defaultColumnDefs];
    this.sharedLocalStorageService.remove('PageEventPlanningGameSystemViewAllComponent.columnDefs');
  }

  openCreateGameSystemDialog(): void {
    this.dialog.open(EventPlanningGameSystemCreateDialogComponent, {
      data: { routeOnCreate: false },
    });
  }

  onViewGameSystemClicked(event: EventPlanningModels.GameSystem.GameSystemSchema) {
    this.router.navigate(['event-planning', 'game-system', event.id]);
  }

  onDeleteGameSystemClicked(event: EventPlanningModels.GameSystem.GameSystemSchema) {
    this.eventPlanningGameSystemStore.delete(event);
  }
}

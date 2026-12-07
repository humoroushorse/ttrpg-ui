import { Component, computed, inject, model, ChangeDetectionStrategy, ViewChild } from '@angular/core';

import { LiveAnnouncer } from '@angular/cdk/a11y';
import { TableModels } from '@ttrpg-ui/shared/table/models';
import { CdkDrag, CdkDragDrop, CdkDragPlaceholder, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { MatDividerModule } from '@angular/material/divider';
import { ScrollingModule } from '@angular/cdk/scrolling';

@Component({
  selector: 'lib-shared-table-tools-column-settings',
  imports: [
    ScrollingModule,
    CdkDropList,
    CdkDrag,
    CdkDragPlaceholder,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
  ],
  templateUrl: './shared-table-tools-column-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './shared-table-tools-column-settings.component.scss',
})
export class SharedTableToolsColumnSettingsComponent<T> {
  columnDefs = model<TableModels.ColumnDef<T>[]>([]);

  /** Which columns show, and their order; the parent menu's "Column Settings" item opens it */
  @ViewChild(MatMenu, { static: true }) menu!: MatMenu;

  drop(event: CdkDragDrop<TableModels.ColumnDef<T>[]>) {
    const columnDefs = this.columnDefs();
    moveItemInArray(columnDefs, event.previousIndex, event.currentIndex);
    this.columnDefs.set([...columnDefs]);
  }

  // a checked state changing on the focused item isn't read out by every screen reader, so it's said
  private readonly announcer = inject(LiveAnnouncer);

  protected readonly shownCount = computed(() => this.columnDefs().filter((c) => !c.hide).length);

  /** every column shown, or every one hidden */
  setAll(shown: boolean) {
    this.columnDefs.set(this.columnDefs().map((c) => ({ ...c, hide: !shown })));
    void this.announcer.announce(shown ? 'All columns shown' : 'All columns hidden', 'polite');
  }

  toggle(columnDef: TableModels.ColumnDef<T>) {
    this.columnDefs.set(this.columnDefs().map((c) => (c.field === columnDef.field ? { ...c, hide: !c.hide } : c)));
    const name = columnDef.headerName ?? columnDef.field;
    void this.announcer.announce(columnDef.hide ? `${name} shown` : `${name} hidden`, 'polite');
  }
}

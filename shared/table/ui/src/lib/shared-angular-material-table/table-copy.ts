import { TableModels } from '@ttrpg-ui/shared/table/models';
import { CopySeparator } from '@ttrpg-ui/shared/table/data-access';

type ColumnDef<T> = TableModels.ColumnDef<T>;

/** What the cell menu copies */
export type CopyKind = 'cell' | 'cell-with-header' | 'row' | 'row-with-headers' | 'row-json' | 'column';

export const COPY_LABELS: Readonly<Record<CopyKind, string>> = {
  cell: 'Copy cell',
  'cell-with-header': 'Copy cell with header',
  row: 'Copy row',
  'row-with-headers': 'Copy row with headers',
  'row-json': 'Copy row as JSON',
  column: 'Copy column (this page)',
};

const COPY_DONE: Readonly<Record<CopyKind, string>> = {
  cell: 'Copied the cell',
  'cell-with-header': 'Copied the cell and its header',
  row: 'Copied the row',
  'row-with-headers': 'Copied the row and its headers',
  'row-json': 'Copied the row as JSON',
  column: 'Copied the column',
};

export const COPY_SEPARATOR_LABELS: Readonly<Record<CopySeparator, string>> = {
  tab: 'Tabs (paste into a spreadsheet)',
  comma: 'Commas (CSV)',
};

/** The field's stored value, not what the cell shows: 2024, not a date */
const stored = <T>(column: ColumnDef<T>, row: T): unknown => (row as Record<string, unknown>)[column.field] ?? null;

/** A stored value as text: objects and lists as JSON, null as nothing */
function text<T>(column: ColumnDef<T>, row: T): string {
  const value = stored(column, row);
  if (value === null) return '';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** One value as its separator needs it: no tabs or line breaks between tabs, CSV's quoting between commas */
function field(value: string, separator: CopySeparator): string {
  if (separator === 'tab') return value.replace(/[\t\r\n]+/g, ' ');
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

const header = <T>(column: ColumnDef<T>): string => column.headerName ?? column.field;

/** The text for kind, from the visible columns in their order, and a confirmation to show */
export function copyText<T>(
  kind: CopyKind,
  columns: readonly ColumnDef<T>[],
  column: ColumnDef<T>,
  row: T,
  rows: readonly T[],
  separator: CopySeparator = 'tab',
): { text: string; done: string } {
  const between = separator === 'tab' ? '\t' : ',';
  const line = (values: string[]) => values.map((v) => field(v, separator)).join(between);
  const values = (r: T) => columns.map((c) => text(c, r));
  const result = {
    cell: () => text(column, row),
    'cell-with-header': () => [line([header(column)]), line([text(column, row)])].join('\n'),
    row: () => line(values(row)),
    'row-with-headers': () => [line(columns.map(header)), line(values(row))].join('\n'),
    // keyed by field, values as stored (a source stays an object)
    'row-json': () => JSON.stringify(Object.fromEntries(columns.map((c) => [c.field, stored(c, row)])), null, 2),
    column: () => [header(column), ...rows.map((r) => text(column, r))].map((v) => line([v])).join('\n'),
  }[kind]();
  return { text: result, done: COPY_DONE[kind] };
}

import { TableModels } from '@ttrpg-ui/shared/table/models';
import { copyText } from './table-copy';

interface Row {
  name: string;
  size: string[];
  dnd_version_year: number;
  armor_class: number | null;
  note: string;
}

const columns: TableModels.ColumnDef<Row>[] = [
  { field: 'name', headerName: 'Name', cellDataType: 'text' },
  {
    field: 'size',
    headerName: 'Size',
    cellDataType: 'text',
    valueFormatter: ({ value }) => (value as string[]).join(' or '),
  },
  {
    field: 'dnd_version_year',
    headerName: 'Edition',
    cellDataType: 'date',
    valueGetter: (row: Row) => new Date(row.dnd_version_year, 6, 1),
  },
  { field: 'armor_class', headerName: 'AC', cellDataType: 'number' },
  { field: 'note', headerName: 'Note', cellDataType: 'text' },
];
const goblin: Row = {
  name: 'Goblin',
  size: ['Small'],
  dnd_version_year: 2024,
  armor_class: 15,
  note: 'one\ttwo\nthree',
};
const ooze: Row = { name: 'Ooze', size: ['Large'], dnd_version_year: 2014, armor_class: null, note: '' };

describe('copyText', () => {
  const copy = (kind: Parameters<typeof copyText>[0], column = columns[0]) =>
    copyText(kind, columns, column, goblin, [goblin, ooze]).text;

  it('copies stored values, not what the cell shows', () => {
    expect(copy('cell', columns[2])).toBe('2024');
    expect(copy('cell', columns[1])).toBe('["Small"]');
  });

  it('separates a row with tabs and keeps each value on one line', () => {
    expect(copy('row')).toBe('Goblin\t["Small"]\t2024\t15\tone two three');
  });

  it('puts headers on the line above', () => {
    expect(copy('row-with-headers')).toBe('Name\tSize\tEdition\tAC\tNote\nGoblin\t["Small"]\t2024\t15\tone two three');
    expect(copy('cell-with-header', columns[3])).toBe('AC\n15');
  });

  it('copies a column of the rows shown, a null as empty', () => {
    expect(copy('column', columns[3])).toBe('AC\n15\n');
  });

  it('separates with commas as CSV, quoting what needs it', () => {
    const boss = { ...goblin, name: 'Goblin, "Boss"' };
    expect(copyText('row', columns, columns[0], boss, [], 'comma').text).toBe(
      '"Goblin, ""Boss""","[""Small""]",2024,15,"one\ttwo\nthree"',
    );
  });

  it('copies a row as JSON, keyed by field, values as stored', () => {
    expect(JSON.parse(copy('row-json'))).toEqual({
      name: 'Goblin',
      size: ['Small'],
      dnd_version_year: 2024,
      armor_class: 15,
      note: 'one\ttwo\nthree',
    });
  });
});

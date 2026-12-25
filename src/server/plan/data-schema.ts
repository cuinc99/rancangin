import type {DataSchema, StatusTransition} from '../../shared/types.ts';
import {blank, clip, entries, entry, identifier, itemLimit, line, named, object, paragraphs, type Fields} from './text.ts';

export interface SchemaResult {
  schema: DataSchema;
  problems: string[];
  /** Semua tabel, kolom, dan status yang disebut, untuk memastikan perbaikan tidak membuang isi. */
  names: Set<string>;
}

const optionValue = (value: string): string => value.replace(/['"`\s]+/g, ' ').trim().toLowerCase();

function enumValues(type: string): string[] | null {
  const values = type.match(/enum\s*[(:]\s*([^)]*)/i)?.[1];
  return values ? values.split(/[,|]/).map(optionValue).filter(Boolean) : null;
}

const refTable = (ref: unknown): string => identifier(blank(line(ref)).replace(/^public\./i, '').split(/[.(]/)[0]);

// Model kadang meniru kunci JSON "statuses" sebagai tabel. Dibuang kecuali ada tabel lain yang merujuknya.
function withoutStatusesTable(tables: ReturnType<typeof named>) {
  const isCopy = (table: {name: string}) => identifier(table.name) === 'statuses';
  const others = tables.filter(table => !isCopy(table));
  return others.some(table => named(table.columns).some(column => refTable(column.ref) === 'statuses')) ? tables : others;
}

// Mengubah jawaban tahap 2 menjadi plan.schema beserta daftar masalahnya.
// Yang tidak bisa dipastikan ditandai di catatan, tidak pernah ditebak.
export function readSchema(raw: Fields): SchemaResult {
  const problems: string[] = [];
  const unique = (used: Set<string>, value: string) => {
    let name = value;
    for (let n = 2; used.has(name); n++) name = value + '_' + n;
    used.add(name);
    return name;
  };
  const marked = (mark: string, note: string) => clip([mark, note].filter(Boolean).join(' '), itemLimit);
  const tableNames = new Set<string>();
  const names = new Set<string>();
  const tables = withoutStatusesTable(named(raw.tables)).slice(0, 40).map(item => {
    const wanted = identifier(item.name) || 'tabel';
    names.add(wanted);
    const name = unique(tableNames, wanted);
    const marks: string[] = [];
    if (name !== wanted) {
      problems.push('Nama tabel ' + wanted + ' dipakai lebih dari sekali.');
      marks.push('Nama tabel ini kembar di jawaban AI.');
    }
    const columnNames = new Set<string>();
    const columns = named(item.columns).slice(0, 80).map(column => {
      const wantedColumn = identifier(column.name) || 'kolom';
      names.add(wanted + '.' + wantedColumn);
      const columnName = unique(columnNames, wantedColumn);
      if (columnName !== wantedColumn) problems.push('Kolom ' + name + '.' + wantedColumn + ' ditulis lebih dari sekali.');
      const kind = entry(column.key).toUpperCase();
      const ref = blank(line(column.ref));
      const type = clip(entry(column.type), 1000);
      if (!type) problems.push('Kolom ' + name + '.' + columnName + ' belum punya tipe.');
      const key = /PK|PRIMARY/.test(kind) ? 'PK' : ref || /FK|FOREIGN/.test(kind) ? 'FK' : /UK|UNIQUE/.test(kind) ? 'UK' : '';
      return {name: columnName, type: type || '[ISI]', required: column.required === true || key === 'PK' || /^(?:true|ya|wajib)$/i.test(line(column.required)),
        key, ref, note: marked(key === 'FK' && /UK|UNIQUE/.test(kind) ? 'Unik.' : '', blank(entry(column.note)))};
    });
    if (!columns.some(column => column.key === 'PK')) {
      problems.push('Tabel ' + name + ' belum punya PK.');
      marks.push('Kunci utama belum ditentukan.');
    }
    return {name, description: marked(marks.join(' '), entry(item.description)), columns,
      indexes: entries(item.indexes).slice(0, 40).map(index => clip(index, 1000))};
  });
  if (!tables.length) throw new Error();

  const known = new Map(tables.flatMap(table => table.columns.map(column => [table.name + '.' + column.name, column])));
  for (const table of tables) for (const column of table.columns) {
    if (!column.ref && column.key !== 'FK') continue;
    const [, parent, field] = column.ref.replace(/^public\./i, '').match(/^([^.()]+)[.(]([^.()]+)\)?$/) ?? [];
    const target = parent ? identifier(parent) + '.' + identifier(field) : '';
    if (known.has(target)) {
      column.ref = target;
      continue;
    }
    const name = 'Kolom ' + table.name + '.' + column.name;
    problems.push(column.ref ? name + ' merujuk ' + clip(column.ref, 120) + ' yang tidak ada di tables.' : name + ' bertanda FK tetapi ref kosong.');
    column.note = marked(column.ref ? 'Tujuan relasi belum ada di skema: ' + clip(column.ref, 120) + '.' : 'Tujuan relasi belum disebutkan.', column.note);
    column.ref = '';
  }

  const statuses = (Array.isArray(raw.statuses) ? raw.statuses : []).filter(object).slice(0, 40).map(item => {
    const table = identifier(item.table);
    const column = identifier(item.column);
    const name = table + '.' + column;
    const found = known.get(name);
    const values = found && enumValues(found.type);
    if (found) names.add('status:' + name);
    if (!found) problems.push('statuses merujuk kolom ' + name + ' yang tidak ada di tables.');
    else if (!values) problems.push('Kolom ' + name + ' harus bertipe enum(...) dengan semua nilai statusnya.');
    const transitions = (Array.isArray(item.transitions) ? item.transitions : []).filter(object).slice(0, 60).map((step): StatusTransition => {
      const from = clip(blank(entry(step.from)), itemLimit);
      const to = clip(blank(entry(step.to)), itemLimit);
      const unknown = values ? [from, to].filter(value => value && !values.includes(optionValue(value))) : [];
      if (!to) problems.push('Perubahan status ' + name + ' tidak menyebut to.');
      if (unknown.length) problems.push('Nilai ' + unknown.map(value => clip(value, 80)).join(', ') + ' tidak ada di enum ' + name + '.');
      return {from, to: to || '[ISI]', by: clip(blank(entry(step.by)), itemLimit), condition: marked(
        !found ? 'Kolom status ini belum ada di skema.' : !values ? 'Nilai status belum tercantum di tipe kolom.' : unknown.length ? 'Belum ada di enum kolom: ' + unknown.map(value => clip(value, 80)).join(', ') + '.' : '',
        blank(entry(step.condition)))};
    });
    return {table: table || '[ISI]', column: column || '[ISI]', transitions};
  });
  return {schema: {tables, statuses}, problems, names};
}

export function schemaText({tables, statuses}: DataSchema): string {
  return paragraphs(...tables.map(table => [table.name + (table.description ? ' — ' + table.description : ''),
    ...table.columns.map(column => '• ' + table.name + '.' + column.name + ' — ' + [column.type, column.required ? 'wajib' : 'opsional', column.key,
      column.ref && '→ ' + column.ref, column.note].filter(Boolean).join('; ')),
    ...(table.indexes.length ? ['Indeks ' + table.name + ': ' + table.indexes.join('; ')] : [])].join('\n')),
  ...statuses.map(item => ['Perubahan status ' + item.table + '.' + item.column + ':', ...item.transitions.map(step =>
    '• ' + (step.from || '(awal)') + ' → ' + step.to + (step.by ? '; oleh ' + step.by : '') + (step.condition ? '; syarat: ' + step.condition : ''))].join('\n')));
}

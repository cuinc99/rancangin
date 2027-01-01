import type {DataSchema} from './types.ts';

/** Skema sebagai teks biasa: isi bagian PRD dan prompt, tempat skema terstruktur tidak ikut. */
export function schemaText({tables, statuses}: DataSchema): string {
  return [...tables.map(table => [table.name + (table.description ? ' — ' + table.description : ''),
    ...table.columns.map(column => '• ' + table.name + '.' + column.name + ' — ' + [column.type, column.required ? 'wajib' : 'opsional', column.key,
      column.ref && '→ ' + column.ref, column.note].filter(Boolean).join('; ')),
    ...(table.indexes.length ? ['Indeks ' + table.name + ': ' + table.indexes.join('; ')] : [])].join('\n')),
  ...statuses.map(item => ['Perubahan status ' + item.table + '.' + item.column + ':', ...item.transitions.map(step =>
    '• ' + (step.from || '(awal)') + ' → ' + step.to + (step.by ? '; oleh ' + step.by : '') + (step.condition ? '; syarat: ' + step.condition : ''))].join('\n'))].join('\n\n');
}

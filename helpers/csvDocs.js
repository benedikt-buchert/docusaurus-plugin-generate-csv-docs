// CSV contracts: JSON Schema -> Frictionless Table Schema, sample file and docs page.
// Pure functions; file IO lives in ../generateCsvDocs.js.
import { getConstraints } from 'docusaurus-plugin-generate-schema-docs/helpers/getConstraints.js';

// ---------- JSON Schema -> Table Schema ----------

const FORMAT_TYPES = { 'date-time': 'datetime', date: 'date', time: 'time' };
const STRING_FORMATS = { email: 'email', uri: 'uri', uuid: 'uuid' };

export function toField(name, prop, required, contract) {
  const where = `${contract}.${name}`;
  if (!prop) throw new Error(`${where}: column is not defined in the schema`);
  const type = Array.isArray(prop.type)
    ? prop.type.filter((t) => t !== 'null')
    : [prop.type];
  if (type.length !== 1 || !type[0])
    throw new Error(
      `${where}: needs exactly one type, got ${JSON.stringify(prop.type)}`,
    );
  if (type[0] === 'object' || type[0] === 'array') {
    throw new Error(`${where}: ${type[0]} cannot be a CSV column — flatten it`);
  }
  for (const k of ['oneOf', 'anyOf', 'if', 'not']) {
    if (prop[k])
      throw new Error(`${where}: "${k}" has no Table Schema equivalent`);
  }

  const bad = (prop.examples || []).find((e) => !Number.isInteger(e));
  if (type[0] === 'integer' && bad !== undefined)
    throw new Error(
      `${where}: example ${JSON.stringify(bad)} is not a whole number; set integer examples in the contract`,
    );

  const field = { name, type: type[0] };
  if (prop.title) field.title = prop.title;
  if (prop.description) field.description = prop.description;
  if (prop.examples?.length) field.example = String(prop.examples[0]);

  if (type[0] === 'string') {
    if (FORMAT_TYPES[prop.format]) field.type = FORMAT_TYPES[prop.format];
    else if (STRING_FORMATS[prop.format])
      field.format = STRING_FORMATS[prop.format];
  }

  const c = {};
  if (required) c.required = true;
  if (prop.enum) c.enum = prop.enum;
  if (prop.const !== undefined) c.enum = [prop.const];
  for (const k of ['minLength', 'maxLength', 'minimum', 'maximum']) {
    if (prop[k] !== undefined) c[k] = prop[k];
  }
  // JSON Schema patterns match anywhere; Table Schema ones must match the whole value.
  if (prop.pattern !== undefined)
    c.pattern = `[\\s\\S]*(?:${prop.pattern})[\\s\\S]*`;
  for (const k of ['exclusiveMinimum', 'exclusiveMaximum']) {
    if (prop[k] !== undefined) {
      throw new Error(
        `${where}: ${k} is not in Table Schema v1 — use minimum/maximum`,
      );
    }
  }
  if (Object.keys(c).length) field.constraints = c;
  return field;
}

export function toTableSchema(name, schema) {
  const props = schema.properties || {};
  const required = new Set(schema.required || []);
  const columns = schema['x-csv-columns'] || Object.keys(props);
  const csv = schema['x-csv'] || {};
  const mustFill = [
    ...new Set([...required, ...[].concat(csv.primaryKey || [])]),
  ];
  const notColumns = mustFill.filter((c) => !columns.includes(c));
  if (notColumns.length)
    throw new Error(
      `${name}: required or primary key but not a column: ${notColumns.join(', ')}`,
    );
  const table = {
    $schema: 'https://specs.frictionlessdata.io/schemas/table-schema.json',
    title: schema.title,
    description: schema.description,
    fields: columns.map((col) =>
      toField(col, props[col], required.has(col), name),
    ),
    missingValues: [''],
  };
  // After the fields, so an undefined column gets toField's clearer error.
  // The sample file must pass its own contract, so these cells need a value.
  const noExamples = mustFill.filter((c) => !props[c]?.examples?.length);
  if (noExamples.length)
    throw new Error(
      `${name}: required or primary key column needs examples: ${noExamples.join(', ')}`,
    );
  if (csv.primaryKey) table.primaryKey = csv.primaryKey;
  return table;
}

// ---------- sample file ----------

function csvCell(v, delimiter) {
  const s = v === undefined ? '' : String(v);
  return s.includes(delimiter) || /["\n\r]/.test(s)
    ? `"${s.replace(/"/g, '""')}"`
    : s;
}

// Row i takes the i-th example of each column (cycling). Row count = fewest
// examples among key/required columns (max 3), so keys stay unique.
export function sampleCsv(table, props, delimiter = ',') {
  const examples = (f) => props[f.name]?.examples ?? [];
  const keyCols = new Set([
    ...[].concat(table.primaryKey || []),
    ...table.fields.filter((f) => f.constraints?.required).map((f) => f.name),
  ]);
  const counts = table.fields
    .filter((f) => keyCols.has(f.name))
    .map((f) => examples(f).length);
  const rowCount = Math.min(3, ...counts); // toTableSchema ensures each count >= 1
  const lines = [table.fields.map((f) => f.name).join(delimiter)];
  for (let i = 0; i < rowCount; i += 1) {
    lines.push(
      table.fields
        .map((f) => {
          const ex = examples(f);
          return csvCell(ex.length ? ex[i % ex.length] : '', delimiter);
        })
        .join(delimiter),
    );
  }
  return `${lines.join('\n')}\n`;
}

// ---------- plain-language descriptions ----------

const DELIMITERS = {
  ',': 'commas',
  ';': 'semicolons',
  '\t': 'tabs',
  '|': 'pipes',
};

/** File-wide rules, only those that apply to this file's columns. */
export function fileRules(table, delimiter = ',') {
  const types = new Set(table.fields.map((f) => f.type));
  const keys = [].concat(table.primaryKey || []);
  const rules = [
    'The first row is the header, with the column names in the order above.',
    `Values are separated by ${DELIMITERS[delimiter] || `\`${delimiter}\``} (\`${delimiter}\`). Wrap a value in double quotes if it contains \`${delimiter}\`, a quote or a line break.`,
    'An empty cell means no value. Only optional columns may be empty.',
  ];
  if (types.has('number') || types.has('integer'))
    rules.push(
      'Numbers use a dot for decimals and no thousands separators: `1299.5`, not `1.299,50`.',
    );
  if (types.has('datetime'))
    rules.push(
      'Dates and times use ISO 8601, ideally with a time zone: `2026-12-15T08:00:00Z`.',
    );
  else if (types.has('date')) rules.push('Dates use ISO 8601: `2026-12-15`.');
  if (keys.length)
    rules.push(
      `Each ${keys.map((k) => `\`${k}\``).join(' + ')} appears only once.`,
    );
  return rules;
}

// ---------- docs page ----------

const md = (s = '') =>
  String(s)
    .replace(/\|/g, '\\|')
    .replace(/[{}<>]/g, (ch) => `&#${ch.charCodeAt(0)};`)
    .replace(/\n/g, ' ');

/**
 * Plain MDX page, same shape as the schema docs: frontmatter with edit URL,
 * optional top partial after the description and bottom partial at the end.
 * partials: { top?: importPath, bottom?: importPath }
 */
export function renderCsvDoc({
  name,
  schema,
  table,
  sample,
  editUrl,
  assetsUrl,
  partials = {},
}) {
  const csv = schema['x-csv'] || {};
  const delimiter = csv.delimiter || ',';
  const title = schema.title || name;
  const separated =
    delimiter === ',' ? 'comma-separated' : `separated by \`${delimiter}\``;
  // Same columns and constraint wording as the schema docs' properties table.
  const props = schema.properties || {};
  const required = new Set(schema.required || []);
  const keys = new Set([].concat(table.primaryKey || []));
  // MDX keeps code spans literal; only | needs escaping inside a table.
  const code = (v) => `\`${String(v).replace(/\|/g, '\\|')}\``;
  const rows = table.fields.map((f) => {
    const prop = props[f.name] || {};
    const constraints = [
      ...getConstraints(prop, required.has(f.name)),
      ...(keys.has(f.name) ? ['unique'] : []),
    ];
    const examples = (prop.examples || []).map(code).join(', ');
    // non-breaking space keeps "minimum: 0" on one line in narrow cells
    const constraint = (c) => code(c.replace(': ', ':\u00a0'));
    return `| \`${f.name}\` | ${prop.type} | ${constraints.map(constraint).join('<br/>')} | ${examples} | ${md(prop.description)} |`;
  });

  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    schema.description && `description: ${JSON.stringify(schema.description)}`,
    `sidebar_label: ${JSON.stringify(title)}`,
    editUrl && `custom_edit_url: ${editUrl}`,
    '---',
    '',
    partials.top && `import TopPartial from '${partials.top}';`,
    partials.bottom && `import BottomPartial from '${partials.bottom}';`,
    (partials.top || partials.bottom) && '',
    `# ${md(title)}`,
    '',
    schema.description && `${md(schema.description)}\n`,
    partials.top && '<TopPartial />\n',
    `**File:** \`${csv.fileName || `${name}.csv`}\` · ${separated} · UTF-8 · [download example](pathname://${assetsUrl}/${name}.sample.csv)`,
    '',
    '## Example',
    '',
    `\`\`\`csv title="${name}.sample.csv"`,
    sample.trimEnd(),
    '```',
    '',
    '## Columns',
    '',
    'Columns appear in this order.',
    '',
    '| Column | Type | Constraints | Examples | Description |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    '## File rules',
    '',
    ...fileRules(table, delimiter).map((r) => `- ${r}`),
    '',
    partials.bottom && '\n<BottomPartial />',
    '',
  ]
    .filter((line) => typeof line === 'string')
    .join('\n');
}

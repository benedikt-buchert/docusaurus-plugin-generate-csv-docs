import $RefParser from '@apidevtools/json-schema-ref-parser';
import mergeAllOf from 'json-schema-merge-allof';
import fs from 'fs';
import path from 'path';
import { getPathsForVersion } from 'docusaurus-plugin-generate-schema-docs/helpers/path-helpers.js';
import { toTableSchema, sampleCsv, renderCsvDoc } from './helpers/csvDocs.js';
import { localRefOptions } from './helpers/localRefs.js';

export const CONTRACTS_DIR = 'data-contracts';

/** static/table-schemas/<next|version>, or static/table-schemas when unversioned. */
export function assetsUrlFor(version) {
  if (!version) return '/table-schemas';
  return `/table-schemas/${version === 'current' ? 'next' : version}`;
}

// Edit links are relative to the repo root: the nearest folder with .git.
// No .git (e.g. a Docker build): the site folder; set editUrlBase to add a subfolder.
function repoRoot(siteDir) {
  for (let dir = siteDir; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, '.git'))) return dir;
    if (dir === path.dirname(dir)) return siteDir;
  }
}

async function loadFlatSchema(file) {
  const schema = await new $RefParser().dereference(file, localRefOptions);
  return mergeAllOf(schema, {
    ignoreAdditionalProperties: true,
    resolvers: {
      // The contract's own examples replace the component's instead of adding to them.
      examples: (values) => values[0],
      // integer narrows number (a CSV contract tightening a shared component)
      type(values) {
        const types = new Set(values.flat());
        if (types.size === 2 && types.has('integer') && types.has('number'))
          return 'integer';
        if (types.size === 1) return [...types][0];
        throw new Error(`incompatible types ${[...types].join(' / ')}`);
      },
    },
  });
}

/**
 * Generate Table Schemas, sample files and docs pages for one docs version.
 * Returns the contract names it generated. Throws if any contract is invalid.
 */
export default async function generateCsvDocs({
  siteDir,
  version,
  organizationName,
  projectName,
  editUrlBase,
  section = 'data-contracts',
  label = 'Data Contracts',
}) {
  // The section folder is deleted and rewritten: plain folder names only, no leading _ (Docusaurus skips those), never docs/partials.
  if (!/^[a-z0-9-][\w-]*(\/[a-z0-9-][\w-]*)*$/i.test(section) || section.split('/')[0].toLowerCase() === 'partials')
    throw new Error(
      `section must be a folder name like "data-contracts", not "partials" and not starting with "_", got ${JSON.stringify(section)}`,
    );
  const { schemaDir, outputDir } = getPathsForVersion(version, siteDir);
  const contractsDir = path.join(schemaDir, CONTRACTS_DIR);
  if (!fs.existsSync(contractsDir)) return [];

  const assetsUrl = assetsUrlFor(version);
  const assetsDir = path.join(siteDir, 'static', assetsUrl);
  const docsDir = path.join(outputDir, section);
  const partialsDir = path.join(outputDir, 'partials', section);
  // No repo host configured: no edit link rather than a broken one.
  const editBase = (
    editUrlBase ||
    (organizationName &&
      `https://github.com/${organizationName}/${projectName}/edit/main`) ||
    ''
  ).replace(/\/+$/, '');
  const root = repoRoot(siteDir);
  const toPosix = (p) => p.split(path.sep).join('/');
  const partial = (file) =>
    fs.existsSync(path.join(partialsDir, file))
      ? `@site/${toPosix(path.relative(siteDir, path.join(partialsDir, file)))}`
      : undefined;

  const files = fs
    .readdirSync(contractsDir)
    .filter((f) => f.endsWith('.json'))
    .sort();
  const pages = [];
  const errors = [];
  for (const file of files) {
    const name = path.basename(file, '.json');
    try {
      const sourcePath = path.join(contractsDir, file);
      const schema = await loadFlatSchema(sourcePath);
      const table = toTableSchema(name, schema);
      const sample = sampleCsv(
        table,
        schema.properties || {},
        schema['x-csv']?.delimiter || ',',
      );
      const editUrl =
        editBase && `${editBase}/${toPosix(path.relative(root, sourcePath))}`;
      pages.push({
        name,
        table,
        sample,
        page: renderCsvDoc({
          name,
          schema,
          table,
          sample,
          editUrl,
          assetsUrl,
          partials: {
            top: partial(`_${name}.mdx`),
            bottom: partial(`_${name}_bottom.mdx`),
          },
        }),
      });
    } catch (e) {
      errors.push(`${name}: ${e.message}`);
    }
  }
  if (errors.length)
    throw new Error(`Invalid CSV contracts:\n${errors.join('\n')}`);

  // Only ever delete what this plugin writes: refuse a folder with other files in it.
  const foreign = fs.existsSync(docsDir)
    ? fs
        .readdirSync(docsDir, { withFileTypes: true })
        .filter(
          (e) =>
            !e.isFile() ||
            !(
              e.name.endsWith('.mdx') ||
              ['_category_.json', '.DS_Store', 'Thumbs.db'].includes(e.name)
            ),
        )
        .map((e) => e.name)
    : [];
  if (foreign.length)
    throw new Error(
      `${path.relative(siteDir, docsDir)} holds files this plugin did not write (${foreign.join(', ')}). Pick another section or move them.`,
    );
  // Write only once every contract is valid, so a broken one never leaves half a section.
  fs.rmSync(assetsDir, { recursive: true, force: true });
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.rmSync(docsDir, { recursive: true, force: true });
  fs.mkdirSync(docsDir, { recursive: true });
  fs.writeFileSync(
    path.join(docsDir, '_category_.json'),
    `${JSON.stringify({ label }, null, 2)}\n`,
  );
  for (const { name, table, sample, page } of pages) {
    fs.writeFileSync(
      path.join(assetsDir, `${name}.tableschema.json`),
      `${JSON.stringify(table, null, 2)}\n`,
    );
    fs.writeFileSync(path.join(assetsDir, `${name}.sample.csv`), sample);
    fs.writeFileSync(path.join(docsDir, `${name}.mdx`), page);
  }
  return pages.map((p) => p.name);
}

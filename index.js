import fs from 'fs';
import path from 'path';
import generateCsvDocs, { CONTRACTS_DIR } from './generateCsvDocs.js';
import { validateCsv } from './validateCsv.js';

/**
 * Docusaurus plugin: CSV contracts written as JSON Schema in
 * static/schemas/<version>/csv/ become Frictionless Table Schemas, sample
 * files and docs pages. Versioning and partials work like
 * docusaurus-plugin-generate-schema-docs.
 *
 * Options: section ('csv-reference'), label ('CSV Reference'), editUrlBase.
 */
export default async function pluginGenerateCsvDocs(context, options = {}) {
  const { siteDir } = context;
  const { organizationName, projectName } = context.siteConfig;
  const { section, label, editUrlBase } = options;
  const versionsJsonPath = path.join(siteDir, 'versions.json');
  const isVersioned = fs.existsSync(versionsJsonPath);

  const generate = (version) =>
    generateCsvDocs({
      siteDir,
      version,
      organizationName,
      projectName,
      editUrlBase,
      section,
      label,
    });

  const generateAll = async () => {
    if (!isVersioned) return generate(undefined);
    const versions = JSON.parse(fs.readFileSync(versionsJsonPath, 'utf8'));
    for (const version of versions) await generate(version);
    return generate('current');
  };

  return {
    name: 'docusaurus-plugin-generate-csv-docs',

    getPathsToWatch() {
      return [
        path.join(
          siteDir,
          'static/schemas',
          isVersioned ? 'next' : '',
          CONTRACTS_DIR,
        ),
      ];
    },

    async loadContent() {
      await generateAll();
    },

    extendCli(cli) {
      cli
        .command('generate-csv-docs')
        .description(
          'Generate Table Schemas, sample files and docs pages from CSV contracts',
        )
        .action(async () => {
          await generateAll();
          console.log('✅ CSV docs generated');
        });

      cli
        .command('validate-csv [contract] [file]')
        .description(
          'Check a CSV file against a contract with Frictionless; without arguments, check every sample file',
        )
        .option(
          '--docs-version <version>',
          'docs version of the contract (default: next)',
        )
        .action((contract, file, opts = {}) => {
          const version =
            opts.docsVersion || (isVersioned ? 'current' : undefined);
          if (!validateCsv({ siteDir, version, contract, file }))
            process.exit(1);
        });
    },
  };
}

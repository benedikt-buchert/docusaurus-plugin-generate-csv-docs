import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getPathsForVersion } from 'docusaurus-plugin-generate-schema-docs/helpers/path-helpers.js';
import { assetsUrlFor, CONTRACTS_DIR } from './generateCsvDocs.js';

// Frictionless guesses the delimiter; pass the contract's so a file with the
// wrong separator fails instead of slipping through.
export function frictionlessArgs(csvFile, tableSchemaPath, delimiter) {
  return [
    'validate',
    csvFile,
    '--schema',
    tableSchemaPath,
    '--trusted',
    '--dialect',
    JSON.stringify({ delimiter }),
  ];
}

const defaultRun = (cmd, args) => spawnSync(cmd, args, { stdio: 'inherit' });

/**
 * Check a CSV file against a contract's generated Table Schema with the
 * Frictionless CLI (pip install frictionless). Without a contract, checks every
 * generated sample file. Returns true when everything is valid.
 */
export function validateCsv({
  siteDir,
  version,
  contract,
  file,
  run = defaultRun,
}) {
  const { schemaDir } = getPathsForVersion(version, siteDir);
  const assetsDir = path.join(siteDir, 'static', assetsUrlFor(version));

  let cliMissing = false;
  const check = (name, csvFile) => {
    const tableSchema = path.join(assetsDir, `${name}.tableschema.json`);
    const source = path.join(schemaDir, CONTRACTS_DIR, `${name}.json`);
    if (!fs.existsSync(tableSchema) || !fs.existsSync(source)) {
      console.error(
        `❌ Unknown CSV contract "${name}". Run docusaurus generate-data-contract-docs first.`,
      );
      return false;
    }
    const delimiter =
      JSON.parse(fs.readFileSync(source, 'utf8'))['x-csv']?.delimiter || ',';
    const result = run(
      'frictionless',
      frictionlessArgs(csvFile, tableSchema, delimiter),
    );
    if (result.error) {
      cliMissing = true;
      console.error(
        '❌ Frictionless CLI not found. Install it with: pip install frictionless',
      );
      return false;
    }
    return result.status === 0;
  };

  if (contract && !file) {
    console.error(
      `❌ Give a file to check: docusaurus validate-data-contract ${contract} path/to/file.csv`,
    );
    return false;
  }
  if (contract) return check(contract, file);
  if (!fs.existsSync(assetsDir)) return true; // no CSV contracts yet
  // Check every sample, so each broken one is reported; stop only if the CLI is missing.
  let ok = true;
  for (const f of fs.readdirSync(assetsDir)) {
    if (!f.endsWith('.tableschema.json')) continue;
    const name = f.replace('.tableschema.json', '');
    ok = check(name, path.join(assetsDir, `${name}.sample.csv`)) && ok;
    if (cliMissing) break;
  }
  return ok;
}

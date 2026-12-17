import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import generateCsvDocs from '../generateCsvDocs';
import { validateCsv } from '../validateCsv';

// Runs the real Frictionless CLI on what the plugin generates. Skipped when the
// CLI is missing, except in CI (REQUIRE_FRICTIONLESS=1), where it must run.
const hasCli = !spawnSync('frictionless', ['--version']).error;
const suite =
  hasCli || process.env.REQUIRE_FRICTIONLESS ? describe : describe.skip;

const component = {
  $id: 'https://example.com/schemas/components/product.json',
  type: 'object',
  properties: {
    id: { type: 'string', examples: ['SKU_1', 'SKU_2'] },
    quantity: { type: 'number', examples: [1.5, 2] },
  },
};
const contract = {
  title: 'Feed',
  'x-csv': { delimiter: ';', primaryKey: ['id'] },
  allOf: [{ $ref: '../components/product.json' }],
  properties: {
    id: { pattern: '^SKU_[0-9]+$' },
    quantity: { type: 'integer', minimum: 0, examples: [1, 2] },
    code: { type: 'string', pattern: '[0-9]', examples: ['a7', 'b8'] },
    in_stock: { type: 'boolean', examples: [true, false] },
    updated_at: {
      type: 'string',
      format: 'date-time',
      examples: ['2026-12-15T08:00:00Z'],
    },
  },
  required: ['id', 'quantity', 'in_stock'],
  'x-csv-columns': ['id', 'quantity', 'code', 'in_stock', 'updated_at'],
};

let siteDir;
const write = (rel, data) => {
  const file = path.join(siteDir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof data === 'string' ? data : JSON.stringify(data));
  return file;
};
const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });

beforeEach(() => {
  siteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-frictionless-'));
});
afterEach(() => fs.rmSync(siteDir, { recursive: true, force: true }));

suite('Frictionless and the generated Table Schema agree', () => {
  it('accepts the generated sample file', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);
    await generateCsvDocs({ siteDir, organizationName: 'o', projectName: 'p' });

    expect(validateCsv({ siteDir, run })).toBe(true);
  });

  // Baseline for the reject cases below: the same file with a valid row passes.
  it('accepts the hand-written base file with a valid row', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);
    await generateCsvDocs({ siteDir, organizationName: 'o', projectName: 'p' });
    const file = write(
      'good.csv',
      'id;quantity;code;in_stock;updated_at\nSKU_1;1;a7;true;\nSKU_3;2;c9;false;2026-12-15T08:00:00Z\n',
    );

    expect(validateCsv({ siteDir, contract: 'feed', file, run })).toBe(true);
  });

  it.each([
    ['a non-integer quantity', 'SKU_3;1.5;a7;true;'],
    ['an id that breaks the pattern', 'X_3;1;a7;true;'],
    ['a code with no digit', 'SKU_3;1;ab;true;'],
    ['yes as a boolean', 'SKU_3;1;a7;yes;'],
    ['a date without time', 'SKU_3;1;a7;true;2026-12-15'],
    ['a duplicate key', 'SKU_1;1;a7;true;'],
    ['commas instead of semicolons', null],
  ])('rejects %s', async (_, row) => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);
    await generateCsvDocs({ siteDir, organizationName: 'o', projectName: 'p' });
    const csv =
      row === null
        ? 'id,quantity,code,in_stock,updated_at\nSKU_1,1,a7,true,\n'
        : `id;quantity;code;in_stock;updated_at\nSKU_1;1;a7;true;\n${row}\n`;
    const file = write('bad.csv', csv);

    expect(validateCsv({ siteDir, contract: 'feed', file, run })).toBe(false);
  });
});

import fs from 'fs';
import os from 'os';
import path from 'path';
import plugin from '../index';
import generateCsvDocs from '../generateCsvDocs';

jest.mock('../generateCsvDocs', () => ({
  __esModule: true,
  default: jest.fn(async () => []),
  assetsUrlFor: jest.requireActual('../generateCsvDocs').assetsUrlFor,
  CONTRACTS_DIR: 'data-contracts',
}));

const context = (siteDir) => ({
  siteDir,
  siteConfig: { organizationName: 'org', projectName: 'repo' },
});

let siteDir;
beforeEach(() => {
  siteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-plugin-'));
  generateCsvDocs.mockClear();
});
afterEach(() => fs.rmSync(siteDir, { recursive: true, force: true }));

it('generates every version and "current" on load, like the schema docs', async () => {
  fs.writeFileSync(path.join(siteDir, 'versions.json'), '["1.1.0","1.0.0"]');
  const instance = await plugin(context(siteDir), { label: 'Files' });

  await instance.loadContent();

  expect(generateCsvDocs.mock.calls.map(([o]) => o.version)).toEqual([
    '1.1.0',
    '1.0.0',
    'current',
  ]);
  expect(generateCsvDocs.mock.calls[0][0]).toMatchObject({
    siteDir,
    organizationName: 'org',
    projectName: 'repo',
    label: 'Files',
  });
  expect(instance.getPathsToWatch()).toEqual([
    path.join(siteDir, 'static/schemas/next'),
  ]);
});

it('generates once without a version on an unversioned site', async () => {
  const instance = await plugin(context(siteDir), {});
  await instance.loadContent();
  expect(generateCsvDocs.mock.calls.map(([o]) => o.version)).toEqual([
    undefined,
  ]);
  expect(instance.getPathsToWatch()).toEqual([
    path.join(siteDir, 'static/schemas'),
  ]);
});

it('adds generate-data-contract-docs and validate-data-contract commands', async () => {
  const instance = await plugin(context(siteDir), {});
  const commands = [];
  const cli = {
    command(name) {
      commands.push(name);
      return cli;
    },
    description: () => cli,
    option: () => cli,
    action: () => cli,
  };
  instance.extendCli(cli);
  expect(commands).toEqual([
    'generate-data-contract-docs',
    'validate-data-contract [contract] [file]',
  ]);
});

import fs from 'fs';
import os from 'os';
import path from 'path';
import generateCsvDocs from '../generateCsvDocs';

const component = {
  $id: 'https://example.com/schemas/components/product.json',
  type: 'object',
  properties: {
    id: { type: 'string', description: 'Product ID.', examples: ['A1', 'B2'] },
    price: { type: 'number', description: 'Unit price.', examples: [9.5, 3] },
  },
};

const contract = {
  $id: 'https://example.com/schemas/data-contracts/feed.json',
  title: 'Feed CSV',
  description: 'One row per product.',
  'x-csv': { fileName: 'feed.csv', primaryKey: ['id'] },
  allOf: [{ $ref: '../components/product.json' }],
  properties: { price: { minimum: 0 } },
  required: ['id', 'price'],
  'x-csv-columns': ['id', 'price'],
};

let siteDir;
const write = (rel, data) => {
  const file = path.join(siteDir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(
    file,
    typeof data === 'string' ? data : JSON.stringify(data),
  );
};
const read = (rel) => fs.readFileSync(path.join(siteDir, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(siteDir, rel));
const base = () => ({
  siteDir,
  organizationName: 'org',
  projectName: 'repo',
});

beforeEach(() => {
  siteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'csv-docs-'));
});
afterEach(() => fs.rmSync(siteDir, { recursive: true, force: true }));

describe('generateCsvDocs', () => {
  it('writes Table Schema, sample and page for an unversioned site', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);

    const result = await generateCsvDocs(base());

    expect(result).toEqual(['feed']);
    const table = JSON.parse(
      read('static/table-schemas/feed.tableschema.json'),
    );
    expect(table.fields.map((f) => f.name)).toEqual(['id', 'price']);
    expect(read('static/table-schemas/feed.sample.csv')).toBe(
      'id,price\nA1,9.5\nB2,3\n',
    );
    const page = read('docs/data-contracts/feed.mdx');
    expect(page).toContain('# Feed CSV');
    expect(page).toContain('(pathname:///table-schemas/feed.sample.csv)');
    expect(page).toContain(
      'custom_edit_url: https://github.com/org/repo/edit/main/',
    );
    expect(page).toMatch(
      /custom_edit_url: .*\/static\/schemas\/data-contracts\/feed\.json\n/,
    );
    expect(JSON.parse(read('docs/data-contracts/_category_.json'))).toEqual({
      label: 'Data Contracts',
    });
  });

  it.each([
    ['at the repo root', '', 'static/schemas/data-contracts/feed.json'],
    ['in a subfolder', 'demo', 'demo/static/schemas/data-contracts/feed.json'],
  ])('links the source file for a site %s', async (_, sub, file) => {
    fs.mkdirSync(path.join(siteDir, '.git'));
    write(`${sub}/static/schemas/components/product.json`, component);
    write(`${sub}/static/schemas/data-contracts/feed.json`, contract);

    await generateCsvDocs({ ...base(), siteDir: path.join(siteDir, sub) });

    expect(read(`${sub}/docs/data-contracts/feed.mdx`)).toContain(
      `custom_edit_url: https://github.com/org/repo/edit/main/${file}\n`,
    );
  });

  it('links relative to the site when there is no .git', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);

    await generateCsvDocs(base());

    expect(read('docs/data-contracts/feed.mdx')).toContain(
      'custom_edit_url: https://github.com/org/repo/edit/main/static/schemas/data-contracts/feed.json\n',
    );
  });

  it('writes no edit link without editUrlBase or organizationName', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);

    await generateCsvDocs({ siteDir });

    expect(read('docs/data-contracts/feed.mdx')).not.toContain('custom_edit_url');
  });

  it('uses the version folders like the schema docs', async () => {
    write('versions.json', ['1.0.0']);
    write('static/schemas/next/components/product.json', component);
    write('static/schemas/next/data-contracts/feed.json', contract);
    write('static/schemas/1.0.0/components/product.json', component);
    write('static/schemas/1.0.0/data-contracts/feed.json', contract);

    await generateCsvDocs({ ...base(), version: 'current' });
    await generateCsvDocs({ ...base(), version: '1.0.0' });

    expect(read('docs/data-contracts/feed.mdx')).toContain(
      'pathname:///table-schemas/next/feed.sample.csv',
    );
    expect(exists('static/table-schemas/next/feed.tableschema.json')).toBe(
      true,
    );
    expect(
      read('versioned_docs/version-1.0.0/data-contracts/feed.mdx'),
    ).toContain('pathname:///table-schemas/1.0.0/feed.sample.csv');
    expect(exists('static/table-schemas/1.0.0/feed.tableschema.json')).toBe(
      true,
    );
  });

  it('does nothing for a version without CSV contracts', async () => {
    write('docs/data-contracts/keep.mdx', 'hand-written');

    expect(await generateCsvDocs(base())).toEqual([]);
    expect(read('docs/data-contracts/keep.mdx')).toBe('hand-written');
  });

  it('includes scoped partials, like the schema docs', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);
    write('docs/partials/data-contracts/_feed.mdx', 'Top');
    write('docs/partials/data-contracts/_feed_bottom.mdx', 'Bottom');

    await generateCsvDocs(base());

    const page = read('docs/data-contracts/feed.mdx');
    expect(page).toContain(
      "import TopPartial from '@site/docs/partials/data-contracts/_feed.mdx';",
    );
    expect(page).toContain(
      "import BottomPartial from '@site/docs/partials/data-contracts/_feed_bottom.mdx';",
    );
  });

  it('honours the section, label and editUrlBase options', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);

    await generateCsvDocs({
      ...base(),
      section: 'files',
      label: 'Files',
      editUrlBase: 'https://git.example.com/edit/',
    });

    expect(JSON.parse(read('docs/files/_category_.json'))).toEqual({
      label: 'Files',
    });
    expect(read('docs/files/feed.mdx')).toMatch(
      /custom_edit_url: https:\/\/git\.example\.com\/edit\/.*static\/schemas\/data-contracts\/feed\.json\n/,
    );
  });

  it.each(['', '.', '../docs', 'a/../..', '/abs', 'partials', 'Partials', 'partials/x', '_csv', 'ref/_csv'])(
    'refuses section %j so docs/ is never deleted',
    async (section) => {
      write('static/schemas/components/product.json', component);
      write('static/schemas/data-contracts/feed.json', contract);
      write('docs/intro.md', 'keep');

      await expect(generateCsvDocs({ ...base(), section })).rejects.toThrow(
        'section must be a folder name',
      );
      expect(read('docs/intro.md')).toBe('keep');
    },
  );

  it('refuses to delete a section folder with files it did not write', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);
    write('docs/guides/intro.md', 'keep');
    write('static/table-schemas/feed.sample.csv', 'old');

    await expect(
      generateCsvDocs({ ...base(), section: 'guides' }),
    ).rejects.toThrow('holds files this plugin did not write (intro.md)');
    expect(read('docs/guides/intro.md')).toBe('keep');
    // refused before anything is deleted, so the last good output stays
    expect(read('static/table-schemas/feed.sample.csv')).toBe('old');
  });

  it('accepts a nested section', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);

    await generateCsvDocs({ ...base(), section: 'reference/csv' });

    expect(exists('docs/reference/csv/feed.mdx')).toBe(true);
  });

  it('removes pages and files of deleted contracts', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', contract);
    write('docs/data-contracts/old.mdx', 'stale');
    write('docs/data-contracts/.DS_Store', ''); // Finder metadata must not block generation
    write('static/table-schemas/old.tableschema.json', '{}');
    write('static/table-schemas/old.sample.csv', 'a');

    await generateCsvDocs(base());

    expect(exists('docs/data-contracts/old.mdx')).toBe(false);
    expect(
      fs.readdirSync(path.join(siteDir, 'static/table-schemas')).sort(),
    ).toEqual(['feed.sample.csv', 'feed.tableschema.json']);
  });

  it('lets a contract narrow a shared number column to integer', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', {
      ...contract,
      properties: { price: { type: 'integer', examples: [9, 3] } },
    });

    await generateCsvDocs(base());

    const table = JSON.parse(
      read('static/table-schemas/feed.tableschema.json'),
    );
    expect(table.fields.find((f) => f.name === 'price').type).toBe('integer');
    // the contract's examples replace the component's 9.5
    expect(read('static/table-schemas/feed.sample.csv')).toBe(
      'id,price\nA1,9\nB2,3\n',
    );
  });

  it('refuses an integer column that keeps a decimal example', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', {
      ...contract,
      properties: { price: { type: 'integer' } },
    });

    await expect(generateCsvDocs(base())).rejects.toThrow(
      'feed.price: example 9.5 is not a whole number',
    );
  });

  it('refuses a contract that changes a column to another type', async () => {
    write('static/schemas/components/product.json', component);
    write('static/schemas/data-contracts/feed.json', {
      ...contract,
      properties: { price: { type: 'string' } },
    });

    await expect(generateCsvDocs(base())).rejects.toThrow(
      'feed: incompatible types',
    );
  });

  it('fails with every broken contract named', async () => {
    write('static/schemas/data-contracts/a.json', {
      properties: { tags: { type: 'array' } },
      'x-csv-columns': ['tags'],
    });
    write('static/schemas/data-contracts/b.json', { 'x-csv-columns': ['missing'] });

    await expect(generateCsvDocs(base())).rejects.toThrow(
      /a: a\.tags: array cannot be a CSV column[\s\S]*b: b\.missing: column is not defined/,
    );
  });
});

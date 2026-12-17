import {
  toTableSchema,
  sampleCsv,
  fileRules,
  renderCsvDoc,
} from '../helpers/csvDocs.js';

const schema = {
  title: 'Product Feed CSV',
  description: 'Each row is one product.',
  'x-csv': {
    fileName: 'product_feed_YYYYMMDD.csv',
    delimiter: ',',
    primaryKey: ['item_id'],
  },
  'x-csv-columns': [
    'item_id',
    'price',
    'quantity',
    'in_stock',
    'updated_at',
    'note',
  ],
  required: ['item_id', 'price'],
  properties: {
    item_id: {
      type: 'string',
      description: 'Product ID.',
      examples: ['A1', 'B2'],
    },
    price: {
      type: 'number',
      minimum: 0,
      description: 'Price | per unit.',
      examples: [10.5, 3],
    },
    quantity: { type: 'integer', examples: [1] },
    in_stock: { type: 'boolean', examples: [true, false] },
    updated_at: {
      type: 'string',
      format: 'date-time',
      examples: ['2026-12-15T08:00:00Z'],
    },
    note: {
      type: 'string',
      description: 'Free text, may contain a comma.',
      examples: ['red, large'],
    },
  },
};

describe('toTableSchema', () => {
  const table = toTableSchema('product-feed', schema);

  it('keeps column order and maps types', () => {
    expect(table.fields.map((f) => [f.name, f.type])).toEqual([
      ['item_id', 'string'],
      ['price', 'number'],
      ['quantity', 'integer'],
      ['in_stock', 'boolean'],
      ['updated_at', 'datetime'],
      ['note', 'string'],
    ]);
    expect(table.primaryKey).toEqual(['item_id']);
  });

  it('turns required and constraints into Table Schema constraints', () => {
    expect(table.fields[1].constraints).toEqual({ required: true, minimum: 0 });
  });

  it('refuses things a CSV cannot hold', () => {
    const nested = {
      properties: { tags: { type: 'array' } },
      'x-csv-columns': ['tags'],
    };
    expect(() => toTableSchema('x', nested)).toThrow(
      'x.tags: array cannot be a CSV column',
    );
  });

  it('refuses a primary key that is not a column', () => {
    const typo = { ...schema, 'x-csv': { primaryKey: ['sku'] } };
    expect(() => toTableSchema('x', typo)).toThrow(
      'x: required or primary key but not a column: sku',
    );
  });

  it('refuses a required or key column without examples', () => {
    const noExamples = {
      required: ['a'],
      'x-csv': { primaryKey: ['b'] },
      'x-csv-columns': ['a', 'b'],
      properties: { a: { type: 'string' }, b: { type: 'string' } },
    };
    expect(() => toTableSchema('x', noExamples)).toThrow(
      'x: required or primary key column needs examples: a, b',
    );
  });

  it('reports a misspelled property as undefined, not as missing examples', () => {
    const typo = {
      required: ['sku'],
      'x-csv-columns': ['sku'],
      properties: { SKU: { type: 'string', examples: ['A'] } },
    };
    expect(() => toTableSchema('x', typo)).toThrow(
      'x.sku: column is not defined in the schema',
    );
  });

  it('refuses a column without a type', () => {
    const untyped = {
      properties: { flag: { description: 'no type' } },
      'x-csv-columns': ['flag'],
    };
    expect(() => toTableSchema('x', untyped)).toThrow(
      'x.flag: needs exactly one type',
    );
  });

  // JSON Schema patterns match anywhere in the value; Table Schema patterns
  // must match the whole value. "a7" matches [0-9] in JSON Schema.
  it('keeps JSON Schema pattern meaning in the Table Schema', () => {
    const coded = {
      properties: { code: { type: 'string', pattern: '[0-9]' } },
      'x-csv-columns': ['code'],
    };
    const { pattern } = toTableSchema('x', coded).fields[0].constraints;
    const whole = new RegExp(`^(?:${pattern})$`);
    expect(['7', 'a7'].map((v) => whole.test(v))).toEqual([true, true]);
    expect(whole.test('ab')).toBe(false);
  });
});

describe('sampleCsv', () => {
  it('builds one row per example of the key columns and quotes where needed', () => {
    const table = toTableSchema('product-feed', schema);
    expect(sampleCsv(table, schema.properties, ',')).toBe(
      [
        'item_id,price,quantity,in_stock,updated_at,note',
        'A1,10.5,1,true,2026-12-15T08:00:00Z,"red, large"',
        'B2,3,1,false,2026-12-15T08:00:00Z,"red, large"',
        '',
      ].join('\n'),
    );
  });
});

describe('fileRules', () => {
  it('lists only the rules that apply to the columns in the file', () => {
    const table = toTableSchema('product-feed', schema);
    expect(fileRules(table, ',').length).toBe(6);
    const textOnly = { fields: [{ name: 'a', type: 'string' }] };
    expect(fileRules(textOnly, ';')).toEqual([
      'The first row is the header, with the column names in the order above.',
      'Values are separated by semicolons (`;`). Wrap a value in double quotes if it contains `;`, a quote or a line break.',
      'An empty cell means no value. Only optional columns may be empty.',
    ]);
  });
});

describe('renderCsvDoc', () => {
  const table = toTableSchema('product-feed', schema);
  const page = (partials = {}) =>
    renderCsvDoc({
      name: 'product-feed',
      schema,
      table,
      sample: sampleCsv(table, schema.properties, ','),
      editUrl:
        'https://github.com/o/p/edit/main/demo/static/schemas/next/data-contracts/product-feed.json',
      assetsUrl: '/table-schemas/next',
      partials,
    });

  it('links the generated files under assetsUrl', () => {
    expect(page()).toContain(
      '[download example](pathname:///table-schemas/next/product-feed.sample.csv)',
    );
  });

  it('does not show the validate-data-contract command', () => {
    expect(page()).not.toContain('validate-data-contract');
  });

  it('writes frontmatter like the schema docs', () => {
    expect(page()).toMatch(
      /^---\ntitle: "Product Feed CSV"\ndescription: "Each row is one product."\nsidebar_label: "Product Feed CSV"\ncustom_edit_url: https:\/\/github.com\/o\/p\/edit\/main\/demo\/static\/schemas\/next\/data-contracts\/product-feed.json\n---\n/,
    );
  });

  it('is plain Markdown: no imports or components without partials', () => {
    expect(page()).not.toMatch(/^import /m);
    expect(page()).not.toMatch(/<[A-Z]/);
  });

  it('shows the file, an example and a column table', () => {
    const md = page();
    expect(md).toContain('`product_feed_YYYYMMDD.csv`');
    expect(md).toContain(
      '```csv title="product-feed.sample.csv"\nitem_id,price',
    );
    // Same columns and constraint wording as the schema docs' properties table
    expect(md).toContain(
      '| Column | Type | Constraints | Examples | Description |',
    );
    expect(md).toContain(
      '| `item_id` | string | `required`<br/>`unique` | `A1`, `B2` | Product ID. |',
    );
    expect(md).toContain(
      '| `price` | number | `required`<br/>`minimum: 0` | `10.5`, `3` | Price \\| per unit. |',
    );
    expect(md).toContain(
      '| `updated_at` | string | `format: date-time` | `2026-12-15T08:00:00Z` |  |',
    );
    expect(md).toContain(
      '| `note` | string |  | `red, large` | Free text, may contain a comma. |',
    );
  });

  it('shows braces and angle brackets as written inside code', () => {
    const braces = {
      title: 'T',
      'x-csv-columns': ['code'],
      properties: {
        code: {
          type: 'string',
          pattern: '^[A-Z]{3}$',
          examples: ['<ABC>'],
          description: 'Use {curly} <b>',
        },
      },
    };
    const md = renderCsvDoc({
      name: 't',
      schema: braces,
      table: toTableSchema('t', braces),
      sample: 'code\nABC\n',
      assetsUrl: '/table-schemas',
    });
    expect(md).toContain(
      '| `code` | string | `pattern: /^[A-Z]{3}$/` | `<ABC>` | Use &#123;curly&#125; &#60;b&#62; |',
    );
  });

  it('escapes MDX characters in the title', () => {
    const md = renderCsvDoc({
      name: 't',
      schema: { ...schema, title: 'Feed {v2} <b>' },
      table,
      sample: 'item_id\nA1\n',
      assetsUrl: '/table-schemas',
    });
    expect(md).toContain('\n# Feed &#123;v2&#125; &#60;b&#62;\n');
    expect(md).toContain('title: "Feed {v2} <b>"');
  });

  it('places partials after the description and at the bottom', () => {
    const md = page({
      top: '@site/docs/partials/data-contracts/_product-feed.mdx',
      bottom: '@site/docs/partials/data-contracts/_product-feed_bottom.mdx',
    });
    expect(md).toContain(
      "import TopPartial from '@site/docs/partials/data-contracts/_product-feed.mdx';",
    );
    expect(md).toContain(
      "import BottomPartial from '@site/docs/partials/data-contracts/_product-feed_bottom.mdx';",
    );
    const order = [
      'Each row is one product.',
      '<TopPartial />',
      '## Example',
      '<BottomPartial />',
    ].map((s) => md.indexOf(s));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(md.trim().endsWith('<BottomPartial />')).toBe(true);
  });
});

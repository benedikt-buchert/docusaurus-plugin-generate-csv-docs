# docusaurus-plugin-generate-csv-docs

**[Live demo](https://benedikt-buchert.github.io/docusaurus-plugin-generate-csv-docs/)**

Docusaurus v3 plugin that documents and checks CSV files from **CSV contracts written in JSON Schema**.
Contracts can `$ref` the same components as your tracking schemas, so a CSV export, an API and the
dataLayer share one definition.

Sister plugin of [`docusaurus-plugin-generate-schema-docs`](https://github.com/benedikt-buchert/tracking_docs),
which it reuses for version paths and constraint formatting.

For each contract the plugin generates:

| Output                                                   | Used for                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| `docs/csv-reference/<name>.mdx`                          | The docs page                                                     |
| `static/table-schemas/<version>/<name>.tableschema.json` | [Frictionless](https://framework.frictionlessdata.io/) validation |
| `static/table-schemas/<version>/<name>.sample.csv`       | Example file, built from the schema `examples`                    |

## Install

```bash
npm install docusaurus-plugin-generate-csv-docs
```

```js
// docusaurus.config.js
plugins: [
  'docusaurus-plugin-generate-csv-docs',
  // or with options:
  // ['docusaurus-plugin-generate-csv-docs', { section: 'csv-reference', label: 'CSV Reference' }],
],
```

| Option        | Default                                        | Description                        |
| ------------- | ---------------------------------------------- | ---------------------------------- |
| `section`     | `csv-reference`                                | Docs folder and URL segment. Folder names only (`a/b` is fine), not `partials`, none starting with `_` |
| `label`       | `CSV Reference`                                | Sidebar label                      |
| `editUrlBase` | `https://github.com/<org>/<project>/edit/main` | Base for the "Edit this page" link. The file path after it is relative to the repo root (the folder with `.git`), or to the site folder when there is no `.git` |

The plugin owns `docs/<section>/` and `static/table-schemas/`: it deletes and rewrites them on every
start and build. Put your own text in [partials](#partials), not in those folders. If `docs/<section>/`
already holds files other than `.mdx` pages, `_category_.json`, `.DS_Store` or `Thumbs.db`, generation
stops instead of deleting them.

## Write a contract

Put one JSON Schema per CSV file in `static/schemas/next/csv/` (or `static/schemas/csv/` without versioning):

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "Product Feed CSV",
  "description": "The daily product export. Each row is one product.",
  "x-csv": {
    "fileName": "product_feed_YYYYMMDD.csv",
    "delimiter": ",",
    "primaryKey": ["item_id"]
  },
  "allOf": [{ "$ref": "../components/products.json" }],
  "properties": {
    "price": {
      "minimum": 0,
      "description": "Price of one unit after any discount."
    }
  },
  "required": ["item_id", "item_name", "price"],
  "x-csv-columns": ["item_id", "item_name", "price"]
}
```

- `x-csv-columns`: the columns, in file order.
- `x-csv`: file name, delimiter (default `,`) and primary key.
- Every required and primary key column needs `examples`, so the generated sample passes its own
  contract. Primary key columns must be listed in `x-csv-columns`.
- Properties in the contract override the referenced component, so you can tighten rules and rewrite
  descriptions for people working with the file.
- Every column needs exactly one type. Columns must be flat: objects, arrays, `oneOf`/`anyOf`/`if`/`not`
  and `exclusiveMinimum`/`exclusiveMaximum` are rejected, because Table Schema cannot express them.
  Generation fails and names every broken contract.

## Generated page

Plain MDX with the same frontmatter as the schema docs (title, description, edit link):

- the file name, format and a download link to the example
- the example file
- a column table: Column, Type, Constraints, Examples, Description (plus `unique` for primary key columns)
- the file rules that apply to the columns (delimiter and quoting, empty cells, numbers, dates, unique key)

Pages are regenerated on `docusaurus start` and `docusaurus build`, for every docs version.

## Partials

Same convention as the schema docs. Scoped partials only:

- `docs/partials/csv-reference/_<name>.mdx`: after the description
- `docs/partials/csv-reference/_<name>_bottom.mdx`: at the end of the page

## Commands

```bash
npx docusaurus generate-csv-docs                            # regenerate all versions
npx docusaurus validate-csv                                 # check every generated sample file
npx docusaurus validate-csv product-feed path/to/file.csv   # check a file
npx docusaurus validate-csv product-feed file.csv --docs-version 1.3.0
```

`validate-csv` needs the Frictionless CLI (`pip install frictionless`) and enforces the contract's
delimiter. Frictionless would otherwise guess it.

## Versioning

`docusaurus version-with-schemas <version>` (from the schema docs plugin) copies `static/schemas/next`,
including `csv/`, so the new version gets its own CSV pages and `static/table-schemas/<version>/` on
the next start or build.

## Develop

```bash
npm install
npm test
```

Demo site in `demo/`: `cd demo && npm install && npm start`.

## License

MIT

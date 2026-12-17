# docusaurus-plugin-generate-data-contract-docs

**[Live demo](https://benedikt-buchert.github.io/docusaurus-plugin-generate-data-contract-docs/)**

Docusaurus v3 plugin that documents and checks data from **data contracts written in JSON Schema**.
Contracts can `$ref` the same components as your tracking schemas, so a CSV export, an API and the
dataLayer share one definition.

Today it covers the schema part of a data contract for CSV files: columns, types, constraints and
examples, turned into a Frictionless Table Schema. Other tabular sources (database tables) and the
rest of a data contract (owner, SLAs, quality rules) can follow without a rename.

Sister plugin of [`docusaurus-plugin-generate-schema-docs`](https://github.com/benedikt-buchert/tracking_docs),
which it reuses for version paths and constraint formatting.

For each contract the plugin generates:

| Output                                                   | Used for                                                          |
| -------------------------------------------------------- | ----------------------------------------------------------------- |
| `docs/data-contracts/<name>.mdx`                          | The docs page                                                     |
| `static/table-schemas/<version>/<name>.tableschema.json` | [Frictionless](https://framework.frictionlessdata.io/) validation |
| `static/table-schemas/<version>/<name>.sample.csv`       | Example file, built from the schema `examples`                    |

## Install

```bash
npm install docusaurus-plugin-generate-data-contract-docs
```

```js
// docusaurus.config.js
plugins: [
  'docusaurus-plugin-generate-data-contract-docs',
  // or with options:
  // ['docusaurus-plugin-generate-data-contract-docs', { section: 'data-contracts', label: 'Data Contracts' }],
],
```

| Option        | Default                                        | Description                        |
| ------------- | ---------------------------------------------- | ---------------------------------- |
| `section`     | `data-contracts`                                | Docs folder and URL segment. Folder names only (`a/b` is fine), not `partials`, none starting with `_` |
| `label`       | `Data Contracts`                                | Sidebar label                      |
| `editUrlBase` | `https://github.com/<org>/<project>/edit/main` | Base for the "Edit this page" link. The file path after it is relative to the repo root (the folder with `.git`), or to the site folder when there is no `.git` |

The plugin owns `docs/<section>/` and `static/table-schemas/`: it deletes and rewrites them on every
start and build. Put your own text in [partials](#partials), not in those folders. If `docs/<section>/`
already holds files other than `.mdx` pages, `_category_.json`, `.DS_Store` or `Thumbs.db`, generation
stops instead of deleting them.

## Write a contract

Put one JSON Schema per CSV file in `static/schemas/next/data-contracts/` (or `static/schemas/data-contracts/` without versioning):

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

- `docs/partials/data-contracts/_<name>.mdx`: after the description
- `docs/partials/data-contracts/_<name>_bottom.mdx`: at the end of the page

## Commands

```bash
npx docusaurus generate-data-contract-docs                            # regenerate all versions
npx docusaurus validate-data-contract                                 # check every generated sample file
npx docusaurus validate-data-contract product-feed path/to/file.csv   # check a file
npx docusaurus validate-data-contract product-feed file.csv --docs-version 1.3.0
```

`validate-data-contract` needs the Frictionless CLI (`pip install frictionless`) and enforces the contract's
delimiter. Frictionless would otherwise guess it.

## Versioning

`docusaurus version-with-schemas <version>` (from the schema docs plugin) copies `static/schemas/next`,
including `data-contracts/`, so the new version gets its own CSV pages and `static/table-schemas/<version>/` on
the next start or build.

## Release

Set `version` in `package.json`, merge to `main`, then push a matching tag (`git tag 0.1.0 && git push --tags`).
The release workflow runs the tests, checks the tag against the version, creates a GitHub release and
publishes to npm with provenance.

## Develop

```bash
npm install
npm test
```

Demo site in `demo/`: `cd demo && npm install && npm start`.

## License

MIT

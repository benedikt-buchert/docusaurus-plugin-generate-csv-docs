import fs from 'fs';
import { fileURLToPath } from 'url';

// Component files carry absolute $id URLs. Resolving relative $refs against
// them would hit the network, so strip $id/$schema and resolve on disk.
function stripIds(node) {
  if (Array.isArray(node)) return node.forEach(stripIds);
  if (node && typeof node === 'object') {
    delete node.$id;
    delete node.$schema;
    Object.values(node).forEach(stripIds);
  }
}

/** json-schema-ref-parser options: local files only, $ids ignored. */
export const localRefOptions = {
  resolve: {
    http: false,
    file: {
      async read({ url }) {
        const file = url.startsWith('file:')
          ? fileURLToPath(url)
          : decodeURI(url);
        const raw = fs.readFileSync(file, 'utf8');
        if (!file.endsWith('.json')) return raw; // YAML (OpenAPI) is passed through
        const json = JSON.parse(raw);
        stripIds(json);
        return JSON.stringify(json);
      },
    },
  },
};

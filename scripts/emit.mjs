/**
 * Wrap the compiled Client half in the browser module-loader envelope.
 *
 * DSH serves a package's `./client` export and boots it through
 * `window.__ModuleLoader__.load({ id, factory })`. The factory receives the
 * shell's shared module table as `require`, so the compiled CommonJS body can
 * ask for `react` / `react-dom` directly; relative imports are not resolvable
 * inside a bundle, which is why the Client half is one TypeScript file.
 *
 * Run after both `tsc -p tsconfig.host.json` and `tsc -p tsconfig.client.json`.
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const hostFile = new URL('build/host/host.js', root)
const clientFile = new URL('build/client/client.js', root)

for (const file of [hostFile, clientFile]) {
  if (!existsSync(file)) {
    console.error(`Missing ${file.pathname}. Run tsc for both configurations first.`)
    process.exit(1)
  }
}

// Host half: plain ESM with `export function apply`.
writeFileSync(new URL('index.js', root), readFileSync(hostFile, 'utf8'))

// Client half: the factory must return the plugin object, not the CommonJS
// namespace, so hand back `module.exports.default`.
const body = readFileSync(clientFile, 'utf8')
const wrapped = `window.__ModuleLoader__.load({
  id: 'dsh-calendar-widget',
  factory(require) {
    var module = { exports: {} };
    var exports = module.exports;
${body}
    return module.exports.default;
  },
});
`
writeFileSync(new URL('client.js', root), wrapped)
console.log('Wrote index.js and client.js')

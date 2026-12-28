// Loads the DOM-free game scripts into this process, the same files the page uses.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
export function load(files = ['core', 'sim', 'match']) {
  for (const f of files) {
    const path = fileURLToPath(new URL(`../js/${f}.js`, import.meta.url));
    vm.runInThisContext(readFileSync(path, 'utf8'), { filename: path });
  }
  return globalThis.QS;
}

#!/usr/bin/env node
/**
 * Copyright 2026 Google LLC
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// Generate docs and distributables from domains/*/domain.json.
//
//   npm run generate            # write files
//   npm run generate -- --check # exit 1 if any generated file is stale
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { loadCatalog, loadComingSoon, ROOT } from '../lib/load.mjs';
import { buildCatalogJson, renderCatalog, renderDomainReadme, renderReadmeTable, renderSkillReference } from '../lib/render.mjs';
import { parseArgs } from 'node:util';
import { red, green } from '../lib/cli.mjs';

const { values } = parseArgs({ options: { check: { type: 'boolean', default: false } } });
const { domains, diagnostics } = await loadCatalog();
const errors = diagnostics.filter((d) => d.level === 'error');
if (errors.length) {
  console.error(red(`Cannot generate: ${errors.length} load error(s). Run npm run validate.`));
  process.exit(1);
}
const list = [...domains.values()];
const comingSoon = await loadComingSoon();
const pkg = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));

/** @type {Map<string, string>} relative path -> content */
const files = new Map();
for (const d of list) {
  files.set(`domains/${d.id}/README.md`, renderDomainReadme(d));
  files.set(`skills/webmcp-tools/references/${d.id}.md`, renderSkillReference(d));
}
files.set('docs/catalog.md', renderCatalog(list, comingSoon));
files.set('dist/catalog.json', `${JSON.stringify(buildCatalogJson(list, pkg.version, comingSoon), null, 2)}\n`);

// Root README: replace the section between markers, if present.
const readmePath = path.join(ROOT, 'README.md');
const readme = await readFile(readmePath, 'utf8').catch(() => null);
if (readme) {
  const start = '<!-- catalog:start -->';
  const end = '<!-- catalog:end -->';
  const i = readme.indexOf(start);
  const j = readme.indexOf(end);
  if (i !== -1 && j > i) {
    files.set('README.md', `${readme.slice(0, i + start.length)}\n${renderReadmeTable(list, comingSoon)}\n${readme.slice(j)}`);
  }
}

const stale = [];
let written = 0;
for (const [rel, content] of files) {
  const abs = path.join(ROOT, rel);
  const current = await readFile(abs, 'utf8').catch(() => null);
  if (current === content) continue;
  if (values.check) {
    stale.push(rel);
  } else {
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
    written++;
    console.log(`wrote ${rel}`);
  }
}

if (values.check) {
  if (stale.length) {
    console.error(red(`Generated files are stale (run npm run generate):\n  ${stale.join('\n  ')}`));
    process.exit(1);
  }
  console.log(green(`All ${files.size} generated files are up to date.`));
} else {
  console.log(green(`${files.size} generated files: ${written} written, ${files.size - written} unchanged.`));
}

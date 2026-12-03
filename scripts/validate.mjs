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

// Validate domain definitions, CUJ graphs and eval files.
//
//   npm run validate                      # all domains
//   npm run validate -- --domain lodging  # one or more (comma-separated)
//   npm run validate -- --quiet           # errors only
import { listDomainIds, loadCatalog, loadSchemaOrg } from '../lib/load.mjs';
import { lintDomain, lintEvals } from '../lib/lint.mjs';
import { validateCuj } from '../lib/graph.mjs';
import { parseCli, printDiagnostics } from '../lib/cli.mjs';

const known = await listDomainIds();
const args = parseCli({ domain: { type: 'string' }, quiet: { type: 'boolean', default: false } }, known);

const [{ domains, diagnostics }, schemaOrg] = await Promise.all([loadCatalog(), loadSchemaOrg()]);
const diags = diagnostics.filter((d) => !d.domain || args.domains.includes(d.domain));

for (const id of args.domains) {
  const domain = domains.get(id);
  if (!domain) continue;
  diags.push(...lintDomain(domain, schemaOrg));
  for (const cuj of domain.cujs) diags.push(...validateCuj(domain, cuj).diags);
  diags.push(...lintEvals(domain));
}

console.log(`Validated ${args.domains.length} domain(s).`);
const { errors } = printDiagnostics(diags, { quiet: args.quiet });
process.exit(errors ? 1 : 0);

#!/usr/bin/env node
// Validate domain definitions, CUJ graphs and eval files.
//
//   npm run validate                      # all domains
//   npm run validate -- --domain commerce # one or more (comma-separated)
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

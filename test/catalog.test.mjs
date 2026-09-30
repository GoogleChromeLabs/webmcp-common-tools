// Integration: the real catalog must be valid, optimal and eval-consistent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog, loadSchemaOrg } from '../lib/load.mjs';
import { lintDomain, lintEvals } from '../lib/lint.mjs';
import { validateCuj, domainMetrics } from '../lib/graph.mjs';
import { runCase } from '../lib/eval-runner.mjs';
import golden from '../lib/adapters/golden.mjs';

const [{ domains, diagnostics }, schemaOrg] = await Promise.all([loadCatalog(), loadSchemaOrg()]);

test('catalog loads without errors', () => {
  assert.deepEqual(diagnostics.filter((d) => d.level === 'error'), []);
});

for (const [id, domain] of domains) {
  test(`${id}: lint + CUJ validation has no errors`, () => {
    const diags = [...lintDomain(domain, schemaOrg), ...domain.cujs.flatMap((c) => validateCuj(domain, c).diags), ...lintEvals(domain)];
    const errors = diags.filter((d) => d.level === 'error').map((d) => `${d.code} ${d.where}: ${d.message}`);
    assert.deepEqual(errors, []);
  });

  test(`${id}: every CUJ is optimal and every tool is reachable and covered`, () => {
    const m = domainMetrics(domain);
    for (const c of m.cujs) assert.equal(c.calls, c.optimal, `${c.id} is not optimal`);
    assert.deepEqual(m.orphans, []);
    assert.deepEqual(m.uncovered, []);
  });

  test(`${id}: golden evals pass`, async () => {
    for (const c of domain.evals) {
      const r = await runCase(domain, c, golden);
      assert.ok(r.pass, `${c.id}: ${r.reasons.join('; ')}`);
    }
  });
}

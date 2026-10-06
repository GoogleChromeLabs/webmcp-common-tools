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

// Commerce demo: registers catalog tools with WebMCP backed by a mock store.
//
// Security notes:
//   * All DOM is built with createElement/textContent — tool inputs/outputs are
//     never interpreted as HTML.
//   * The page is served with a strict CSP (no inline script/style, connect-src 'self').
//   * Console input is parsed with JSON.parse only; nothing is eval'd.
import { registerDomainTools, getToolDefinition } from '../../runtime/register.js';
import { createStore } from './store.mjs';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = v;
    else node.setAttribute(k, v);
  }
  for (const c of children) node.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return node;
};

const MAX_LOG = 50;
const local = new Map(); // name -> registered init (for the in-page console)

/**
 * Wrap document.modelContext (if present) so every registration is also
 * available to the in-page console. Falls back to a local-only registry.
 */
function createModelContext() {
  const native = document.modelContext && typeof document.modelContext.registerTool === 'function' ? document.modelContext : null;
  return {
    native: Boolean(native),
    async registerTool(init, options) {
      local.set(init.name, init);
      options?.signal?.addEventListener('abort', () => local.delete(init.name), { once: true });
      if (native) await native.registerTool(init, options);
    },
  };
}

function logCall(name, input, result) {
  const log = $('log');
  const ok = !(result && typeof result === 'object' && 'error' in result);
  log.prepend(el('li', {}, `${ok ? '✓' : '✗'} ${name}(${JSON.stringify(input)})`));
  while (log.children.length > MAX_LOG) log.lastElementChild.remove();
}

function renderCart(store) {
  const { cart } = store.cartView();
  const list = $('cart');
  list.replaceChildren(
    ...(cart.items.length
      ? cart.items.map((l) => el('li', {}, `${l.quantity} × ${l.name}${l.variant ? ` (${Object.values(l.variant).join(', ')})` : ''} — $${(l.price * l.quantity).toFixed(2)}`))
      : [el('li', {}, 'Empty')]),
  );
  $('cart-total').textContent = `Subtotal: $${cart.subtotal.toFixed(2)} ${cart.priceCurrency}`;
}

function renderToolDetails(catalog) {
  const name = $('tool').value;
  const def = getToolDefinition(catalog, 'commerce', name);
  $('tool-desc').textContent = def?.description ?? '';
  const badges = $('tool-badges');
  badges.replaceChildren();
  const a = def?.annotations ?? {};
  if (a.readOnlyHint) badges.append(el('span', { className: 'badge' }, 'read-only'));
  if (a.consequentialHint) badges.append(el('span', { className: 'badge warn' }, 'consequential'));
  if (a.untrustedContentHint) badges.append(el('span', { className: 'badge warn' }, 'untrusted content'));
  $('input').value = JSON.stringify(def?.examples?.[0]?.input ?? {}, null, 2);
}

async function main() {
  const res = await fetch('../../dist/catalog.json', { credentials: 'same-origin' });
  if (!res.ok) throw new Error('dist/catalog.json not found — run `npm run generate` first.');
  const catalog = await res.json();

  const store = createStore({ origin: location.origin });
  store.subscribe(() => renderCart(store));
  renderCart(store);

  const modelContext = createModelContext();
  const controller = new AbortController();
  window.addEventListener('pagehide', () => controller.abort(), { once: true });
  const registered = await registerDomainTools(modelContext, catalog, 'commerce', store.tools, {
    signal: controller.signal,
    onError: (err, tool) => console.error(`[${tool}]`, err), // TODO(security): send to your own telemetry, never to the agent.
  });

  $('status').textContent = modelContext.native
    ? `Registered ${registered.length} tools with document.modelContext.`
    : `WebMCP not detected: ${registered.length} tools registered locally. Use the console below.`;

  const select = $('tool');
  select.replaceChildren(...registered.map((n) => el('option', { value: n }, n)));
  select.addEventListener('change', () => renderToolDetails(catalog));
  renderToolDetails(catalog);

  $('console').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = select.value;
    let input;
    try {
      input = JSON.parse($('input').value || '{}');
    } catch {
      $('output').textContent = 'Input is not valid JSON.';
      return;
    }
    const def = getToolDefinition(catalog, 'commerce', name);
    if (def?.annotations?.consequentialHint && !window.confirm(`${name} is consequential. Run it against the mock store?`)) return;
    const result = await local.get(name).execute(input, {});
    logCall(name, input, result);
    $('output').textContent = JSON.stringify(result, null, 2);
  });
}

main().catch((err) => {
  $('status').textContent = String(err.message ?? err);
});

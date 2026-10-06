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

// Shared test fixtures: a tiny shop domain exercising ids, state tokens and refs.
import { resolveCatalog } from '../lib/load.mjs';

export const obj = (properties, required = []) => ({ type: 'object', properties, required });
const ann = (readOnlyHint, consequentialHint = false, untrustedContentHint = false) => ({ readOnlyHint, untrustedContentHint, consequentialHint });

export function shopDomain(overrides = {}) {
  return {
    id: 'shop',
    name: 'Shop',
    summary: 'Test shop domain.',
    schemaOrgTypes: ['Product'],
    vocabularyExtensions: [{ term: 'Cart', kind: 'type', rationale: 'no schema.org type' }],
    entities: {
      Item: obj({ productId: { type: 'string' }, name: { type: 'string' }, price: { type: 'number' } }, ['productId']),
    },
    tools: [
      {
        name: 'search_products',
        title: 'Search',
        description: 'Search products by keyword; returns productId for add_to_cart.',
        schemaOrg: { action: 'SearchAction', object: 'Product' },
        annotations: ann(true),
        inputSchema: obj({ query: { type: 'string' }, limit: { type: 'integer', maximum: 20 } }, ['query']),
        outputSchema: obj({ items: { type: 'array', items: { $ref: '#/entities/Item' } } }, ['items']),
        examples: [{ input: { query: 'x' }, output: { items: [{ productId: 'p1', name: 'X', price: 1 }] } }],
      },
      {
        name: 'get_product',
        title: 'Get',
        description: 'Get product details by productId including description.',
        schemaOrg: { action: null, object: 'Product' },
        annotations: ann(true),
        inputSchema: obj({ productId: { type: 'string' } }, ['productId']),
        outputSchema: obj({ product: { $ref: '#/entities/Item' } }, ['product']),
        examples: [{ input: { productId: 'p1' }, output: { product: { productId: 'p1' } } }],
      },
      {
        name: 'add_to_cart',
        title: 'Add',
        description: 'Add a product to the cart by productId; returns cart.',
        schemaOrg: { action: 'AddAction', object: 'Cart' },
        annotations: ann(false),
        effects: ['cart:nonEmpty'],
        inputSchema: obj({ productId: { type: 'string' }, quantity: { type: 'integer', minimum: 1 } }, ['productId']),
        outputSchema: obj({ itemCount: { type: 'integer' } }, ['itemCount']),
        examples: [{ input: { productId: 'p1' }, output: { itemCount: 1 } }],
      },
      {
        name: 'place_order',
        title: 'Place',
        description: 'Place the order for the cart using saved payment details.',
        schemaOrg: { action: 'OrderAction', object: 'Order' },
        annotations: ann(false, true),
        preconditions: ['cart:nonEmpty'],
        inputSchema: obj({}),
        outputSchema: obj({ orderId: { type: 'string' } }, ['orderId']),
        examples: [{ input: {}, output: { orderId: 'o1' } }],
      },
    ],
    cujs: [
      {
        id: 'buy',
        title: 'Buy',
        prevalence: 'high',
        userProvides: ['query'],
        path: [
          { tool: 'search_products', args: { query: '$user.query' } },
          { tool: 'add_to_cart', args: { productId: '$steps.0.items.0.productId' } },
          { tool: 'place_order' },
        ],
      },
    ],
    ...overrides,
  };
}

export function resolve(domainJson, evals = null, extra = []) {
  const raw = new Map([[domainJson.id, { domain: domainJson, evals }], ...extra]);
  const { domains, diagnostics } = resolveCatalog(raw);
  return { domain: domains.get(domainJson.id), domains, diagnostics };
}

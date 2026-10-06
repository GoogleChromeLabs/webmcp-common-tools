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

// Mock commerce backend for the demo. Framework-free and DOM-free so it can be
// unit-tested in Node (test/examples.test.mjs checks every result against the
// catalog outputSchema).
import { ToolError } from '../../runtime/register.js';

const PRODUCTS = [
  { productId: 'p_123', name: 'Nike Pegasus 41', brand: 'Nike', category: 'running shoes', price: 129.99, ratingValue: 4.6, reviewCount: 2140, variantOptions: { size: ['9', '9.5', '10', '11'], color: ['Black', 'Blue'] } },
  { productId: 'p_124', name: 'Brooks Ghost 16', brand: 'Brooks', category: 'running shoes', price: 139.95, ratingValue: 4.7, reviewCount: 1822, variantOptions: { size: ['9', '10', '11'], color: ['Grey'] } },
  { productId: 'p_125', name: 'ASICS Novablast 4', brand: 'ASICS', category: 'running shoes', price: 119.0, ratingValue: 4.5, reviewCount: 960, variantOptions: { size: ['8', '9', '10'], color: ['White', 'Lime'] } },
  { productId: 'p_555', name: 'Running socks 3-pack', brand: 'Balega', category: 'socks', price: 29.99, ratingValue: 4.8, reviewCount: 5120, variantOptions: { size: ['M', 'L'] } },
];
const CURRENCY = 'USD';
const round = (n) => Math.round(n * 100) / 100;

export function createStore({ origin = 'https://shop.example' } = {}) {
  const state = { cart: [], nextLine: 1, checkout: null, orders: [], nextOrder: 790 };
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => fn(state));
  const cartView = () => ({
    cart: {
      itemCount: state.cart.reduce((s, l) => s + l.quantity, 0),
      subtotal: round(state.cart.reduce((s, l) => s + l.price * l.quantity, 0)),
      priceCurrency: CURRENCY,
      items: state.cart.map((l) => ({ ...l })),
    },
  });
  const findProduct = (productId) => {
    const p = PRODUCTS.find((x) => x.productId === productId);
    if (!p) throw new ToolError('NOT_FOUND', `No product ${productId}`, { field: 'productId' });
    return p;
  };
  const findOrder = (orderId) => {
    const o = state.orders.find((x) => x.orderId === orderId);
    if (!o) throw new ToolError('NOT_FOUND', `No order ${orderId}`, { field: 'orderId' });
    return o;
  };

  const tools = {
    async search_products({ query, brand, maxPrice, minPrice, minRating, sort, limit = 10 }) {
      const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
      const hay = (p) => `${p.name} ${p.brand} ${p.category}`.toLowerCase();
      let items = PRODUCTS.filter((p) => words.every((w) => hay(p).includes(w)));
      if (!items.length) items = PRODUCTS.filter((p) => words.some((w) => hay(p).includes(w)));
      if (brand) items = items.filter((p) => p.brand.toLowerCase() === String(brand).toLowerCase());
      if (maxPrice !== undefined) items = items.filter((p) => p.price <= maxPrice);
      if (minPrice !== undefined) items = items.filter((p) => p.price >= minPrice);
      if (minRating !== undefined) items = items.filter((p) => p.ratingValue >= minRating);
      if (sort === 'price_asc') items.sort((a, b) => a.price - b.price);
      if (sort === 'price_desc') items.sort((a, b) => b.price - a.price);
      if (sort === 'rating') items.sort((a, b) => b.ratingValue - a.ratingValue);
      return {
        items: items.slice(0, limit).map(({ category, ...p }) => ({ ...p, priceCurrency: CURRENCY, availability: 'InStock', url: `${origin}/p/${p.productId}` })),
        totalResults: items.length,
      };
    },
    async get_product({ productId }) {
      const { category, variantOptions, ...p } = findProduct(productId);
      const [key, values] = Object.entries(variantOptions)[0];
      return {
        product: { productId: p.productId, name: p.name, price: p.price, priceCurrency: CURRENCY, availability: 'InStock' },
        variants: values.map((v) => ({ sku: `${productId}-${v}`, options: { [key]: v }, price: p.price, availability: 'InStock' })),
        returnPolicy: 'Free returns within 30 days.',
      };
    },
    async add_to_cart({ productId, variant, quantity = 1 }) {
      const p = findProduct(productId);
      for (const [k, v] of Object.entries(variant ?? {})) {
        if (!p.variantOptions[k]?.some((o) => o.toLowerCase() === String(v).toLowerCase())) {
          throw new ToolError('INVALID_ARGUMENT', `${k} "${v}" is not available for ${p.name}`, { retryable: true, field: 'variant' });
        }
      }
      const line = { lineItemId: `li_${state.nextLine++}`, productId, name: p.name, quantity, price: p.price };
      if (variant) line.variant = { ...variant };
      state.cart.push(line);
      emit();
      return cartView();
    },
    async get_cart() {
      return cartView();
    },
    async update_cart_item({ lineItemId, quantity }) {
      const line = state.cart.find((l) => l.lineItemId === lineItemId);
      if (!line) throw new ToolError('NOT_FOUND', `No cart line ${lineItemId}`, { field: 'lineItemId' });
      if (quantity === 0) state.cart = state.cart.filter((l) => l !== line);
      else line.quantity = quantity;
      emit();
      return cartView();
    },
    async begin_checkout() {
      if (!state.cart.length) throw new ToolError('FAILED_PRECONDITION', 'The cart is empty.');
      const { subtotal } = cartView().cart;
      const tax = round(subtotal * 0.08);
      state.checkout = { checkoutId: `co_${Date.now().toString(36)}`, subtotal, shippingPrice: 0, tax, totalPrice: round(subtotal + tax), priceCurrency: CURRENCY };
      return { ...state.checkout, deliveryEstimate: 'Arrives in 3-5 days', savedPaymentAvailable: true, checkoutUrl: `${origin}/checkout/${state.checkout.checkoutId}` };
    },
    async place_order({ checkoutId }) {
      if (!state.checkout || state.checkout.checkoutId !== checkoutId) throw new ToolError('NOT_FOUND', 'Checkout expired; call begin_checkout again.', { retryable: true, field: 'checkoutId' });
      const orderId = `o_${state.nextOrder++}`;
      const order = {
        orderId,
        orderNumber: `112-${orderId.slice(2)}`,
        orderDate: new Date().toISOString(),
        orderStatus: 'OrderProcessing',
        totalPrice: state.checkout.totalPrice,
        priceCurrency: CURRENCY,
        items: state.cart.map((l, i) => ({ orderItemId: `oi_${i + 1}`, productId: l.productId, name: l.name, quantity: l.quantity })),
        cancellable: true,
      };
      state.orders.unshift(order);
      state.cart = [];
      state.checkout = null;
      emit();
      return { orderId, orderNumber: order.orderNumber, orderStatus: order.orderStatus, totalPrice: order.totalPrice, priceCurrency: CURRENCY };
    },
    async list_orders({ limit = 10 } = {}) {
      return { orders: state.orders.slice(0, limit).map((o) => ({ ...o, items: o.items.map((i) => ({ ...i })) })) };
    },
    async track_order({ orderId }) {
      const o = findOrder(orderId);
      return { orderId, orderStatus: o.orderStatus, events: [{ date: o.orderDate, location: 'Warehouse', status: 'Order received' }] };
    },
    async cancel_order({ orderId }) {
      const o = findOrder(orderId);
      if (!o.cancellable) throw new ToolError('FAILED_PRECONDITION', 'This order can no longer be cancelled.');
      o.orderStatus = 'OrderCancelled';
      o.cancellable = false;
      emit();
      return { orderId, orderStatus: o.orderStatus, refund: { price: o.totalPrice, priceCurrency: CURRENCY } };
    },
  };

  return { tools, state, subscribe: (fn) => listeners.add(fn), cartView };
}

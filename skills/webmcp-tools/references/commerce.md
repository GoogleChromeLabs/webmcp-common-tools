# Commerce & Retail (`commerce`)

Online retail and marketplaces: discover products, buy them, and manage orders after purchase (tracking, returns, cancellations). Search results carry everything add_to_cart needs, so the core purchase CUJ is three calls.

Examples: amazon.com, walmart.com, ebay.com, target.com, etsy.com, bestbuy.com, temu.com. Schema.org: Product, ProductGroup, Offer, Order, OrderItem, ParcelDelivery, MerchantReturnPolicy.

Extensions: Cart (Schema.org has no shopping-cart type; 'cart' is the universal UI term and maps to a pre-Order collection of OrderItems.); Checkout (No Schema.org type for an in-progress checkout session; it precedes an Order/OrderAction.)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [R] Search the catalog by keywords with optional filters. Each result includes productId, price, availability and variantOptions — enough to call add_to_cart directly without get_product.
search_products(query: string, category?: string, brand?: string, minPrice?: number, maxPrice?: number, minRating?: number, inStockOnly?: boolean, itemCondition?: "NewCondition"|"UsedCondition"|"RefurbishedCondition", sort?: "relevance"|"price_asc"|"price_desc"|"rating"|"newest", limit?: integer, cursor?: string) => { items: ProductSummary[], totalResults?: integer, nextCursor?: string }

// [RU] Full details for one product: description, specs, all variants with per-variant price/stock, shipping estimate, return policy and top reviews. Use when the user asks about details not in search results.
get_product(productId: string, include?: ("description"|"specs"|"variants"|"shipping"|"returns"|"reviews")[]) => { product: ProductSummary, description?: string, specs?: { name?: string, value?: string }[], variants?: { sku?: string, options?: Record<string, string>, price?: number, availability?: string }[], deliveryEstimate?: string, returnPolicy?: string, reviews?: { ratingValue?: number, reviewBody?: string }[] }

// [W] Add a product to the cart, selecting variant options inline (size, color...). Returns the updated cart. Use values from variantOptions; ask the user if a required option is unknown.
add_to_cart(productId: string, variant?: Record<string, string>, quantity?: integer) => { cart: CartSummary }

// [R] Return the current cart: line items (with lineItemId), quantities and subtotal.
get_cart() => { cart: CartSummary }

// [W] Change the quantity of a cart line item. Set quantity to 0 to remove it. Returns the updated cart.
update_cart_item(lineItemId: string, quantity: integer) => { cart: CartSummary }

// [W] Start checkout for the cart and open the checkout page for the user to review and pay. Returns totals, delivery estimate and a checkoutId. Does not charge the user.
begin_checkout(promoCode?: string, deliveryMethod?: "standard"|"express"|"pickup") => { checkoutId: string, subtotal?: number, shippingPrice?: number, tax?: number, totalPrice: number, priceCurrency: string, deliveryEstimate?: string, promoApplied?: boolean, savedPaymentAvailable?: boolean, checkoutUrl: string }

// [WCA] Complete a started checkout using the user's saved payment and address. Only call when the user explicitly asked to buy/place the order; the browser will ask the user to confirm.
place_order(checkoutId: string) => { orderId: string, orderNumber: string, orderStatus: "OrderProcessing"|"OrderPaymentDue"|"OrderProblem", totalPrice?: number, priceCurrency?: string, expectedArrivalUntil?: string }

// [RA] List the user's orders, newest first, with status, items (orderItemId, returnableUntil), expected arrival and whether each can be cancelled. Answers 'where is my order' in one call.
list_orders(query?: string, orderStatus?: "open"|"delivered"|"cancelled"|"returned"|"all", sinceDate?: string, limit?: integer, cursor?: string) => { orders: OrderSummary[], nextCursor?: string }

// [R] Detailed shipment tracking for one order: carrier, tracking number and scan events. Accepts an order id or the order number shown to the user (works for guest orders).
track_order(orderId: string, email?: string) => { orderId: string, orderStatus: string, carrier?: string, trackingNumber?: string, trackingUrl?: string, expectedArrivalUntil?: string, events?: { date?: string, location?: string, status?: string }[] }

// [WCA] Start a return for items from a delivered order. Returns the refund estimate and return label / drop-off instructions.
return_order_items(orderId: string, items: { orderItemId: string, quantity?: integer }[], reason: "too_small"|"too_large"|"damaged"|"not_as_described"|"changed_mind"|"other", returnMethod?: "drop_off"|"pickup"|"mail") => { returnId: string, refund?: PriceSpecification, returnLabelUrl?: string, returnBy?: string, instructions?: string }

// [WCA] Cancel an order (or specific items) that has not shipped. Check `cancellable` from list_orders first.
cancel_order(orderId: string, orderItemIds?: string[], reason?: string) => { orderId: string, orderStatus: "OrderCancelled"|"OrderProcessing"|"OrderProblem", refund?: PriceSpecification }

```

## Entities

```ts
type ProductSummary = { productId: string, name: string, brand?: string, price: number, priceCurrency: string, availability: "InStock"|"LimitedAvailability"|"OutOfStock"|"PreOrder"|"BackOrder"|"InStoreOnly"|"OnlineOnly", ratingValue?: number, reviewCount?: integer, variantOptions?: Record<string, string[]>, url?: string }
type CartSummary = { itemCount: integer, subtotal: number, priceCurrency: string, items: { lineItemId: string, productId: string, name: string, variant?: Record<string, string>, quantity: integer, price: number }[] }
type OrderSummary = { orderId: string, orderNumber: string, orderDate: string, orderStatus: "OrderProcessing"|"OrderInTransit"|"OrderDelivered"|"OrderPickupAvailable"|"OrderCancelled"|"OrderReturned"|"OrderPaymentDue"|"OrderProblem", totalPrice?: number, priceCurrency?: string, items: { orderItemId: string, productId?: string, name: string, quantity?: integer, returnableUntil?: string }[], expectedArrivalUntil?: string, cancellable?: boolean }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Find a product and go to checkout** (high, 3 calls): `search_products({ query: $user.query })` → `add_to_cart({ productId: $steps.0.items.0.productId, variant: $user.variant })` → `begin_checkout()`
- **Buy a product end-to-end with saved payment** (medium, 4 calls): `search_products({ query: $user.query })` → `add_to_cart({ productId: $steps.0.items.0.productId, variant: $user.variant })` → `begin_checkout()` → `place_order({ checkoutId: $steps.2.checkoutId })`
- **Research a product's details, reviews or return policy** (high, 2 calls): `search_products({ query: $user.query })` → `get_product({ productId: $steps.0.items.0.productId })`
- **Add the product on screen to the cart** (high, 1 call): `add_to_cart({ productId: $user.productId, variant: $user.variant })`
- **Where is my order?** (high, 1 call): `list_orders({ query: $user.query })`
- **Track an order by order number (incl. guest)** (medium, 1 call): `track_order({ orderId: $user.orderId })`
- **Return an item** (medium, 2 calls): `list_orders({ query: $user.query, orderStatus: "delivered" })` → `return_order_items({ orderId: $steps.0.orders.0.orderId, items: [{"orderItemId":"$steps.0.orders.0.items.0.orderItemId"}], reason: $user.reason })`
- **Cancel an order that hasn't shipped** (medium, 2 calls): `list_orders({ query: $user.query, orderStatus: "open" })` → `cancel_order({ orderId: $steps.0.orders.0.orderId })`
- **Remove or change an item in the cart** (medium, 2 calls): `get_cart()` → `update_cart_item({ lineItemId: $steps.0.cart.items.0.lineItemId, quantity: $user.quantity })`

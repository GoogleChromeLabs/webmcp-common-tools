# Banking & Investing (`finance`)

Retail banking, payments and brokerage: balances, transactions, transfers, P2P payments, bill pay, card controls, disputes, quotes and trades. list_accounts carries balances, card-payment due amounts and cardIds, and list_holdings carries per-account buying power, so every money-moving CUJ is two calls. Money only moves to the user's own accounts or saved payees; account, routing and card numbers are never inputs and always masked in outputs.

Examples: chase.com, bankofamerica.com, paypal.com, fidelity.com, robinhood.com, coinbase.com. Schema.org: BankAccount, PaymentCard, MoneyTransfer, Invoice, FinancialProduct, Order.

Extensions: Transaction (Schema.org has no type for a posted account ledger entry (card purchase, deposit, fee). MoneyTransfer is an Action describing a transfer being initiated, not a statement line.); Payee (A saved recipient (biller or person) is a user-owned address-book entry; Schema.org Person/Organization describe the party itself, not the user's verified, masked payment destination.)

## Tools

Legend: [R] read-only, [W] mutating, [C] consequential, [U] returns untrusted content, [A] requires sign-in.

```ts
// [RA] List the user's accounts (checking, savings, cards, loans, brokerage, crypto) with masked numbers, balances, available funds/credit, card payment due and cards with lock status. Answers balance questions in one call and supplies accountId/cardId for transfers and card controls.
list_accounts(accountType?: "checking"|"savings"|"credit_card"|"loan"|"brokerage"|"retirement"|"crypto", limit?: integer) => { accounts: AccountSummary[] }

// [RUA] Find the user's transactions across accounts (or one accountId) by merchant/keyword, date range, amount and category. Returns totalAmount for the matches, so 'how much did I spend on X' is one call; transactionId feeds report_transaction.
list_transactions(accountId?: string, query?: string, startDate?: string, endDate?: string, minAmount?: number, maxAmount?: number, category?: string, limit?: integer, cursor?: string) => { transactions: TransactionSummary[], totalAmount?: number, nextCursor?: string }

// [WCA] Move money between the user's own accounts, including paying one of their credit cards from checking (toAccountId = the card account). Both ids come from list_accounts; can be scheduled or recurring. Only call when the user asked to transfer or pay.
transfer_money(fromAccountId: string, toAccountId: string, amount: number, date?: string, frequency?: "once"|"weekly"|"biweekly"|"monthly", memo?: string) => { transferId: string, transferStatus: "completed"|"pending"|"scheduled", amount: number, priceCurrency: string, date?: string, confirmationNumber?: string }

// [RA] List the user's saved payees: billers (with amount and date due) and people for P2P/Zelle. Filter by name. Supplies payeeId for pay_bill and send_money.
list_payees(query?: string, payeeType?: "biller"|"person", limit?: integer) => { payees: ({ payeeId: string, name: string, payeeType: "biller"|"person", identifierMasked?: string, amountDue?: PriceSpecification, paymentDueDate?: string })[] }

// [WCA] Pay or schedule a payment to a saved biller (payeeId from list_payees, which also shows the amount due). Only call when the user asked to pay.
pay_bill(payeeId: string, amount: number, paymentDate?: string, accountId?: string) => { paymentId: string, paymentStatus: "scheduled"|"completed"|"pending", amount: number, priceCurrency?: string, paymentDate?: string, confirmationNumber?: string }

// [WCA] Send money to a saved person (Zelle/P2P); payeeId from list_payees with payeeType person. New recipients must be added and verified in the site UI. Only call when the user explicitly asked to send money.
send_money(payeeId: string, amount: number, memo?: string, accountId?: string) => { transferId: string, transferStatus: "completed"|"pending"|"scheduled", amount: number, priceCurrency: string, date?: string, confirmationNumber?: string }

// [WCA] Lock or unlock a debit/credit card (cardId from list_accounts). Locking blocks new purchases immediately; unlocking re-enables spending, so confirm with the user.
update_card_status(cardId: string, cardStatus: "locked"|"active") => { cardId: string, cardNumberMasked?: string, cardStatus: "locked"|"active" }

// [WCA] Report a transaction as fraud or dispute it (transactionId from list_transactions). Set lockCard to also lock the card used in the same call. Files a case with the institution.
report_transaction(transactionId: string, reason: "unauthorized"|"not_received"|"duplicate"|"wrong_amount"|"canceled_subscription"|"other", details?: string, lockCard?: boolean) => { caseId: string, caseStatus: "submitted"|"under_review"|"resolved", provisionalCredit?: PriceSpecification, cardLocked?: boolean }

// [R] Current price and daily change for a stock, ETF, fund or crypto asset by ticker (or name). Use to answer price questions or before a trade.
get_quote(symbol: string) => { symbol: string, name?: string, price: number, priceCurrency: string, change?: number, changePercent?: number, marketState?: "open"|"closed"|"pre_market"|"after_hours", asOf?: string }

// [RA] The user's investment positions grouped by account, with quantity, market value, gain/loss and each account's buying power. Answers portfolio questions and supplies accountId and quantities for place_trade_order.
list_holdings(accountId?: string, symbol?: string, limit?: integer) => { accounts: { accountId: string, name: string, buyingPower?: number, totalValue?: number, priceCurrency?: string, holdings: object[] }[] }

// [WCA] Buy or sell a stock, ETF or crypto asset in an investment account (accountId from list_holdings or list_accounts), by quantity or cash amount, as a market, limit or stop order. Only call when the user explicitly asked to trade.
place_trade_order(accountId: string, symbol: string, side: "buy"|"sell", quantity?: number, amount?: number, orderType?: "market"|"limit"|"stop"|"stop_limit", limitPrice?: number, stopPrice?: number, timeInForce?: "day"|"gtc") => { orderId: string, orderStatus: "accepted"|"filled"|"partially_filled"|"rejected", symbol: string, side: string, quantity?: number, averagePrice?: number, estimatedTotal?: number, priceCurrency?: string }

```

## Entities

```ts
type AccountSummary = { accountId: string, name: string, accountType: "checking"|"savings"|"credit_card"|"loan"|"brokerage"|"retirement"|"crypto", accountNumberMasked: string, balance: number, availableBalance?: number, priceCurrency: string, paymentDue?: { totalPaymentDue?: number, minimumPaymentDue?: number, paymentDueDate?: string }, cards?: ({ cardId: string, name?: string, cardNumberMasked: string, cardStatus: "active"|"locked" })[] }
type TransactionSummary = { transactionId: string, accountId: string, date: string, description: string, amount: number, priceCurrency: string, category?: string, status: "pending"|"posted", memo?: string }
type TransferResult = { transferId: string, transferStatus: "completed"|"pending"|"scheduled", amount: number, priceCurrency: string, date?: string, confirmationNumber?: string }
type PriceSpecification = { price: number, priceCurrency: string }
```

## CUJs (optimal paths)

- **Check account balances** (high, 1 call): `list_accounts()`
- **Find transactions / how much did I spend** (high, 1 call): `list_transactions({ query: $user.query, startDate: $user.startDate })`
- **Transfer money between my accounts (incl. paying my credit card)** (high, 2 calls): `list_accounts()` → `transfer_money({ fromAccountId: $steps.0.accounts.0.accountId, toAccountId: $steps.0.accounts.1.accountId, amount: $user.amount })`
- **Pay a bill to a saved biller** (medium, 2 calls): `list_payees({ query: $user.query, payeeType: "biller" })` → `pay_bill({ payeeId: $steps.0.payees.0.payeeId, amount: $steps.0.payees.0.amountDue.price })`
- **Send money to a friend** (high, 2 calls): `list_payees({ query: $user.query, payeeType: "person" })` → `send_money({ payeeId: $steps.0.payees.0.payeeId, amount: $user.amount, memo: $user.memo })`
- **Lock a lost or stolen card** (medium, 2 calls): `list_accounts()` → `update_card_status({ cardId: $steps.0.accounts.0.cards.0.cardId, cardStatus: "locked" })`
- **Report a fraudulent or wrong charge** (medium, 2 calls): `list_transactions({ query: $user.query })` → `report_transaction({ transactionId: $steps.0.transactions.0.transactionId, reason: $user.reason })`
- **Look up a stock or crypto price** (high, 1 call): `get_quote({ symbol: $user.symbol })`
- **Buy shares in my brokerage account** (medium, 2 calls): `list_holdings()` → `place_trade_order({ accountId: $steps.0.accounts.0.accountId, symbol: $user.symbol, side: "buy", quantity: $user.quantity })`

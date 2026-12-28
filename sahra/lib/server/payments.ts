import "server-only";

/**
 * Payment providers. Sahra sells fixed-price token packs; a provider turns an order
 * into a checkout page and later tells us it was paid (the server then calls
 * `shop_order_paid`, which credits the tokens once).
 *
 * Only the "test" provider exists: it moves no money and is for development, the
 * pilot demo and e2e tests. A real provider (chosen and approved by the owner) adds
 * a `createCheckout` that calls its API and a webhook route that verifies the
 * provider's signature before marking the order paid.
 */
export type CheckoutRequest = { orderId: string; packId: string; tokens: number; priceFils: number; currency: string; locale: "ar" | "en" };
export type PaymentProvider = {
  id: string;
  /** True when no real money moves. */
  test: boolean;
  createCheckout(order: CheckoutRequest): Promise<{ url: string; providerRef?: string }>;
};

const testProvider: PaymentProvider = {
  id: "test",
  test: true,
  async createCheckout(order) {
    return { url: `${order.locale === "en" ? "/en" : ""}/shop/checkout/${order.orderId}`, providerRef: `test_${order.orderId.slice(0, 8)}` };
  },
};

/**
 * The configured provider, or null when payments are off (the shop then shows token
 * packs as "coming soon"). `PAYMENTS_PROVIDER=test` turns on the test provider; it is
 * refused on a Vercel production deployment so it can never hand out free tokens there.
 */
export function getPaymentProvider(): PaymentProvider | null {
  const id = process.env.PAYMENTS_PROVIDER;
  if (id === "test" && process.env.VERCEL_ENV !== "production") return testProvider;
  return null;
}

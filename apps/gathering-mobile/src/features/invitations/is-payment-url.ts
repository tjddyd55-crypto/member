const PAYMENT_PATH = /\/(?:payment|checkout|billing|pricing)(?:\/|$)/i;
const PAYMENT_VENDOR = /(?:toss|stripe)/i;

export function isPaymentUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (PAYMENT_PATH.test(parsed.pathname)) return true;
    const blob = `${parsed.hostname}${parsed.pathname}${parsed.search}`;
    return PAYMENT_VENDOR.test(blob);
  } catch {
    return PAYMENT_PATH.test(url) || PAYMENT_VENDOR.test(url);
  }
}
/**
 * URLs a redirect-based gateway (bKash, SSLCommerz) sends the payer and its
 * server notifications back to. They must be reachable from the internet:
 * a gateway cannot call http://localhost, so NEXTAUTH_URL has to be the
 * clinic's public https address for these flows to complete.
 *
 * The return target is encoded in the path rather than a query string because
 * bKash appends its own `?paymentID=…&status=…` to the callback URL.
 */

/** Path segment meaning "return to the staff dashboard". */
export const DASHBOARD_RETURN = 'dashboard'

/** Path segment for SSLCommerz's server-to-server IPN. */
export const IPN_RETURN = 'ipn'

const LINK_PREFIX = 'link-'

export function appBaseUrl(): string {
  return (process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/+$/, '')
}

export function returnSegment(returnToken?: string): string {
  return returnToken ? `${LINK_PREFIX}${encodeURIComponent(returnToken)}` : DASHBOARD_RETURN
}

export function gatewayCallbackUrl(provider: 'bkash' | 'sslcommerz', returnToken?: string): string {
  return `${appBaseUrl()}/api/payments/callback/${provider}/${returnSegment(returnToken)}`
}

export function gatewayIpnUrl(provider: 'sslcommerz'): string {
  return `${appBaseUrl()}/api/payments/callback/${provider}/${IPN_RETURN}`
}

/** The payment-link token encoded in a return segment, if any. */
export function parseReturnSegment(segment: string): { linkToken?: string; isIpn: boolean } {
  if (segment === IPN_RETURN) return { isIpn: true }
  if (segment.startsWith(LINK_PREFIX)) {
    const token = decodeURIComponent(segment.slice(LINK_PREFIX.length))
    // Payment-link tokens are URL-safe random strings; refuse anything else.
    if (/^[A-Za-z0-9_-]{8,128}$/.test(token)) return { linkToken: token, isIpn: false }
  }
  return { isIpn: false }
}

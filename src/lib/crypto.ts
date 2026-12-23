/**
 * Client-side cryptographic helpers used strictly to simulate backend
 * password hashing, Razorpay HMAC signature verification, and playback tokens
 * in local-only mode. Real production deployments must run signature
 * verification and secret signing exclusively on the backend server.
 */
const SIMULATED_LOCAL_SIGNING_SCOPE = 'clearpath-local-sandbox-signing-v1'

function fallbackDigestHex(input: string): string {
  let h1 = 0xdeadbeef ^ input.length
  let h2 = 0x41c6ce57 ^ input.length
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  const partA = (h1 >>> 0).toString(16).padStart(8, '0')
  const partB = (h2 >>> 0).toString(16).padStart(8, '0')
  const partC = ((h1 ^ h2) >>> 0).toString(16).padStart(8, '0')
  const partD = ((h1 + h2) >>> 0).toString(16).padStart(8, '0')
  return `${partA}${partB}${partC}${partD}${partB}${partA}${partD}${partC}`
}

export async function sha256Hex(message: string): Promise<string> {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    const bytes = new TextEncoder().encode(message)
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  }
  return fallbackDigestHex(message)
}

export function generateSalt(byteLength = 16): string {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(byteLength)
    globalThis.crypto.getRandomValues(bytes)
    return Array.from(bytes)
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('')
  }
  return fallbackDigestHex(`${Date.now()}:${Math.random()}`).slice(0, byteLength * 2)
}

export async function hashPassword(password: string, salt: string): Promise<string> {
  return sha256Hex(`${salt}:${password}:${SIMULATED_LOCAL_SIGNING_SCOPE}`)
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return mismatch === 0
}

export async function computePaymentSignature(
  orderId: string,
  paymentId: string,
  amount: number,
  userId: string
): Promise<string> {
  return sha256Hex(`${orderId}|${paymentId}|${amount}|${userId}|${SIMULATED_LOCAL_SIGNING_SCOPE}`)
}

export async function issuePlaybackToken(
  userId: string,
  videoId: string,
  allowedFullAccess: boolean,
  issuedAt: string
): Promise<string> {
  const raw = await sha256Hex(`${userId}:${videoId}:${allowedFullAccess}:${issuedAt}:${SIMULATED_LOCAL_SIGNING_SCOPE}`)
  return `pbk_${raw.slice(0, 24)}`
}

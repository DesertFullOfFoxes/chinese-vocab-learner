import configPromise from '@payload-config'
import { getPayload } from 'payload'

/**
 * Authenticate a custom /study-api/* route via Payload + Figma OAuth strategy
 * with `canSetHeaders: true` so refreshed session cookies are captured and
 * returned to the browser.
 */
export async function authenticateStudyRequest(request: Request) {
  const payload = await getPayload({ config: configPromise })
  const { user, responseHeaders } = await payload.auth({
    headers: request.headers,
    canSetHeaders: true,
  })
  return { payload, user, responseHeaders }
}

/**
 * Build a JSON Response with `Cache-Control: no-store` and any `Set-Cookie`
 * headers minted by `payload.auth()` during automatic token refresh.
 */
export function jsonWithAuthHeaders(
  body: unknown,
  responseHeaders?: Headers,
  init?: ResponseInit,
): Response {
  const headers = new Headers(init?.headers)
  if (!headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store')
  }
  if (responseHeaders) {
    const getSetCookie = (responseHeaders as Headers & { getSetCookie?: () => string[] })
      .getSetCookie
    if (typeof getSetCookie === 'function') {
      for (const cookie of getSetCookie.call(responseHeaders)) {
        headers.append('Set-Cookie', cookie)
      }
    }
    responseHeaders.forEach((value, key) => {
      if (key.toLowerCase() === 'set-cookie') {
        if (typeof getSetCookie !== 'function') {
          headers.append('Set-Cookie', value)
        }
      } else {
        headers.set(key, value)
      }
    })
  }
  return Response.json(body, { ...init, headers })
}

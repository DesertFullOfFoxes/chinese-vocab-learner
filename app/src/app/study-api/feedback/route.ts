import { authenticateStudyRequest, jsonWithAuthHeaders } from '@/lib/studyApiAuth'

export const dynamic = 'force-dynamic'

const VALID_CATEGORIES = new Set(['general', 'definition', 'bug', 'feature'] as const)
type FeedbackCategory = 'general' | 'definition' | 'bug' | 'feature'

interface FeedbackPayload {
  title?: string
  category?: string
  message?: string
}

export async function POST(request: Request) {
  let responseHeaders: Headers | undefined
  try {
    const auth = await authenticateStudyRequest(request)
    const { payload, user } = auth
    responseHeaders = auth.responseHeaders

    if (!user) {
      return jsonWithAuthHeaders({ ok: false, error: 'Not authenticated' }, responseHeaders, {
        status: 401,
      })
    }

    const body = (await request.json()) as FeedbackPayload
    const message = (body.message || '').trim()
    if (!message) {
      return jsonWithAuthHeaders(
        { ok: false, error: 'Please enter a feedback message.' },
        responseHeaders,
        { status: 400 },
      )
    }
    if (message.length > 4000) {
      return jsonWithAuthHeaders(
        { ok: false, error: 'Feedback message is too long (max 4,000 characters).' },
        responseHeaders,
        { status: 400 },
      )
    }

    const rawCat = (body.category || 'general').trim().toLowerCase()
    const category: FeedbackCategory = VALID_CATEGORIES.has(rawCat as FeedbackCategory)
      ? (rawCat as FeedbackCategory)
      : 'general'

    const rawTitle = (body.title || '').replace(/\s+/g, ' ').trim()
    const firstLine = message.split(/\r?\n/)[0]?.trim() || message
    const title = (
      rawTitle || (firstLine.length > 72 ? `${firstLine.slice(0, 72)}…` : firstLine)
    ).slice(0, 140)

    const handle =
      'figmaHandle' in user && typeof user.figmaHandle === 'string' ? user.figmaHandle.trim() : ''
    const email = 'email' in user && typeof user.email === 'string' ? user.email.trim() : ''
    const submittedBy =
      handle && email ? `${handle} (${email})` : handle || email || String(user.id)

    const created = await payload.create({
      collection: 'feedback',
      user,
      overrideAccess: false,
      data: {
        title,
        category,
        message,
        completed: false,
        submittedBy,
        owner: user.id,
      },
    })

    return jsonWithAuthHeaders({ ok: true, id: String(created.id) }, responseHeaders)
  } catch (err) {
    console.error('[study-api/feedback] Error:', err)
    return jsonWithAuthHeaders(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to submit feedback' },
      responseHeaders,
      { status: 500 },
    )
  }
}

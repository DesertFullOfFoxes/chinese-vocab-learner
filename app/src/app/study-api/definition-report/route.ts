import { authenticateStudyRequest, jsonWithAuthHeaders } from '@/lib/studyApiAuth'

export const dynamic = 'force-dynamic'

interface DefinitionReportPayload {
  itemKey?: string
  itemKind?: string
  term?: string
  pinyin?: string
  hskLevel?: string
  userAnswer?: string
  expectedDefinitions?: string
  note?: string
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

    const body = (await request.json()) as DefinitionReportPayload
    const itemKey = (body.itemKey || '').trim().slice(0, 120)
    const itemKind = body.itemKind === 'hanzi' ? 'hanzi' : 'vocab'
    const term = (body.term || '').trim().slice(0, 80)
    const pinyin = (body.pinyin || '').trim().slice(0, 160)
    const hskLevel = (body.hskLevel || '').trim().slice(0, 20)
    const userAnswer = (body.userAnswer || '').replace(/\s+/g, ' ').trim().slice(0, 200)
    const expectedDefinitions = (body.expectedDefinitions || '').trim().slice(0, 2000)
    const note = (body.note || '').trim()

    if (!itemKey || !term || !userAnswer || !expectedDefinitions) {
      return jsonWithAuthHeaders(
        { ok: false, error: 'Missing required definition report fields.' },
        responseHeaders,
        { status: 400 },
      )
    }
    if (note.length > 2000) {
      return jsonWithAuthHeaders(
        { ok: false, error: 'Explanation is too long (max 2,000 characters).' },
        responseHeaders,
        { status: 400 },
      )
    }

    const title = `${term} (${itemKind}): "${userAnswer}"`.slice(0, 140)
    const handle =
      'figmaHandle' in user && typeof user.figmaHandle === 'string' ? user.figmaHandle.trim() : ''
    const email = 'email' in user && typeof user.email === 'string' ? user.email.trim() : ''
    const submittedBy =
      handle && email ? `${handle} (${email})` : handle || email || String(user.id)

    const created = await payload.create({
      collection: 'definition-reports',
      user,
      overrideAccess: false,
      data: {
        title,
        itemKey,
        itemKind,
        term,
        pinyin,
        hskLevel,
        userAnswer,
        expectedDefinitions,
        note,
        resolved: false,
        submittedBy,
        owner: user.id,
      },
    })

    return jsonWithAuthHeaders({ ok: true, id: String(created.id) }, responseHeaders)
  } catch (err) {
    console.error('[study-api/definition-report] Error:', err)
    return jsonWithAuthHeaders(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to save definition report',
      },
      responseHeaders,
      { status: 500 },
    )
  }
}

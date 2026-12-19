import { authenticateStudyRequest, jsonWithAuthHeaders } from '@/lib/studyApiAuth'

export const dynamic = 'force-dynamic'

interface NotePayload {
  itemKey: string
  term: string
  customSynonyms?: string
  mnemonic?: string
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

    const body = (await request.json()) as NotePayload
    const itemKey = (body.itemKey || '').trim()
    const term = (body.term || '').trim()
    if (!itemKey || !term) {
      return jsonWithAuthHeaders(
        { ok: false, error: 'Missing itemKey or term' },
        responseHeaders,
        { status: 400 },
      )
    }

    const customSynonyms = (body.customSynonyms || '').trim()
    const mnemonic = (body.mnemonic || '').trim()

    const existing = await payload.find({
      collection: 'study-notes',
      user,
      overrideAccess: false,
      where: {
        and: [{ owner: { equals: user.id } }, { itemKey: { equals: itemKey } }],
      },
      limit: 1,
      depth: 0,
    })

    if (!customSynonyms && !mnemonic) {
      if (existing.docs[0]) {
        await payload.delete({
          collection: 'study-notes',
          id: existing.docs[0].id,
          user,
          overrideAccess: false,
        })
      }
      return jsonWithAuthHeaders({ ok: true, deleted: true }, responseHeaders)
    }

    if (existing.docs[0]) {
      const updated = await payload.update({
        collection: 'study-notes',
        id: existing.docs[0].id,
        user,
        overrideAccess: false,
        data: { term, customSynonyms, mnemonic },
      })
      return jsonWithAuthHeaders({ ok: true, id: String(updated.id) }, responseHeaders)
    }

    const created = await payload.create({
      collection: 'study-notes',
      user,
      overrideAccess: false,
      data: {
        owner: user.id,
        itemKey,
        term,
        customSynonyms,
        mnemonic,
      },
    })
    return jsonWithAuthHeaders({ ok: true, id: String(created.id) }, responseHeaders)
  } catch (err) {
    console.error('[study-api/note] Error:', err)
    return jsonWithAuthHeaders(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to save note' },
      responseHeaders,
      { status: 500 },
    )
  }
}

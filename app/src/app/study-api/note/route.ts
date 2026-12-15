import configPromise from '@payload-config'
import { getPayload } from 'payload'

export const dynamic = 'force-dynamic'

interface NotePayload {
  itemKey: string
  term: string
  customSynonyms?: string
  mnemonic?: string
}

export async function POST(request: Request) {
  try {
    const payload = await getPayload({ config: configPromise })
    const { user } = await payload.auth({ headers: request.headers })

    if (!user) {
      return Response.json({ ok: false, error: 'Not authenticated' }, { status: 401 })
    }

    const body = (await request.json()) as NotePayload
    const itemKey = (body.itemKey || '').trim()
    const term = (body.term || '').trim()
    if (!itemKey || !term) {
      return Response.json({ ok: false, error: 'Missing itemKey or term' }, { status: 400 })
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
      return Response.json({ ok: true, deleted: true })
    }

    if (existing.docs[0]) {
      const updated = await payload.update({
        collection: 'study-notes',
        id: existing.docs[0].id,
        user,
        overrideAccess: false,
        data: { term, customSynonyms, mnemonic },
      })
      return Response.json({ ok: true, id: String(updated.id) })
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
    return Response.json({ ok: true, id: String(created.id) })
  } catch (err) {
    console.error('[study-api/note] Error:', err)
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Failed to save note' },
      { status: 500 },
    )
  }
}

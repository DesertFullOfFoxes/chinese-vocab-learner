import { normalizeFontFamily, normalizeFontWeight, normalizeTheme } from '@/lib/fsrs'
import { authenticateStudyRequest, jsonWithAuthHeaders } from '@/lib/studyApiAuth'

export const dynamic = 'force-dynamic'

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

    const existingBuckets = await payload.find({
      collection: 'study-progress',
      user,
      overrideAccess: false,
      where: { owner: { equals: user.id } },
      limit: 20,
      depth: 0,
    })

    await Promise.all(
      existingBuckets.docs.map((doc) =>
        payload.delete({
          collection: 'study-progress',
          id: doc.id,
          user,
          overrideAccess: false,
        }),
      ),
    )

    const profiles = await payload.find({
      collection: 'learner-profiles',
      user,
      overrideAccess: false,
      where: { owner: { equals: user.id } },
      limit: 1,
      depth: 0,
    })
    if (profiles.docs[0]) {
      const prev = profiles.docs[0]
      await payload.update({
        collection: 'learner-profiles',
        id: prev.id,
        user,
        overrideAccess: false,
        data: {
          theme: normalizeTheme(prev.theme),
          fontWeight: normalizeFontWeight(prev.fontWeight),
          fontFamily: normalizeFontFamily(prev.fontFamily),
          learnedCount: 0,
          totalReviews: 0,
          streakDays: 0,
          lastStudyDay: '',
        },
      })
    }

    return jsonWithAuthHeaders({ ok: true }, responseHeaders)
  } catch (err) {
    console.error('[study-api/reset] Error:', err)
    return jsonWithAuthHeaders(
      { ok: false, error: err instanceof Error ? err.message : 'Reset failed' },
      responseHeaders,
      { status: 500 },
    )
  }
}

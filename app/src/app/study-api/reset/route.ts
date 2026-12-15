import configPromise from '@payload-config'
import { getPayload } from 'payload'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const payload = await getPayload({ config: configPromise })
    const { user } = await payload.auth({ headers: request.headers })

    if (!user) {
      return Response.json({ ok: false, error: 'Not authenticated' }, { status: 401 })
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
      await payload.update({
        collection: 'learner-profiles',
        id: profiles.docs[0].id,
        user,
        overrideAccess: false,
        data: {
          learnedCount: 0,
          totalReviews: 0,
          streakDays: 0,
          lastStudyDay: '',
        },
      })
    }

    return Response.json({ ok: true })
  } catch (err) {
    console.error('[study-api/reset] Error:', err)
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Reset failed' },
      { status: 500 },
    )
  }
}

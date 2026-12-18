import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { normalizeFontFamily, normalizeFontWeight } from '@/lib/fsrs'
import type { FsrsRecord, HskBucket, LearnerStats, UserSettings } from '@/lib/types'

export const dynamic = 'force-dynamic'

const VALID_BUCKETS = new Set<HskBucket>(['1', '2', '3', '4', '5', '6', '7-9'])

interface SyncPayload {
  settings?: UserSettings
  stats?: LearnerStats
  learnedCount?: number
  /** Full replacement per touched HSK bucket */
  buckets?: Partial<Record<HskBucket, Record<string, FsrsRecord>>>
}

export async function POST(request: Request) {
  try {
    const payload = await getPayload({ config: configPromise })
    const { user } = await payload.auth({ headers: request.headers })

    if (!user) {
      return Response.json({ ok: false, error: 'Not authenticated' }, { status: 401 })
    }

    const body = (await request.json()) as SyncPayload
    const userLabel =
      ('figmaHandle' in user && typeof user.figmaHandle === 'string' && user.figmaHandle) ||
      ('email' in user && typeof user.email === 'string' && user.email) ||
      String(user.id)

    // 1. Upsert LearnerProfile (settings + stats)
    if (body.settings || body.stats || typeof body.learnedCount === 'number') {
      const existing = await payload.find({
        collection: 'learner-profiles',
        user,
        overrideAccess: false,
        where: { owner: { equals: user.id } },
        limit: 1,
        depth: 0,
      })

      const profileData = {
        title: userLabel,
        owner: user.id,
        ...(body.settings
          ? {
              lessonBatchSize: body.settings.lessonBatchSize,
              desiredRetention: body.settings.desiredRetention,
              showTraditional: body.settings.showTraditional,
              livePinyinConvert: body.settings.livePinyinConvert,
              showExamplePinyin: body.settings.showExamplePinyin,
              autoPlayAudio: body.settings.autoPlayAudio,
              theme: body.settings.theme,
              fontWeight: normalizeFontWeight(body.settings.fontWeight),
              fontFamily: normalizeFontFamily(body.settings.fontFamily),
            }
          : {}),
        ...(body.stats
          ? {
              totalReviews: body.stats.totalReviews,
              streakDays: body.stats.streakDays,
              lastStudyDay: body.stats.lastStudyDay ?? undefined,
            }
          : {}),
        ...(typeof body.learnedCount === 'number' ? { learnedCount: body.learnedCount } : {}),
      }

      if (existing.docs[0]) {
        await payload.update({
          collection: 'learner-profiles',
          id: existing.docs[0].id,
          user,
          overrideAccess: false,
          data: profileData,
        })
      } else {
        await payload.create({
          collection: 'learner-profiles',
          user,
          overrideAccess: false,
          data: profileData,
        })
      }
    }

    // 2. Upsert only the touched HSK progress buckets
    if (body.buckets && typeof body.buckets === 'object') {
      const bucketEntries = Object.entries(body.buckets).filter(([b]) =>
        VALID_BUCKETS.has(b as HskBucket),
      ) as [HskBucket, Record<string, FsrsRecord>][]

      if (bucketEntries.length > 0) {
        const existingBuckets = await payload.find({
          collection: 'study-progress',
          user,
          overrideAccess: false,
          where: { owner: { equals: user.id } },
          limit: 20,
          depth: 0,
        })
        const byBucket = new Map(existingBuckets.docs.map((d) => [d.bucket, d]))

        await Promise.all(
          bucketEntries.map(async ([bucket, records]) => {
            const count = Object.keys(records).length
            const prev = byBucket.get(bucket)
            if (prev) {
              const prevRecs =
                prev.records && typeof prev.records === 'object' && !Array.isArray(prev.records)
                  ? (prev.records as Record<string, unknown>)
                  : {}
              const hasRemovedKeys = Object.keys(prevRecs).some((k) => !(k in records))

              // Figma Cloud Content API merges JSON object fields on update;
              // delete & recreate when keys are removed (e.g. Anki reload / JSON import)
              // so removed/leeched items never linger as ghosts.
              if (count === 0 || hasRemovedKeys) {
                await payload.delete({
                  collection: 'study-progress',
                  id: prev.id,
                  user,
                  overrideAccess: false,
                })
                if (count > 0) {
                  await payload.create({
                    collection: 'study-progress',
                    user,
                    overrideAccess: false,
                    data: {
                      title: `${userLabel} · HSK ${bucket}`,
                      owner: user.id,
                      bucket,
                      itemCount: count,
                      records: records as unknown as Record<string, unknown>,
                    },
                  })
                }
              } else {
                await payload.update({
                  collection: 'study-progress',
                  id: prev.id,
                  user,
                  overrideAccess: false,
                  data: {
                    title: `${userLabel} · HSK ${bucket}`,
                    itemCount: count,
                    records: records as unknown as Record<string, unknown>,
                  },
                })
              }
            } else if (count > 0) {
              await payload.create({
                collection: 'study-progress',
                user,
                overrideAccess: false,
                data: {
                  title: `${userLabel} · HSK ${bucket}`,
                  owner: user.id,
                  bucket,
                  itemCount: count,
                  records: records as unknown as Record<string, unknown>,
                },
              })
            }
          }),
        )
      }
    }

    return Response.json({ ok: true, syncedAt: Date.now() })
  } catch (err) {
    console.error('[study-api/sync] Error:', err)
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Sync failed' },
      { status: 500 },
    )
  }
}

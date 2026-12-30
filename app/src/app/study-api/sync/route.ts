import {
  mergeBucketRecords,
  normalizeFontFamily,
  normalizeFontWeight,
  normalizeTheme,
} from '@/lib/fsrs'
import { authenticateStudyRequest, jsonWithAuthHeaders } from '@/lib/studyApiAuth'
import type { FsrsRecord, HskBucket, LearnerStats, UserSettings } from '@/lib/types'

export const dynamic = 'force-dynamic'

const VALID_BUCKETS = new Set<HskBucket>(['1', '2', '3', '4', '5', '6', '7-9'])

interface SyncPayload {
  /**
   * 'merge' (default): merges incoming per-item deltas into existing cloud buckets so
   * multi-device reviews never clobber each other.
   * 'replace': full bucket replacement (used only for Anki reload / JSON backup import).
   */
  mode?: 'merge' | 'replace'
  settings?: UserSettings
  stats?: LearnerStats
  learnedCount?: number
  buckets?: Partial<Record<HskBucket, Record<string, FsrsRecord>>>
}

function coerceRecordMap(raw: unknown): Record<string, FsrsRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, FsrsRecord> = {}
  for (const [k, rec] of Object.entries(raw as Record<string, unknown>)) {
    if (rec && typeof rec === 'object' && typeof (rec as FsrsRecord).key === 'string') {
      out[k] = rec as FsrsRecord
    }
  }
  return out
}

export async function POST(request: Request) {
  let responseHeaders: Headers | undefined
  try {
    const auth = await authenticateStudyRequest(request)
    const { payload, user } = auth
    responseHeaders = auth.responseHeaders

    if (!user) {
      return jsonWithAuthHeaders(
        { ok: false, error: 'Not authenticated' },
        responseHeaders,
        { status: 401 },
      )
    }

    const body = (await request.json()) as SyncPayload
    const mode: 'merge' | 'replace' = body.mode === 'replace' ? 'replace' : 'merge'
    const userLabel =
      ('figmaHandle' in user && typeof user.figmaHandle === 'string' && user.figmaHandle) ||
      ('email' in user && typeof user.email === 'string' && user.email) ||
      String(user.id)

    let computedLearnedCount: number | undefined

    // 1. Persist study-progress buckets FIRST so a profile/settings schema hiccup
    // can NEVER prevent review progress from saving.
    const hasBuckets = Boolean(body.buckets && typeof body.buckets === 'object')
    if (hasBuckets && body.buckets) {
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
        const nextCountsByBucket = new Map<string, number>()
        for (const doc of existingBuckets.docs) {
          nextCountsByBucket.set(doc.bucket, Object.keys(coerceRecordMap(doc.records)).length)
        }

        await Promise.all(
          bucketEntries.map(async ([bucket, rawIncoming]) => {
            const incoming = coerceRecordMap(rawIncoming)
            const prev = byBucket.get(bucket)

            if (mode === 'replace') {
              const count = Object.keys(incoming).length
              nextCountsByBucket.set(bucket, count)
              if (prev) {
                const prevRecs = coerceRecordMap(prev.records)
                const hasRemovedKeys = Object.keys(prevRecs).some((k) => !(k in incoming))

                // Figma Cloud Content API merges JSON object fields on update;
                // delete & recreate when keys are removed (Anki reload / JSON import)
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
                        records: incoming as unknown as Record<string, unknown>,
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
                      records: incoming as unknown as Record<string, unknown>,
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
                    records: incoming as unknown as Record<string, unknown>,
                  },
                })
              }
              return
            }

            // Default 'merge' mode: merge only the changed records into server state
            if (Object.keys(incoming).length === 0) return

            if (prev) {
              const prevRecs = coerceRecordMap(prev.records)
              const merged = mergeBucketRecords(prevRecs, incoming)
              const count = Object.keys(merged).length
              nextCountsByBucket.set(bucket, count)

              await payload.update({
                collection: 'study-progress',
                id: prev.id,
                user,
                overrideAccess: false,
                data: {
                  title: `${userLabel} · HSK ${bucket}`,
                  itemCount: count,
                  records: merged as unknown as Record<string, unknown>,
                },
              })
            } else {
              const count = Object.keys(incoming).length
              nextCountsByBucket.set(bucket, count)
              await payload.create({
                collection: 'study-progress',
                user,
                overrideAccess: false,
                data: {
                  title: `${userLabel} · HSK ${bucket}`,
                  owner: user.id,
                  bucket,
                  itemCount: count,
                  records: incoming as unknown as Record<string, unknown>,
                },
              })
            }
          }),
        )

        let totalLearned = 0
        for (const c of nextCountsByBucket.values()) totalLearned += c
        computedLearnedCount = totalLearned
      }
    }

    // 2. Upsert LearnerProfile (settings + stats) in an isolated try/catch so
    // any profile validation issue can never abort or fail a completed progress save.
    let profileWarning: string | undefined
    const wantsProfileUpdate = Boolean(
      body.settings ||
        body.stats ||
        typeof body.learnedCount === 'number' ||
        typeof computedLearnedCount === 'number',
    )

    if (wantsProfileUpdate) {
      try {
        const existing = await payload.find({
          collection: 'learner-profiles',
          user,
          overrideAccess: false,
          where: { owner: { equals: user.id } },
          limit: 1,
          depth: 0,
        })
        const prevProfile = existing.docs[0]

        // Self-heal any legacy select option values (e.g. old 'medium' fontWeight)
        // on partial updates so Payload field validation never rejects stats saves.
        const healedSelectFields = prevProfile
          ? {
              theme: normalizeTheme(prevProfile.theme),
              fontWeight: normalizeFontWeight(prevProfile.fontWeight),
              fontFamily: normalizeFontFamily(prevProfile.fontFamily),
            }
          : {}

        let statsPatch: Record<string, unknown> = {}
        if (body.stats) {
          if (mode === 'merge' && prevProfile) {
            const prevLastDay = prevProfile.lastStudyDay ?? null
            const incLastDay = body.stats.lastStudyDay ?? null
            const bestLastDay =
              prevLastDay && incLastDay
                ? prevLastDay >= incLastDay
                  ? prevLastDay
                  : incLastDay
                : (incLastDay ?? prevLastDay)
            const bestStreak =
              incLastDay && (!prevLastDay || incLastDay > prevLastDay)
                ? body.stats.streakDays
                : incLastDay && prevLastDay && incLastDay === prevLastDay
                  ? Math.max(prevProfile.streakDays ?? 0, body.stats.streakDays)
                  : (prevProfile.streakDays ?? body.stats.streakDays)
            statsPatch = {
              totalReviews: Math.max(prevProfile.totalReviews ?? 0, body.stats.totalReviews),
              streakDays: bestStreak,
              ...(bestLastDay ? { lastStudyDay: bestLastDay } : {}),
            }
          } else {
            statsPatch = {
              totalReviews: body.stats.totalReviews,
              streakDays: body.stats.streakDays,
              lastStudyDay: body.stats.lastStudyDay ?? undefined,
            }
          }
        }

        const effectiveLearnedCount =
          typeof computedLearnedCount === 'number'
            ? computedLearnedCount
            : typeof body.learnedCount === 'number'
              ? body.learnedCount
              : undefined

        const profileData = {
          title: userLabel,
          owner: user.id,
          ...healedSelectFields,
          ...(body.settings
            ? {
                lessonBatchSize: body.settings.lessonBatchSize,
                desiredRetention: body.settings.desiredRetention,
                showTraditional: body.settings.showTraditional,
                livePinyinConvert: body.settings.livePinyinConvert,
                showExamplePinyin: body.settings.showExamplePinyin,
                showDictionary: body.settings.showDictionary,
                autoPlayAudio: body.settings.autoPlayAudio,
                theme: normalizeTheme(body.settings.theme),
                fontWeight: normalizeFontWeight(body.settings.fontWeight),
                fontFamily: normalizeFontFamily(body.settings.fontFamily),
              }
            : {}),
          ...statsPatch,
          ...(typeof effectiveLearnedCount === 'number'
            ? { learnedCount: effectiveLearnedCount }
            : {}),
        }

        if (prevProfile) {
          await payload.update({
            collection: 'learner-profiles',
            id: prevProfile.id,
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
      } catch (profileErr) {
        console.error('[study-api/sync] Profile update error:', profileErr)
        // If this request was ONLY a settings save (no buckets), surface the failure
        if (!hasBuckets) {
          throw profileErr
        }
        profileWarning =
          profileErr instanceof Error ? profileErr.message : 'Profile stats update failed'
      }
    }

    return jsonWithAuthHeaders(
      {
        ok: true,
        syncedAt: Date.now(),
        ...(profileWarning ? { profileWarning } : {}),
      },
      responseHeaders,
    )
  } catch (err) {
    console.error('[study-api/sync] Error:', err)
    return jsonWithAuthHeaders(
      { ok: false, error: err instanceof Error ? err.message : 'Sync failed' },
      responseHeaders,
      { status: 500 },
    )
  }
}

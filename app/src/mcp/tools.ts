import { defineTool } from '@payloadcms/plugin-mcp'
import { addDaysToDayKey, getStudyDayKey } from '@/lib/fsrs'
import type { FsrsRecord, HskBucket } from '@/lib/types'

const VALID_BUCKETS = new Set<HskBucket>(['1', '2', '3', '4', '5', '6', '7-9'])

function getUserLabel(user: unknown): string {
  if (!user || typeof user !== 'object') return 'user'
  const u = user as Record<string, unknown>
  if (typeof u.figmaHandle === 'string' && u.figmaHandle) return u.figmaHandle
  if (typeof u.email === 'string' && u.email) return u.email
  return String(u.id ?? 'user')
}

function asRecordsMap(raw: unknown): Record<string, FsrsRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  return { ...(raw as Record<string, FsrsRecord>) }
}

/**
 * Summarize the authenticated learner's FSRS study progress across all HSK buckets
 * without dumping large raw JSON payloads.
 */
export const getStudyProgressSummaryTool = defineTool({
  description:
    "Summarize the authenticated user's FSRS study progress across all HSK buckets (totals, Hanzi vs Vocab counts, due today, due tomorrow, burned, retired, and per-bucket breakdown).",
  annotations: {
    title: 'Get Study Progress Summary',
    readOnlyHint: true,
    idempotentHint: true,
  },
  input: {
    type: 'object',
    properties: {
      todayKey: {
        type: 'string',
        description:
          'Optional YYYY-MM-DD study day key to compute due counts against (defaults to server study day).',
      },
    },
    additionalProperties: false,
  } as const,
}).handler(async ({ input, req }) => {
  if (!req.user) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'Authentication required.' }],
    }
  }

  const today =
    typeof input.todayKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.todayKey)
      ? input.todayKey
      : getStudyDayKey()
  const tomorrow = addDaysToDayKey(today, 1)

  const [progressRes, profileRes] = await Promise.all([
    req.payload.find({
      collection: 'study-progress',
      user: req.user,
      overrideAccess: false,
      where: { owner: { equals: req.user.id } },
      limit: 20,
      depth: 0,
    }),
    req.payload.find({
      collection: 'learner-profiles',
      user: req.user,
      overrideAccess: false,
      where: { owner: { equals: req.user.id } },
      limit: 1,
      depth: 0,
    }),
  ])

  let total = 0
  let hanziCount = 0
  let vocabCount = 0
  let activeCount = 0
  let dueToday = 0
  let dueTomorrow = 0
  let burnedCount = 0
  let retiredCount = 0
  let nextDueDay: string | null = null

  const byBucket: Record<
    string,
    { total: number; hanzi: number; vocab: number; dueToday: number; burned: number; retired: number }
  > = {}

  for (const doc of progressRes.docs) {
    const bucket = String(doc.bucket)
    const records = asRecordsMap(doc.records)
    const stats = { total: 0, hanzi: 0, vocab: 0, dueToday: 0, burned: 0, retired: 0 }

    for (const [key, rec] of Object.entries(records)) {
      total++
      stats.total++
      if (key.startsWith('hanzi:')) {
        hanziCount++
        stats.hanzi++
      } else {
        vocabCount++
        stats.vocab++
      }

      if (rec?.burned) {
        burnedCount++
        stats.burned++
      } else if (rec?.retired) {
        retiredCount++
        stats.retired++
      } else if (rec?.dueDay) {
        activeCount++
        if (rec.dueDay <= today) {
          dueToday++
          stats.dueToday++
        } else {
          if (rec.dueDay === tomorrow) dueTomorrow++
          if (!nextDueDay || rec.dueDay < nextDueDay) nextDueDay = rec.dueDay
        }
      }
    }

    byBucket[bucket] = stats
  }

  const profile = profileRes.docs[0]
  const summary = {
    user: getUserLabel(req.user),
    today,
    total,
    hanziCount,
    vocabCount,
    activeCount,
    dueToday,
    dueTomorrow,
    burnedCount,
    retiredCount,
    nextDueDay,
    desiredRetention: profile?.desiredRetention ?? 0.85,
    totalReviews: profile?.totalReviews ?? 0,
    streakDays: profile?.streakDays ?? 0,
    byBucket,
  }

  return {
    content: [{ type: 'text', text: JSON.stringify(summary, null, 2) }],
  }
})

/**
 * Safely upsert or remove individual FSRS item records inside the authenticated user's
 * sharded `study-progress` buckets, automatically using delete+recreate when removing keys
 * so Figma Cloud's JSON merge never leaves ghost items behind.
 */
export const updateStudyProgressRecordsTool = defineTool({
  description:
    "Safely upsert or remove specific FSRS item records in the authenticated user's sharded `study-progress` buckets (handles Figma Cloud JSON-merge key deletions cleanly and updates `learner-profiles.learnedCount`).",
  annotations: {
    title: 'Update Study Progress Records',
    destructiveHint: true,
  },
  input: {
    type: 'object',
    properties: {
      removeKeys: {
        type: 'array',
        items: { type: 'string' },
        description: 'Exact item keys to delete across all buckets (e.g. ["hanzi:口", "vocab:L1-0001"]).',
      },
      removeKeyPrefix: {
        type: 'string',
        description:
          'Optional prefix of keys to delete across all buckets (e.g. "hanzi:" to reset all individual Hanzi).',
      },
      upsertByBucket: {
        type: 'object',
        description:
          'Map of HSK bucket ("1".."6" or "7-9") -> map of itemKey -> full FsrsRecord object to insert or overwrite.',
        additionalProperties: {
          type: 'object',
          additionalProperties: true,
        },
      },
    },
    additionalProperties: false,
  } as const,
}).handler(async ({ input, req }) => {
  if (!req.user) {
    return {
      isError: true,
      content: [{ type: 'text', text: 'Authentication required.' }],
    }
  }

  const removeSet = new Set<string>(
    Array.isArray(input.removeKeys)
      ? input.removeKeys.filter((k): k is string => typeof k === 'string')
      : [],
  )
  const removePrefix =
    typeof input.removeKeyPrefix === 'string' && input.removeKeyPrefix.length > 0
      ? input.removeKeyPrefix
      : null
  const upsertByBucket =
    input.upsertByBucket && typeof input.upsertByBucket === 'object' && !Array.isArray(input.upsertByBucket)
      ? (input.upsertByBucket as Record<string, Record<string, FsrsRecord>>)
      : {}

  const existingRes = await req.payload.find({
    collection: 'study-progress',
    user: req.user,
    overrideAccess: false,
    where: { owner: { equals: req.user.id } },
    limit: 20,
    depth: 0,
  })

  const userLabel = getUserLabel(req.user)
  const byBucket = new Map(existingRes.docs.map((d) => [String(d.bucket), d]))
  const targetBuckets = new Set<string>([
    ...byBucket.keys(),
    ...Object.keys(upsertByBucket).filter((b) => VALID_BUCKETS.has(b as HskBucket)),
  ])

  let removedCount = 0
  let upsertedCount = 0
  let totalLearned = 0
  const touchedBuckets: string[] = []

  for (const bucket of targetBuckets) {
    if (!VALID_BUCKETS.has(bucket as HskBucket)) continue
    const prevDoc = byBucket.get(bucket)
    const prevRecords = asRecordsMap(prevDoc?.records)
    const nextRecords: Record<string, FsrsRecord> = { ...prevRecords }

    let bucketRemoved = 0
    let bucketUpserted = 0

    for (const key of Object.keys(nextRecords)) {
      if (removeSet.has(key) || (removePrefix && key.startsWith(removePrefix))) {
        delete nextRecords[key]
        bucketRemoved++
      }
    }

    const incoming = upsertByBucket[bucket]
    if (incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
      for (const [key, rec] of Object.entries(incoming)) {
        if (!rec || typeof rec !== 'object') continue
        nextRecords[key] = { ...rec, key: rec.key || key }
        bucketUpserted++
      }
    }

    const nextCount = Object.keys(nextRecords).length
    totalLearned += nextCount

    if (bucketRemoved === 0 && bucketUpserted === 0) {
      continue
    }

    removedCount += bucketRemoved
    upsertedCount += bucketUpserted
    touchedBuckets.push(bucket)

    if (prevDoc) {
      // Figma Cloud Content API merges JSON fields on update; delete+recreate when keys are removed
      if (nextCount === 0 || bucketRemoved > 0) {
        await req.payload.delete({
          collection: 'study-progress',
          id: prevDoc.id,
          user: req.user,
          overrideAccess: false,
        })
        if (nextCount > 0) {
          await req.payload.create({
            collection: 'study-progress',
            user: req.user,
            overrideAccess: false,
            data: {
              title: `${userLabel} · HSK ${bucket}`,
              owner: req.user.id,
              bucket: bucket as HskBucket,
              itemCount: nextCount,
              records: nextRecords as unknown as Record<string, unknown>,
            },
          })
        }
      } else {
        await req.payload.update({
          collection: 'study-progress',
          id: prevDoc.id,
          user: req.user,
          overrideAccess: false,
          data: {
            itemCount: nextCount,
            records: nextRecords as unknown as Record<string, unknown>,
          },
        })
      }
    } else if (nextCount > 0) {
      await req.payload.create({
        collection: 'study-progress',
        user: req.user,
        overrideAccess: false,
        data: {
          title: `${userLabel} · HSK ${bucket}`,
          owner: req.user.id,
          bucket: bucket as HskBucket,
          itemCount: nextCount,
          records: nextRecords as unknown as Record<string, unknown>,
        },
      })
    }
  }

  // Keep learner-profiles.learnedCount in sync
  const profileRes = await req.payload.find({
    collection: 'learner-profiles',
    user: req.user,
    overrideAccess: false,
    where: { owner: { equals: req.user.id } },
    limit: 1,
    depth: 0,
  })
  if (profileRes.docs[0]) {
    await req.payload.update({
      collection: 'learner-profiles',
      id: profileRes.docs[0].id,
      user: req.user,
      overrideAccess: false,
      data: { learnedCount: totalLearned },
    })
  }

  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(
          {
            ok: true,
            removedCount,
            upsertedCount,
            totalLearned,
            touchedBuckets,
          },
          null,
          2,
        ),
      },
    ],
  }
})

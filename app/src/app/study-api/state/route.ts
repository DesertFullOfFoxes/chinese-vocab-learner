import {
  DEFAULT_SETTINGS,
  DEFAULT_STATS,
  normalizeFontFamily,
  normalizeFontWeight,
  normalizeTheme,
} from '@/lib/fsrs'
import { authenticateStudyRequest, jsonWithAuthHeaders } from '@/lib/studyApiAuth'
import type { CloudUserInfo, FsrsRecord, LearnerStats, StudyNoteRecord, UserSettings } from '@/lib/types'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  let responseHeaders: Headers | undefined
  try {
    const auth = await authenticateStudyRequest(request)
    const { payload, user } = auth
    responseHeaders = auth.responseHeaders

    if (!user) {
      return jsonWithAuthHeaders(
        {
          authenticated: false,
          user: null,
          settings: DEFAULT_SETTINGS,
          stats: DEFAULT_STATS,
          srsMap: {},
          notes: {},
        },
        responseHeaders,
      )
    }

    const userInfo: CloudUserInfo = {
      id: String(user.id),
      email: 'email' in user && typeof user.email === 'string' ? user.email : '',
      figmaHandle:
        'figmaHandle' in user && typeof user.figmaHandle === 'string' ? user.figmaHandle : null,
      figmaImageUrl:
        'figmaImageUrl' in user && typeof user.figmaImageUrl === 'string'
          ? user.figmaImageUrl
          : null,
    }

    const [profileRes, progressRes, notesRes] = await Promise.all([
      payload.find({
        collection: 'learner-profiles',
        user,
        overrideAccess: false,
        where: { owner: { equals: user.id } },
        limit: 1,
        depth: 0,
      }),
      payload.find({
        collection: 'study-progress',
        user,
        overrideAccess: false,
        where: { owner: { equals: user.id } },
        limit: 20,
        depth: 0,
      }),
      payload.find({
        collection: 'study-notes',
        user,
        overrideAccess: false,
        where: { owner: { equals: user.id } },
        limit: 1000,
        depth: 0,
      }),
    ])

    const profile = profileRes.docs[0]
    const settings: UserSettings = profile
      ? {
          lessonBatchSize: profile.lessonBatchSize ?? DEFAULT_SETTINGS.lessonBatchSize,
          desiredRetention: profile.desiredRetention ?? DEFAULT_SETTINGS.desiredRetention,
          showTraditional: profile.showTraditional ?? DEFAULT_SETTINGS.showTraditional,
          livePinyinConvert: profile.livePinyinConvert ?? DEFAULT_SETTINGS.livePinyinConvert,
          showExamplePinyin: profile.showExamplePinyin ?? DEFAULT_SETTINGS.showExamplePinyin,
          showDictionary: profile.showDictionary ?? DEFAULT_SETTINGS.showDictionary,
          autoPlayAudio: profile.autoPlayAudio ?? DEFAULT_SETTINGS.autoPlayAudio,
          theme: normalizeTheme(profile.theme),
          fontWeight: normalizeFontWeight(profile.fontWeight),
          fontFamily: normalizeFontFamily(profile.fontFamily),
        }
      : { ...DEFAULT_SETTINGS }

    const stats: LearnerStats = profile
      ? {
          totalReviews: profile.totalReviews ?? 0,
          streakDays: profile.streakDays ?? 0,
          lastStudyDay: profile.lastStudyDay ?? null,
        }
      : { ...DEFAULT_STATS }

    const srsMap: Record<string, FsrsRecord> = {}
    for (const doc of progressRes.docs) {
      const records = doc.records
      if (records && typeof records === 'object' && !Array.isArray(records)) {
        for (const [k, rec] of Object.entries(records as Record<string, FsrsRecord>)) {
          if (rec && typeof rec === 'object' && typeof rec.key === 'string') {
            srsMap[k] = rec
          }
        }
      }
    }

    const notes: Record<string, StudyNoteRecord> = {}
    for (const doc of notesRes.docs) {
      if (doc.itemKey) {
        notes[doc.itemKey] = {
          id: String(doc.id),
          itemKey: doc.itemKey,
          term: doc.term,
          customSynonyms: doc.customSynonyms ?? '',
          mnemonic: doc.mnemonic ?? '',
        }
      }
    }

    return jsonWithAuthHeaders(
      {
        authenticated: true,
        user: userInfo,
        hasCloudProfile: Boolean(profile),
        settings,
        stats,
        srsMap,
        notes,
      },
      responseHeaders,
    )
  } catch (err) {
    console.error('[study-api/state] Error:', err)
    return jsonWithAuthHeaders(
      {
        authenticated: false,
        user: null,
        error: err instanceof Error ? err.message : 'Failed to load cloud state',
      },
      responseHeaders,
      { status: 500 },
    )
  }
}

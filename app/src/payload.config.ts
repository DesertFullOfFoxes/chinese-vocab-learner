import { mcpPlugin } from '@payloadcms/plugin-mcp'
import path from 'path'
import { buildFigmaConfig } from '@payloadcms/figma'
import { fileURLToPath } from 'url'

import { Users } from './collections/Users'
import { Media } from './collections/Media'
import { Folders } from './collections/Folders'
import { Tags } from './collections/Tags'
import { LearnerProfiles } from './collections/LearnerProfiles'
import { StudyProgress } from './collections/StudyProgress'
import { StudyNotes } from './collections/StudyNotes'
import { Feedback } from './collections/Feedback'
import { DefinitionReports } from './collections/DefinitionReports'
import { getStudyProgressSummaryTool, updateStudyProgressRecordsTool } from './mcp/tools'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildFigmaConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    Users,
    LearnerProfiles,
    StudyProgress,
    StudyNotes,
    Feedback,
    DefinitionReports,
    Media,
    Folders,
    Tags,
  ],
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  localization: {
    locales: [{ code: 'en', label: 'English' }],
    fallback: true,
    defaultLocale: 'en',
  },
  plugins: [
    mcpPlugin({
      collections: {
        feedback: {
          description:
            'User-submitted suggestions, bug reports, wrong-definition reports, and feature ideas with a `completed` checkbox and `adminNote`.',
        },
        'definition-reports': {
          description:
            'Logged when a learner accepts their own answer on a missed Meaning review: includes itemKey, term, userAnswer, expectedDefinitions, optional note, and a `resolved` checkbox for periodic definition audits.',
        },
        'study-progress': {
          description:
            'Sharded per-user FSRS progress buckets (HSK 1–6 and 7–9). Prefer `getStudyProgressSummary` for stats and `updateStudyProgressRecords` when deleting keys from `records`.',
        },
        'study-notes': {
          description:
            'Per-user custom accepted English synonyms (`customSynonyms`) and personal mnemonics per Hanzi or Vocab `itemKey`.',
        },
        'learner-profiles': {
          description:
            'Per-user study settings (desiredRetention, lessonBatchSize, theme, toggles) and streak/review stats.',
        },
      },
      mcp: {
        serverOptions: {
          serverInfo: {
            name: 'chinese-vocab-grinder',
            version: '1.0.0',
          },
        },
      },
      tools: {
        getStudyProgressSummary: getStudyProgressSummaryTool,
        updateStudyProgressRecords: updateStudyProgressRecordsTool,
      },
    }),
  ],
  figma: {},
})

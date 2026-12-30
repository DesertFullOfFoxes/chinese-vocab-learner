import type { Access, CollectionConfig } from 'payload'

const ownRecordOnly: Access = ({ req }) => {
  if (!req.user) return false
  return {
    owner: {
      equals: req.user.id,
    },
  }
}

export const LearnerProfiles: CollectionConfig = {
  slug: 'learner-profiles',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'desiredRetention', 'learnedCount', 'streakDays', 'updatedAt'],
    group: 'Chinese Learning',
  },
  access: {
    read: ownRecordOnly,
    create: ({ req }) => Boolean(req.user),
    update: ownRecordOnly,
    delete: ownRecordOnly,
  },
  versions: false,
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
    },
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      unique: true,
      index: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'lessonBatchSize',
      type: 'number',
      defaultValue: 5,
      min: 1,
      max: 50,
    },
    {
      name: 'desiredRetention',
      type: 'number',
      defaultValue: 0.85,
      min: 0.7,
      max: 0.97,
      admin: {
        description: 'FSRS target recall probability (e.g. 0.85 = 85%)',
      },
    },
    {
      name: 'showTraditional',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'livePinyinConvert',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'showExamplePinyin',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'showDictionary',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'autoPlayAudio',
      type: 'checkbox',
      defaultValue: true,
    },
    {
      name: 'theme',
      type: 'select',
      defaultValue: 'system',
      options: [
        { label: 'System', value: 'system' },
        { label: 'Light', value: 'light' },
        { label: 'Dark', value: 'dark' },
      ],
    },
    {
      name: 'fontFamily',
      type: 'select',
      defaultValue: 'sans',
      options: [
        { label: 'Sans', value: 'sans' },
        { label: 'Serif', value: 'serif' },
        { label: 'Kai', value: 'kai' },
      ],
    },
    {
      name: 'fontWeight',
      type: 'select',
      defaultValue: 'regular',
      options: [
        { label: 'Light', value: 'light' },
        { label: 'Regular', value: 'regular' },
        { label: 'Bold', value: 'bold' },
      ],
    },
    {
      name: 'learnedCount',
      type: 'number',
      defaultValue: 0,
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'totalReviews',
      type: 'number',
      defaultValue: 0,
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'streakDays',
      type: 'number',
      defaultValue: 0,
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'lastStudyDay',
      type: 'text',
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
  ],
}

import type { Access, CollectionConfig } from 'payload'

const ownRecordOnly: Access = ({ req }) => {
  if (!req.user) return false
  return {
    owner: {
      equals: req.user.id,
    },
  }
}

/**
 * Sharded per-user FSRS progress store (1 document per HSK level bucket: 1..6, 7-9).
 * Keeps total documents per learner <= 7 while keeping per-save JSON payloads compact
 * and cloud-friendly for Figma Cloud Content API.
 */
export const StudyProgress: CollectionConfig = {
  slug: 'study-progress',
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'bucket', 'itemCount', 'updatedAt'],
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
      index: true,
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'bucket',
      type: 'select',
      required: true,
      index: true,
      options: [
        { label: 'HSK 1', value: '1' },
        { label: 'HSK 2', value: '2' },
        { label: 'HSK 3', value: '3' },
        { label: 'HSK 4', value: '4' },
        { label: 'HSK 5', value: '5' },
        { label: 'HSK 6', value: '6' },
        { label: 'HSK 7–9', value: '7-9' },
      ],
      admin: {
        position: 'sidebar',
      },
    },
    {
      name: 'itemCount',
      type: 'number',
      defaultValue: 0,
      admin: {
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'records',
      type: 'json',
      required: true,
      defaultValue: {},
      admin: {
        description: 'Map of itemKey (e.g. hanzi:爱, vocab:L1-0001) to FSRS scheduling state.',
      },
    },
  ],
}

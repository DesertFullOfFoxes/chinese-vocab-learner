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
 * Personal study notes, mnemonics, and custom accepted English synonyms for any
 * Hanzi or Vocab item — editable directly in the app or via Payload Admin.
 */
export const StudyNotes: CollectionConfig = {
  slug: 'study-notes',
  admin: {
    useAsTitle: 'term',
    defaultColumns: ['term', 'itemKey', 'customSynonyms', 'updatedAt'],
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
      name: 'term',
      type: 'text',
      required: true,
      admin: {
        description: 'Display character or vocabulary term (e.g. 打, 喜欢)',
      },
    },
    {
      name: 'itemKey',
      type: 'text',
      required: true,
      index: true,
      admin: {
        description: 'Curriculum key (e.g. hanzi:打 or vocab:L1-0056)',
        position: 'sidebar',
      },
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
      name: 'customSynonyms',
      type: 'text',
      admin: {
        description: 'Comma-separated extra English meanings accepted during reviews',
      },
    },
    {
      name: 'mnemonic',
      type: 'textarea',
      admin: {
        description: 'Personal memory aid or grammar note shown during study & review',
      },
    },
  ],
}

import type { CollectionConfig } from 'payload'

/**
 * Logged whenever a learner uses "Add & accept" on a missed Meaning review,
 * capturing the learner's answer, the card's current written definitions, and
 * an optional explanation so definitions can be periodically audited & improved.
 */
export const DefinitionReports: CollectionConfig = {
  slug: 'definition-reports',
  labels: {
    singular: 'Definition Report',
    plural: 'Definition Reports',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'itemKind', 'hskLevel', 'userAnswer', 'resolved', 'createdAt'],
    group: 'Chinese Learning',
  },
  defaultSort: '-createdAt',
  access: {
    read: ({ req }) => Boolean(req.user),
    create: ({ req }) => Boolean(req.user),
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) => Boolean(req.user),
  },
  versions: false,
  fields: [
    {
      name: 'title',
      type: 'text',
      required: true,
      admin: {
        description: 'Summary of the reported card and accepted answer',
      },
    },
    {
      name: 'itemKey',
      type: 'text',
      required: true,
      index: true,
      admin: {
        description: 'Canonical curriculum key (e.g. vocab:L1-0238 or hanzi:口)',
      },
    },
    {
      name: 'itemKind',
      type: 'select',
      required: true,
      options: [
        { label: 'Vocab', value: 'vocab' },
        { label: 'Hanzi', value: 'hanzi' },
      ],
    },
    {
      name: 'term',
      type: 'text',
      required: true,
      index: true,
      admin: {
        description: 'Simplified Chinese character or word',
      },
    },
    {
      name: 'pinyin',
      type: 'text',
      admin: {
        description: 'Pinyin reading(s) on the card',
      },
    },
    {
      name: 'hskLevel',
      type: 'text',
      admin: {
        description: 'HSK level of the card',
      },
    },
    {
      name: 'userAnswer',
      type: 'text',
      required: true,
      admin: {
        description: 'Answer submitted and accepted by the learner',
      },
    },
    {
      name: 'expectedDefinitions',
      type: 'textarea',
      required: true,
      admin: {
        description: 'Written definitions currently on the card at the time of review',
      },
    },
    {
      name: 'note',
      type: 'textarea',
      admin: {
        description:
          'Optional explanation from the learner about why their answer is right or why the original definitions were lacking',
      },
    },
    {
      name: 'resolved',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Check when this definition report has been reviewed / resolved',
      },
    },
    {
      name: 'adminNote',
      type: 'textarea',
      admin: {
        position: 'sidebar',
        description: 'Optional resolution note (e.g. added synonym to dataset)',
      },
    },
    {
      name: 'submittedBy',
      type: 'text',
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'User handle / email at time of submission',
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
        readOnly: true,
      },
    },
  ],
}

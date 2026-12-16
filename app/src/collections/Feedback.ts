import type { CollectionConfig } from 'payload'

/**
 * User-submitted feedback, bug reports, wrong-definition reports, and feature ideas.
 * Manageable in Payload Admin with a Completed toggle and optional admin notes.
 */
export const Feedback: CollectionConfig = {
  slug: 'feedback',
  labels: {
    singular: 'Feedback',
    plural: 'Feedback',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'category', 'completed', 'submittedBy', 'createdAt'],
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
        description: 'Short summary of the feedback item',
      },
    },
    {
      name: 'category',
      type: 'select',
      required: true,
      defaultValue: 'general',
      options: [
        { label: 'General', value: 'general' },
        { label: 'Definition / Data', value: 'definition' },
        { label: 'Bug', value: 'bug' },
        { label: 'Feature Request', value: 'feature' },
      ],
    },
    {
      name: 'message',
      type: 'textarea',
      required: true,
      admin: {
        description: 'Full details submitted by the user',
      },
    },
    {
      name: 'completed',
      type: 'checkbox',
      defaultValue: false,
      index: true,
      admin: {
        position: 'sidebar',
        description: 'Check when this feedback item has been resolved / completed',
      },
    },
    {
      name: 'adminNote',
      type: 'textarea',
      admin: {
        position: 'sidebar',
        description: 'Optional internal resolution note',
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

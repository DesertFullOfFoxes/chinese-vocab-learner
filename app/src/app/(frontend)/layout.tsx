import type { Metadata, Viewport } from 'next'
import React from 'react'
import './styles.css'

export const metadata: Metadata = {
  title: 'Chinese Vocab Learner',
  description: 'Progressive HSK 3.0 Hanzi & Vocabulary trainer with day-based FSRS and Figma Cloud sync.',
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: '32x32' },
    ],
    shortcut: '/favicon.ico',
    apple: '/apple-touch-icon.png',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Chinese Vocab',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout(props: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{props.children}</body>
    </html>
  )
}

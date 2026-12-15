'use client'

import { isSpeechSupported, speakChinese } from '@/lib/audio'

interface AudioButtonProps {
  text: string
  label?: string
  title?: string
  variant?: 'subtle' | 'banner'
  rate?: number
}

export function AudioButton({
  text,
  label,
  title = 'Listen to pronunciation',
  variant = 'subtle',
  rate = 0.92,
}: AudioButtonProps) {
  if (!isSpeechSupported() || !text.trim()) return null

  return (
    <button
      type="button"
      className={`audio-btn ${variant === 'banner' ? 'on-banner' : ''}`}
      title={title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation()
        speakChinese(text, rate)
      }}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      </svg>
      {label && <span>{label}</span>}
    </button>
  )
}

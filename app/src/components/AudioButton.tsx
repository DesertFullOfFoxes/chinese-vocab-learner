'use client'

import { useState } from 'react'
import { isSpeechSupported, speakChinese } from '@/lib/audio'
import { IconVolume } from './Icons'

interface AudioButtonProps {
  text: string
  label?: string
  title?: string
  variant?: 'subtle' | 'banner' | 'pill'
  rate?: number
  shortcut?: string
}

export function AudioButton({
  text,
  label,
  title = 'Listen to pronunciation',
  variant = 'subtle',
  rate = 0.92,
  shortcut,
}: AudioButtonProps) {
  const [pulse, setPulse] = useState(false)

  if (!isSpeechSupported() || !text.trim()) return null

  return (
    <button
      type="button"
      className={`audio-btn audio-btn--${variant} ${pulse ? 'is-speaking' : ''}`}
      title={shortcut ? `${title} (${shortcut})` : title}
      aria-label={title}
      onClick={(e) => {
        e.stopPropagation()
        speakChinese(text, rate)
        setPulse(true)
        window.setTimeout(() => setPulse(false), 420)
      }}
    >
      <IconVolume size={variant === 'banner' ? 18 : 15} />
      {label && <span>{label}</span>}
      {shortcut && <kbd className="kbd-cap">{shortcut}</kbd>}
    </button>
  )
}

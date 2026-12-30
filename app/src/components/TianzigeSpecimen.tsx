'use client'

interface TianzigeSpecimenProps {
  term: string
  kind: 'hanzi' | 'vocab'
  size?: 'stage' | 'drawer' | 'preview'
}

/**
 * Clean unboxed CJK character specimen typography for the study stage,
 * dossier header, and settings font preview.
 */
export function TianzigeSpecimen({ term, kind, size = 'stage' }: TianzigeSpecimenProps) {
  const chars = Array.from(term)
  const lengthClass =
    chars.length >= 6 ? 'is-extra-long' : chars.length >= 4 ? 'is-long' : ''

  return (
    <div
      className={`tianzige-row tianzige-row--${size} tianzige-row--${kind} ${lengthClass}`.trim()}
      aria-label={term}
    >
      <span className="tianzige-char cjk">{term}</span>
    </div>
  )
}

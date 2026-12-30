export function parseUserDefinitions(raw?: string): string[] {
  if (!raw) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const part of raw.split(/[;,]/)) {
    const cleaned = part.replace(/\s+/g, ' ').trim()
    if (!cleaned) continue
    const lower = cleaned.toLowerCase()
    if (!seen.has(lower)) {
      seen.add(lower)
      out.push(cleaned)
    }
  }
  return out
}

export function formatUserDefinitions(defs: string[]): string {
  return defs.join(', ')
}

export function appendUserDefinitions(
  existingRaw: string | undefined,
  incomingRaw: string,
): { nextRaw: string; added: string[] } {
  const existing = parseUserDefinitions(existingRaw)
  const incoming = parseUserDefinitions(incomingRaw)
  if (incoming.length === 0) {
    return { nextRaw: formatUserDefinitions(existing), added: [] }
  }

  const seen = new Set(existing.map((d) => d.toLowerCase()))
  const added: string[] = []
  for (const cand of incoming) {
    const lower = cand.toLowerCase()
    if (!seen.has(lower)) {
      seen.add(lower)
      added.push(cand)
    }
  }

  if (added.length === 0) {
    return { nextRaw: formatUserDefinitions(existing), added: [] }
  }

  return {
    nextRaw: formatUserDefinitions([...existing, ...added]),
    added,
  }
}

export function removeUserDefinitionFromRaw(
  existingRaw: string | undefined,
  target: string,
): string {
  const existing = parseUserDefinitions(existingRaw)
  const lower = target.toLowerCase()
  const remaining = existing.filter((d) => d.toLowerCase() !== lower)
  return formatUserDefinitions(remaining)
}

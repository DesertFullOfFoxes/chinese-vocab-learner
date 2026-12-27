/**
 * Merges duplicate-term (homograph) entries in `data/vocab.json` into single unified
 * multi-sense VocabEntry cards, preserving all readings, definitions, POS tags,
 * explanations, traditional variants, and interleaved examples across senses.
 *
 * Also remaps any merged-away vocab IDs in `data/anki_progress.json` and
 * `app/public/data/anki_progress.json` using conservative FSRS merging.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoDir = path.resolve(__dirname, '..')
const dataDir = path.join(repoDir, 'data')
const appPublicDataDir = path.join(repoDir, 'app', 'public', 'data')

function dedupeStrings(list) {
  const seen = new Set()
  const out = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'string') continue
    const key = raw.trim().toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(raw.trim())
  }
  return out
}

function mergeAnkiRecords(keepRec, remRec, keepKey) {
  if (!keepRec) return { ...remRec, key: keepKey }
  if (!remRec) return { ...keepRec, key: keepKey }

  const keepInactive = Boolean(keepRec.retired)
  const remInactive = Boolean(remRec.retired)
  if (keepInactive && !remInactive) return { ...remRec, key: keepKey }
  if (!keepInactive && remInactive) return { ...keepRec, key: keepKey }

  // Both active (or both retired): choose the more conservative scheduling state
  const keepS = typeof keepRec.stability === 'number' ? keepRec.stability : 7
  const remS = typeof remRec.stability === 'number' ? remRec.stability : 7
  const base = remS < keepS ? remRec : keepRec

  const dueDay =
    keepRec.dueDay && remRec.dueDay
      ? keepRec.dueDay <= remRec.dueDay
        ? keepRec.dueDay
        : remRec.dueDay
      : (base.dueDay ?? keepRec.dueDay ?? remRec.dueDay ?? null)

  const lastReviewDay =
    keepRec.lastReviewDay && remRec.lastReviewDay
      ? keepRec.lastReviewDay >= remRec.lastReviewDay
        ? keepRec.lastReviewDay
        : remRec.lastReviewDay
      : (base.lastReviewDay ?? keepRec.lastReviewDay ?? remRec.lastReviewDay)

  const nextReviewAt =
    typeof keepRec.nextReviewAt === 'number' && typeof remRec.nextReviewAt === 'number'
      ? Math.min(keepRec.nextReviewAt, remRec.nextReviewAt)
      : (base.nextReviewAt ?? keepRec.nextReviewAt ?? remRec.nextReviewAt)

  return {
    ...base,
    key: keepKey,
    stability: Math.min(keepS, remS),
    difficulty: Math.max(keepRec.difficulty ?? 5.28, remRec.difficulty ?? 5.28),
    dueDay,
    ...(nextReviewAt !== undefined ? { nextReviewAt } : {}),
    lastReviewDay,
    reps: Math.max(keepRec.reps ?? 1, remRec.reps ?? 1),
    lapses: Math.max(keepRec.lapses ?? 0, remRec.lapses ?? 0),
    learnedAt: Math.min(keepRec.learnedAt ?? Date.now(), remRec.learnedAt ?? Date.now()),
    retired: keepInactive && remInactive,
  }
}

const vocabPath = path.join(dataDir, 'vocab.json')
const vocab = JSON.parse(fs.readFileSync(vocabPath, 'utf8'))

const byTerm = new Map()
for (const v of vocab) {
  if (!byTerm.has(v.term)) byTerm.set(v.term, [])
  byTerm.get(v.term).push(v)
}

const idToKeepId = new Map()
const mergedByKeepId = new Map()
let mergedGroupCount = 0
let removedCount = 0

for (const [term, group] of byTerm.entries()) {
  if (group.length <= 1) continue
  mergedGroupCount++

  const sorted = [...group].sort((a, b) => a.hskLevelNum - b.hskLevelNum || a.order - b.order)
  const primary = sorted[0]
  const mergedIds = sorted.slice(1).map((v) => v.id)
  removedCount += mergedIds.length
  for (const rid of mergedIds) {
    idToKeepId.set(rid, primary.id)
  }

  // Combine pronunciations preserving 1:1 alignment between pinyin and pinyinNumbered
  const pinyin = []
  const pinyinNumbered = []
  const pronunciations = []
  const seenPy = new Set()

  for (const entry of sorted) {
    const count = Math.max(entry.pinyin.length, entry.pinyinNumbered.length)
    for (let i = 0; i < count; i++) {
      const py = entry.pinyin[i] ?? ''
      const num = entry.pinyinNumbered[i] ?? ''
      const key = `${py}|${num}`
      if (!py || seenPy.has(key)) continue
      seenPy.add(key)
      pinyin.push(py)
      pinyinNumbered.push(num)
      pronunciations.push({ pinyin: py, numbered: num })
    }
  }

  // Distinct traditional forms (only set traditionalVariants if >1 unique form)
  const tradVariants = dedupeStrings(sorted.map((v) => v.traditional))

  // Build structured senses (preserving each original split entry cleanly)
  const senses = sorted.map((entry) => ({
    pinyin: entry.pinyin[0] ?? '',
    pinyinNumbered: entry.pinyinNumbered[0] ?? '',
    pos: dedupeStrings(entry.pos ?? []),
    definitions: dedupeStrings(entry.definitions ?? []),
    ...(entry.explanation ? { explanation: entry.explanation } : {}),
    ...(entry.traditional !== primary.traditional ? { traditional: entry.traditional } : {}),
    ...(entry.hskLevel !== primary.hskLevel ? { hskLevel: entry.hskLevel } : {}),
  }))

  // Interleave examples round-robin across senses so every sense is illustrated early
  const examples = []
  const seenExZh = new Set()
  const maxExLen = Math.max(...sorted.map((e) => (e.examples ?? []).length), 0)
  for (let i = 0; i < maxExLen; i++) {
    for (const entry of sorted) {
      const ex = (entry.examples ?? [])[i]
      if (!ex || !ex.zh || seenExZh.has(ex.zh)) continue
      seenExZh.add(ex.zh)
      examples.push(ex)
    }
  }

  const definitions = dedupeStrings(sorted.flatMap((v) => v.definitions ?? []))
  const pos = dedupeStrings(sorted.flatMap((v) => v.pos ?? []))
  const classifiers = dedupeStrings(sorted.flatMap((v) => v.classifiers ?? []))
  const variants = dedupeStrings(sorted.flatMap((v) => v.variants ?? []))
  const frequencies = sorted.map((v) => v.frequency).filter((f) => typeof f === 'number')
  const frequency = frequencies.length > 0 ? Math.min(...frequencies) : (primary.frequency ?? null)

  const mergedEntry = {
    ...primary,
    ...(tradVariants.length > 1 ? { traditionalVariants: tradVariants } : {}),
    mergedIds,
    pos,
    pinyin,
    pinyinNumbered,
    pronunciations,
    definitions,
    senses,
    explanation: primary.explanation ?? null,
    classifiers,
    ...(variants.length > 0 ? { variants } : {}),
    frequency,
    examples,
  }

  mergedByKeepId.set(primary.id, mergedEntry)
}

const nextVocab = []
for (const v of vocab) {
  if (idToKeepId.has(v.id)) continue
  const entry = mergedByKeepId.get(v.id) ?? v
  nextVocab.push({
    ...entry,
    order: nextVocab.length + 1,
  })
}

fs.writeFileSync(vocabPath, JSON.stringify(nextVocab, null, 2) + '\n', 'utf8')
console.log(
  `Merged ${mergedGroupCount} homograph groups (${removedCount} duplicate entries removed): ${vocab.length} -> ${nextVocab.length} vocab entries.`,
)

// Update data/anki_progress.json and app/public/data/anki_progress.json
const ankiPath = path.join(dataDir, 'anki_progress.json')
if (fs.existsSync(ankiPath)) {
  const anki = JSON.parse(fs.readFileSync(ankiPath, 'utf8'))
  const nextVocabMap = {}
  let remappedCount = 0
  let mergedPairCount = 0

  for (const [key, rec] of Object.entries(anki.vocab ?? {})) {
    const rawId = key.startsWith('vocab:') ? key.slice(6) : key
    const keepId = idToKeepId.get(rawId)
    const targetKey = keepId ? `vocab:${keepId}` : key
    if (keepId) remappedCount++
    if (nextVocabMap[targetKey]) {
      mergedPairCount++
      nextVocabMap[targetKey] = mergeAnkiRecords(nextVocabMap[targetKey], rec, targetKey)
    } else {
      nextVocabMap[targetKey] = { ...rec, key: targetKey }
    }
  }

  const prevCount = Object.keys(anki.vocab ?? {}).length
  const nextCount = Object.keys(nextVocabMap).length
  anki.vocab = nextVocabMap
  if (anki.stats && typeof anki.stats === 'object') {
    if (typeof anki.stats.vocabMatched === 'number') anki.stats.vocabMatched = nextCount
    if (typeof anki.stats.vocabCount === 'number') anki.stats.vocabCount = nextCount
  }

  const serialized = JSON.stringify(anki, null, 2) + '\n'
  fs.writeFileSync(ankiPath, serialized, 'utf8')
  const appAnkiPath = path.join(appPublicDataDir, 'anki_progress.json')
  if (fs.existsSync(appAnkiPath)) {
    fs.writeFileSync(appAnkiPath, serialized, 'utf8')
  }
  console.log(
    `Updated anki_progress.json: ${prevCount} -> ${nextCount} vocab records (${remappedCount} remapped, ${mergedPairCount} sibling pairs merged).`,
  )
}

/**
 * Builds `data/dictionary.json` and `app/public/data/dictionary.json` from the
 * official CC-CEDICT source in `.cache/cedict.txt.gz`, scoped to all Hanzi and
 * Vocab terms in the curriculum.
 *
 * Keeps authentic CC-CEDICT definitions while converting numbered Pinyin to
 * tone-marked Pinyin, formatting inline cross-references cleanly, dropping pure
 * archaic-variant-pointer noise when real entries exist, and sorting common
 * senses before surnames/proper nouns.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoDir = path.resolve(__dirname, '..')
const dataDir = path.join(repoDir, 'data')
const appPublicDataDir = path.join(repoDir, 'app', 'public', 'data')
const cedictGzPath = path.join(repoDir, '.cache', 'cedict.txt.gz')

const TONE_MAP = {
  a: ['ā', 'á', 'ǎ', 'à'],
  e: ['ē', 'é', 'ě', 'è'],
  i: ['ī', 'í', 'ǐ', 'ì'],
  o: ['ō', 'ó', 'ǒ', 'ò'],
  u: ['ū', 'ú', 'ǔ', 'ù'],
  ü: ['ǖ', 'ǘ', 'ǚ', 'ǜ'],
  A: ['Ā', 'Á', 'Ǎ', 'À'],
  E: ['Ē', 'É', 'Ě', 'È'],
  I: ['Ī', 'Í', 'Ǐ', 'Ì'],
  O: ['Ō', 'Ó', 'Ǒ', 'Ò'],
  U: ['Ū', 'Ú', 'Ǔ', 'Ù'],
  Ü: ['Ǖ', 'Ǘ', 'Ǚ', 'Ǜ'],
}

function markSyllable(rawToken) {
  const token = rawToken.replace(/u:/g, 'ü').replace(/U:/g, 'Ü')
  const m = token.match(/^([A-Za-züÜ]+)([1-5])$/)
  if (!m) return token

  const [, base, toneStr] = m
  const tone = Number(toneStr)
  if (tone === 5) return base
  const toneIdx = tone - 1

  const lower = base.toLowerCase()
  let targetIdx = -1

  if (lower.includes('a')) {
    targetIdx = lower.indexOf('a')
  } else if (lower.includes('e')) {
    targetIdx = lower.indexOf('e')
  } else if (lower.includes('ou')) {
    targetIdx = lower.indexOf('o')
  } else {
    for (let i = lower.length - 1; i >= 0; i--) {
      if ('iouü'.includes(lower[i])) {
        targetIdx = i
        break
      }
    }
  }

  if (targetIdx === -1) return base
  const ch = base[targetIdx]
  const marked = TONE_MAP[ch]?.[toneIdx]
  if (!marked) return base
  return base.slice(0, targetIdx) + marked + base.slice(targetIdx + 1)
}

function convertNumberedPinyin(rawPy) {
  return rawPy
    .trim()
    .split(/\s+/)
    .map(markSyllable)
    .join(' ')
    .replace(/\s+r(?=\s|$)/g, 'r')
}

function formatGloss(rawGloss) {
  // 1. Replace `Traditional|Simplified[pin1 yin1]` -> `Simplified (pīn yīn)`
  let out = rawGloss.replace(
    /([\u3400-\u9FFF\uF900-\uFAFF]+)\|([\u3400-\u9FFF\uF900-\uFAFF]+)\[([^\]]+)\]/g,
    (_m, _trad, simp, py) => `${simp} (${convertNumberedPinyin(py)})`,
  )
  // 2. Replace `Hanzi[pin1 yin1]` -> `Hanzi (pīn yīn)`
  out = out.replace(
    /([\u3400-\u9FFF\uF900-\uFAFF]+)\[([^\]]+)\]/g,
    (_m, chars, py) => `${chars} (${convertNumberedPinyin(py)})`,
  )
  // 3. Replace remaining `Traditional|Simplified` without bracket -> `Simplified`
  out = out.replace(
    /([\u3400-\u9FFF\uF900-\uFAFF]+)\|([\u3400-\u9FFF\uF900-\uFAFF]+)/g,
    (_m, _trad, simp) => simp,
  )
  // 4. Replace standalone `[pin1 yin1]` (e.g. `Taiwan pr. [da3]`) -> `[dǎ]`
  out = out.replace(/\[([A-Za-z0-9:\s]+)\]/g, (_m, py) => `[${convertNumberedPinyin(py)}]`)
  // 5. Space after `CL:` prefix for clean readability
  out = out.replace(/^CL:(?=\S)/, 'CL: ')
  return out.replace(/\s+/g, ' ').trim()
}

const POINTER_RE =
  /^(?:(?:old|archaic|ancient|unofficial|erhua|Japanese|Korean|Taiwan|Cantonese|dialect|literary)\s+)*variant of\b/i
const SEE_ONLY_RE = /^(?:see|same as|abbr\. for|short for|used in)\b/i

function isPointerOnlyEntry(defs) {
  return defs.length > 0 && defs.every((d) => POINTER_RE.test(d))
}

function isProperNounPinyin(rawPy) {
  const first = rawPy.trim()[0]
  return Boolean(first && first >= 'A' && first <= 'Z')
}

function isSurnameOnly(defs) {
  return defs.length > 0 && defs.every((d) => /^surname\b/i.test(d))
}

const hanzi = JSON.parse(fs.readFileSync(path.join(dataDir, 'hanzi.json'), 'utf8'))
const vocab = JSON.parse(fs.readFileSync(path.join(dataDir, 'vocab.json'), 'utf8'))

const rawCedict = zlib.gunzipSync(fs.readFileSync(cedictGzPath)).toString('utf8')
const cedictBySimp = new Map()
const lineRe = /^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.+)\/\s*$/

for (const line of rawCedict.split(/\r?\n/)) {
  if (!line || line.startsWith('#')) continue
  const m = line.match(lineRe)
  if (!m) continue
  const [, trad, simp, rawPy, defsRaw] = m
  const rawDefs = defsRaw
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
  if (rawDefs.length === 0) continue
  if (!cedictBySimp.has(simp)) cedictBySimp.set(simp, [])
  cedictBySimp.get(simp).push({ trad, rawPy, rawDefs })
}

// Build expected pinyin order per term so primary curriculum readings appear first
const expectedPyOrder = new Map()
const registerPyOrder = (term, pyList) => {
  if (!expectedPyOrder.has(term)) expectedPyOrder.set(term, [])
  const arr = expectedPyOrder.get(term)
  for (const py of pyList ?? []) {
    const norm = py.replace(/\s+/g, '').toLowerCase()
    if (norm && !arr.includes(norm)) arr.push(norm)
  }
}

for (const v of vocab) registerPyOrder(v.term, v.pinyin)
for (const h of hanzi) registerPyOrder(h.hanzi, h.pinyin)

function buildEntriesForTerm(term, rawList) {
  const nonPointers = rawList.filter((e) => !isPointerOnlyEntry(e.rawDefs))
  const candidates = nonPointers.length > 0 ? nonPointers : rawList

  const pyOrder = expectedPyOrder.get(term) ?? []

  const mapped = candidates.map((e) => {
    const markedPy = convertNumberedPinyin(e.rawPy)
    const formattedDefs = e.rawDefs.map(formatGloss)
    const normPy = markedPy.replace(/\s+/g, '').toLowerCase()
    const pyRank = pyOrder.indexOf(normPy)
    const isProper = isProperNounPinyin(e.rawPy) || isSurnameOnly(e.rawDefs)
    const isSeeOnly = e.rawDefs.every((d) => SEE_ONLY_RE.test(d))
    return {
      p: markedPy,
      ...(e.trad !== term ? { t: e.trad } : {}),
      d: formattedDefs,
      _isProper: isProper ? 1 : 0,
      _isSeeOnly: isSeeOnly ? 1 : 0,
      _pyRank: pyRank === -1 ? 999 : pyRank,
    }
  })

  mapped.sort((a, b) => {
    if (a._isProper !== b._isProper) return a._isProper - b._isProper
    if (a._isSeeOnly !== b._isSeeOnly) return a._isSeeOnly - b._isSeeOnly
    if (a._pyRank !== b._pyRank) return a._pyRank - b._pyRank
    return b.d.length - a.d.length
  })

  // Deduplicate identical (p, d) for surnames, and identical (p, t, d) otherwise
  const seen = new Set()
  const out = []
  for (const item of mapped) {
    const isSur = item.d.length === 1 && /^surname\b/i.test(item.d[0])
    const key = isSur ? `sur|${item.p}|${item.d[0]}` : `${item.p}|${item.t ?? ''}|${item.d.join('|')}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({
      p: item.p,
      ...(item.t && !isSur ? { t: item.t } : {}),
      d: item.d,
    })
  }
  return out
}

const dict = {}
const allTerms = new Set([...hanzi.map((h) => h.hanzi), ...vocab.map((v) => v.term)])

// Build fallback lookup map from vocab variants / erhua base
const variantFallbacks = new Map()
for (const v of vocab) {
  const fallbacks = []
  if (Array.isArray(v.variants)) fallbacks.push(...v.variants)
  if (v.term.endsWith('儿') && v.term.length > 1) fallbacks.push(v.term.slice(0, -1))
  if (fallbacks.length > 0) variantFallbacks.set(v.term, fallbacks)
}

let exactCount = 0
let fallbackCount = 0
let missingCount = 0

for (const term of allTerms) {
  const exact = cedictBySimp.get(term)
  if (exact) {
    dict[term] = buildEntriesForTerm(term, exact)
    exactCount++
    continue
  }
  const fbs = variantFallbacks.get(term) ?? []
  let matched = false
  for (const fb of fbs) {
    const fbEntries = cedictBySimp.get(fb)
    if (fbEntries) {
      dict[term] = buildEntriesForTerm(fb, fbEntries)
      fallbackCount++
      matched = true
      break
    }
  }
  if (!matched) missingCount++
}

const serialized = JSON.stringify(dict)
fs.writeFileSync(path.join(dataDir, 'dictionary.json'), serialized, 'utf8')
fs.writeFileSync(path.join(appPublicDataDir, 'dictionary.json'), serialized, 'utf8')

const rawMB = (Buffer.byteLength(serialized) / 1_000_000).toFixed(2)
const gzMB = (zlib.gzipSync(serialized).length / 1_000_000).toFixed(2)
console.log(
  `dictionary.json: ${Object.keys(dict).length} terms (exact=${exactCount}, fallback=${fallbackCount}, missing=${missingCount}) | raw=${rawMB} MB | gzip=${gzMB} MB`,
)

for (const sample of ['了', '干', '门口', '比如', '地方', '打', '有劲儿']) {
  console.log(`\n=== ${sample} ===`)
  console.log(JSON.stringify(dict[sample], null, 2))
}

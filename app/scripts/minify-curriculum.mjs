/**
 * Generates slim, minified `public/data/hanzi.json` and `public/data/vocab.json`
 * from the master dataset in `../data/` without modifying the master files.
 * Strips whitespace and unused fields to cut parse & download time dramatically.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.resolve(__dirname, '..')
const masterDataDir = path.resolve(appDir, '..', 'data')
const publicDataDir = path.resolve(appDir, 'public', 'data')

function formatMB(bytes) {
  return `${(bytes / 1_000_000).toFixed(2)} MB`
}

const masterHanzi = JSON.parse(fs.readFileSync(path.join(masterDataDir, 'hanzi.json'), 'utf8'))
const slimHanzi = masterHanzi.map((h) => ({
  id: h.id,
  hanzi: h.hanzi,
  traditional: h.traditional,
  hskLevel: h.hskLevel,
  hskLevelNum: h.hskLevelNum,
  pinyin: h.pinyin,
  pinyinNumbered: h.pinyinNumbered,
  meaning: h.meaning,
  meanings: h.meanings,
  explanation: h.explanation ?? null,
  pronunciations: (h.pronunciations ?? []).map((pr) => ({
    pinyin: pr.pinyin,
    numbered: pr.numbered,
    definitions: pr.definitions,
  })),
  decomposition: {
    components: (h.decomposition?.components ?? []).map((c) => ({
      symbol: c.symbol,
      meaning: c.meaning,
      pinyin: c.pinyin,
      role: c.role,
    })),
  },
  etymology:
    h.etymology && (h.etymology.hint || h.etymology.phonetic)
      ? {
          ...(h.etymology.phonetic ? { phonetic: h.etymology.phonetic } : {}),
          ...(h.etymology.hint ? { hint: h.etymology.hint } : {}),
        }
      : null,
  similar: (h.similar ?? []).map((s) => ({
    hanzi: s.hanzi,
    pinyin: s.pinyin,
    meaning: s.meaning,
    differentiator: s.differentiator,
  })),
  exampleVocab: (h.exampleVocab ?? []).map((ev) => ({
    id: ev.id,
    term: ev.term,
    pinyin: ev.pinyin,
    meaning: ev.meaning,
  })),
}))

const masterVocab = JSON.parse(fs.readFileSync(path.join(masterDataDir, 'vocab.json'), 'utf8'))
const slimVocab = masterVocab.map((v) => ({
  id: v.id,
  term: v.term,
  traditional: v.traditional,
  ...(v.traditionalVariants && v.traditionalVariants.length > 1
    ? { traditionalVariants: v.traditionalVariants }
    : {}),
  ...(v.mergedIds && v.mergedIds.length > 0 ? { mergedIds: v.mergedIds } : {}),
  ...(v.display ? { display: v.display } : {}),
  ...(v.variants && v.variants.length > 0 ? { variants: v.variants } : {}),
  hskLevel: v.hskLevel,
  hskLevelNum: v.hskLevelNum,
  pos: v.pos ?? [],
  pinyin: v.pinyin,
  pinyinNumbered: v.pinyinNumbered,
  definitions: v.definitions,
  ...(v.senses && v.senses.length > 1 ? { senses: v.senses } : {}),
  explanation: v.explanation ?? null,
  classifiers: v.classifiers ?? [],
  hanzi: v.hanzi ?? [],
  examples: (v.examples ?? [])
    .slice(0, v.senses && v.senses.length > 1 ? Math.min(4, Math.max(3, v.senses.length)) : 3)
    .map((ex) => ({
      zh: ex.zh,
      pinyin: ex.pinyin,
      en: ex.en,
    })),
}))

const hanziOut = JSON.stringify(slimHanzi)
const vocabOut = JSON.stringify(slimVocab)

fs.writeFileSync(path.join(publicDataDir, 'hanzi.json'), hanziOut, 'utf8')
fs.writeFileSync(path.join(publicDataDir, 'vocab.json'), vocabOut, 'utf8')

const hanziGz = zlib.gzipSync(hanziOut).length
const vocabGz = zlib.gzipSync(vocabOut).length

console.log(
  `hanzi.json: ${slimHanzi.length} entries | raw=${formatMB(Buffer.byteLength(hanziOut))} | gzip=${formatMB(hanziGz)}`,
)
console.log(
  `vocab.json: ${slimVocab.length} entries | raw=${formatMB(Buffer.byteLength(vocabOut))} | gzip=${formatMB(vocabGz)}`,
)
console.log(
  `Total: raw=${formatMB(Buffer.byteLength(hanziOut) + Buffer.byteLength(vocabOut))} | gzip=${formatMB(hanziGz + vocabGz)}`,
)

import { isValidPinyinSyllable, parsePinyinAll } from './pinyin'
import type { GradeResult, StudyItem, StudyNoteRecord } from './types'
import { parseUserDefinitions } from './userDefinitions'

function normalizeEnglish(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "'")
    .replace(/[-_/]/g, ' ')
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripLeadingArticlesAndTo(s: string): string {
  return s.replace(/^(to|a|an|the|be)\s+/i, '').trim()
}

function editDistance(a: string, b: string): number {
  const m = a.length
  const n = b.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))
  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + cost)
      }
    }
  }
  return dp[m][n]
}

function maxAllowedTypos(len: number): number {
  if (len <= 3) return 0
  if (len <= 6) return 1
  return 2
}

export function getAcceptedMeanings(item: StudyItem, note?: StudyNoteRecord): string[] {
  const rawDefs: string[] = []

  if (item.kind === 'hanzi') {
    if (item.data.meanings?.length) rawDefs.push(...item.data.meanings)
    if (item.data.meaning) rawDefs.push(item.data.meaning)
    for (const pr of item.data.pronunciations) {
      rawDefs.push(...pr.definitions)
    }
  } else {
    rawDefs.push(...item.data.definitions)
    if (item.data.senses) {
      for (const sense of item.data.senses) {
        rawDefs.push(...sense.definitions)
      }
    }
  }

  const customDefs = parseUserDefinitions(note?.customSynonyms)
  if (customDefs.length > 0) {
    rawDefs.push(...customDefs)
  }

  const candidates = new Set<string>()

  const addPhrase = (phrase: string) => {
    const cleaned = normalizeEnglish(phrase)
    if (!cleaned || cleaned.length < 1) return
    candidates.add(cleaned)
    const stripped = stripLeadingArticlesAndTo(cleaned)
    if (stripped && stripped.length >= 2) candidates.add(stripped)
    const noPlaceholders = stripped
      .replace(/\b(sth|sb|etc)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (noPlaceholders && noPlaceholders.length >= 2) candidates.add(noPlaceholders)
  }

  for (const def of rawDefs) {
    const withoutParens = def.replace(/\([^)]*\)/g, ' ')
    for (const version of [def, withoutParens]) {
      for (const seg of version.split(/[;,/]/)) {
        addPhrase(seg)
        const clMatch = seg.match(/(?:classifier|measure word|counter)\s+for\s+(.+)/i)
        if (clMatch) {
          const scope = clMatch[1].trim()
          addPhrase(scope)
          addPhrase(`counter for ${scope}`)
          addPhrase(`measure word for ${scope}`)
          addPhrase(`classifier for ${scope}`)
          addPhrase(`${scope} counter`)
          addPhrase('measure word')
          addPhrase('counter')
          addPhrase('classifier')
        }
      }
    }
  }

  return Array.from(candidates)
}

const INTERJECTION_SYLLABLES = new Set(['m', 'n', 'ng', 'hm', 'hng'])
const BARE_VOWEL_SYLLABLES = new Set(['a', 'e', 'o'])

// Syllables whose spelling is distinctively Mandarin and safe for general Pinyin detection
const MANDARIN_SIGNATURE_SYLLABLES = new Set([
  'zha', 'zhe', 'zhi', 'zhai', 'zhei', 'zhao', 'zhou', 'zhan', 'zhen', 'zhang', 'zheng', 'zhong',
  'zhu', 'zhua', 'zhuo', 'zhuai', 'zhui', 'zhuan', 'zhun', 'zhuang',
  'qi', 'qia', 'qie', 'qiao', 'qiu', 'qian', 'qin', 'qiang', 'qing', 'qiong', 'quan', 'qun',
  'xia', 'xiao', 'xiu', 'xian', 'xin', 'xiang', 'xiong', 'xu', 'xue', 'xuan', 'xun',
  'jia', 'jie', 'jiao', 'jiu', 'jian', 'jiang', 'jing', 'jiong', 'jue', 'juan', 'jun',
  'zai', 'zei', 'zao', 'zou', 'zang', 'zeng', 'zong', 'zuo', 'zui', 'zuan', 'zun',
  'cai', 'cao', 'cou', 'cang', 'ceng', 'cong', 'cuo', 'cui', 'cuan', 'cun',
  'shai', 'shei', 'shao', 'shou', 'shen', 'shang', 'sheng', 'shua', 'shuo', 'shuai', 'shui', 'shuan', 'shuang',
  'chao', 'chou', 'cheng', 'chong', 'chua', 'chuo', 'chuai', 'chui', 'chuan', 'chun', 'chuang',
  'guo', 'guai', 'guang', 'guan', 'kuo', 'kuai', 'kui', 'kuan', 'kuang', 'huo', 'huai', 'hui', 'huan', 'huang',
  'duo', 'dui', 'duan', 'tuo', 'tui', 'tuan', 'nuo', 'nuan', 'luo', 'luan', 'ruo', 'rui', 'ruan', 'suo', 'suan',
  'biao', 'piao', 'miao', 'diao', 'tiao', 'niao', 'liao', 'niang', 'liang', 'diu', 'niu', 'liu',
  'beng', 'peng', 'meng', 'feng', 'deng', 'teng', 'neng', 'leng', 'geng', 'keng', 'heng', 'reng', 'weng',
  'pei', 'fei', 'dei', 'nei', 'lei', 'gei', 'kei', 'hei', 'wei',
  'bao', 'pao', 'mao', 'dao', 'nao', 'lao', 'gao', 'kao', 'hao', 'rao', 'sao', 'yao',
  'pou', 'fou', 'tou', 'nou', 'gou', 'kou',
  'bai', 'pai', 'dai', 'tai', 'nai', 'lai', 'gai', 'kai', 'hai', 'sai', 'wai',
  'bian', 'pian', 'mian', 'tian', 'nian', 'lian',
  'nü', 'nüe', 'lü', 'lüe',
])

// Standalone English words that happen to also be valid single Pinyin syllables
const ENGLISH_WORD_SYLLABLES = new Set([
  'a', 'an', 'e', 'o', 'r', 'm', 'n',
  'ai', 'ba', 'ban', 'bang', 'ben', 'bi', 'bin', 'bo', 'bun', 'can', 'chai', 'chan', 'chi',
  'dan', 'den', 'die', 'din', 'ding', 'dong', 'du', 'er', 'fa', 'fan', 'fang', 'fen', 'gang',
  'gen', 'gong', 'gun', 'ha', 'han', 'hang', 'he', 'hen', 'hm', 'hong', 'hun', 'ken', 'kong',
  'la', 'le', 'lie', 'ling', 'lo', 'long', 'ma', 'man', 'me', 'men', 'mi', 'min', 'mo', 'mu',
  'na', 'nan', 'nu', 'pa', 'pan', 'pang', 'pen', 'pi', 'pie', 'pin', 'ping', 'po', 'qi',
  'ran', 'rang', 're', 'run', 'san', 'sang', 'she', 'shun', 'si', 'song', 'sun', 'ta', 'tan',
  'tang', 'tao', 'te', 'ten', 'ti', 'tie', 'ting', 'tong', 'tun', 'wan', 'wen', 'xi', 'ya',
  'ye', 'yin', 'yo', 'you', 'zen',
])

// Common English words & loanwords that parse cleanly as Pinyin syllables
const ENGLISH_PINYIN_COLLISIONS = new Set([
  'beijing', 'shanghai', 'taiwan', 'taiwanese', 'hongkong', 'guangzhou', 'shenzhen', 'nanjing',
  'chongqing', 'sichuan', 'tianjin', 'guilin', 'chengdu', 'wuhan', 'hangzhou', 'suzhou',
  'qingdao', 'dalian', 'macau', 'macao', 'pinyin', 'kungfu', 'fengshui', 'taichi', 'mahjong',
  'tofu', 'wonton', 'dimsum', 'baozi', 'jiaozi', 'mantou', 'renminbi', 'yuan', 'taoism',
  'daoism', 'hanzi', 'mandarin', 'congee', 'chacha', 'dingdong', 'pingpong', 'kowtow',
  'typhoon', 'sampan', 'bonsai', 'haiku', 'sensei', 'geisha', 'shogun', 'daimyo', 'katana',
  'wasabi', 'sake', 'sushi', 'sumo', 'manga', 'anime', 'bento', 'miso', 'udon', 'soba',
  'ramen', 'teriyaki', 'tempura', 'kawaii', 'senpai', 'otaku',
  'cuisine', 'cunning', 'leisure', 'reliance', 'sailing', 'sailor', 'sailed', 'sails',
  'tailor', 'tailors', 'waiter', 'waiters', 'waiting', 'waited', 'waits',
  'four', 'pour', 'tour', 'detour', 'hair', 'heir', 'lair', 'pair', 'midair', 'repair',
  'delve', 'shelve', 'silver', 'salvage',
  'house', 'mouse', 'louse', 'douse', 'rouse', 'souse', 'arouse', 'spouse', 'grouse', 'blouse',
  'guide', 'suite', 'quite', 'beige', 'liege', 'naive', 'maize', 'baize', 'waive', 'raise',
  'shame', 'shade', 'share', 'shake', 'shale', 'shine', 'shire', 'chime', 'chine', 'chase',
  'change', 'range', 'mange', 'binge', 'lunge', 'rouge', 'lounge', 'gauge', 'luge', 'deluge',
  'refuge', 'woman', 'women', 'human', 'shaman', 'siren', 'karen', 'taken', 'woken', 'shaken',
  'awaken', 'liken', 'linen', 'lumen', 'semen', 'omen', 'amen', 'yemen', 'laden', 'maiden',
  'biden', 'median', 'canadian', 'meridian', 'banana', 'china', 'panda', 'canada', 'cinema',
  'arena', 'data', 'meta', 'mega', 'yoga', 'gala', 'lama', 'mama', 'papa', 'nana', 'dada',
  'baba', 'lala', 'piano', 'patio', 'polo', 'memo', 'demo', 'limo', 'mini', 'midi', 'chili',
  'deli', 'yeti', 'guru', 'tutu', 'zulu', 'pupa', 'tuba', 'cuba', 'puma', 'tuna', 'luna',
  'hula', 'panama', 'miami', 'abuse', 'amuse', 'ruse', 'fuse', 'muse', 'genie', 'foodie',
  'cutie', 'julie', 'katie', 'sadie', 'curie', 'marie', 'aloe', 'open', 'time', 'name',
  'same', 'game', 'came', 'tame', 'lame', 'dame', 'make', 'take', 'cake', 'lake', 'bake',
  'fake', 'wake', 'face', 'pace', 'lace', 'base', 'case', 'date', 'gate', 'hate', 'late',
  'mate', 'fate', 'side', 'ride', 'tide', 'like', 'bike', 'mike', 'pike', 'here', 'mere',
  'more', 'bore', 'fore', 'lore', 'pore', 'wore', 'sure', 'pure', 'cure', 'lure', 'cute',
  'mute', 'lute', 'rude', 'dude', 'nude', 'rule', 'mule', 'sale', 'tale', 'pale', 'gale',
  'bale', 'kale', 'page', 'cage', 'sage', 'wage', 'huge', 'nice', 'rice', 'mice', 'dice',
  'lice', 'dance', 'chance', 'lance', 'fence', 'hence', 'pence', 'mince', 'male', 'balance',
  'enhance', 'nuance', 'seance', 'palace', 'menace', 'police', 'malice', 'chalice', 'damage',
  'manage', 'bandage', 'lineage', 'teenage', 'adage', 'fuselage', 'tutelage', 'mucilage',
  'taxi', 'maxi', 'pixie', 'dixie', 'boxing', 'mixing', 'waxing', 'taxing', 'faxing', 'axing',
  'pique', 'antique', 'adequate', 'auntie', 'beanie', 'zombie', 'cookie', 'movie', 'hoodie',
  'selfie', 'newbie', 'freebie',
])

function cleanStrictPinyinBases(raw: string, allowTrailingErhua = false): string[] | null {
  const parses = parsePinyinAll(raw)
  for (const p of parses) {
    let valid = true
    for (let i = 0; i < p.length; i++) {
      const b = p[i].base
      if (INTERJECTION_SYLLABLES.has(b)) {
        valid = false
        break
      }
      if (b === 'r' && (!allowTrailingErhua || i !== p.length - 1 || p.length < 2)) {
        valid = false
        break
      }
      if (i > 0 && BARE_VOWEL_SYLLABLES.has(b) && BARE_VOWEL_SYLLABLES.has(p[i - 1].base)) {
        valid = false
        break
      }
    }
    if (valid) return p.map((s) => s.base)
  }
  return null
}

/**
 * Detect explicit Pinyin markers (tone diacritics, tone numbers attached to valid Pinyin
 * syllables even without spaces like "peng2you" / "men2kou", ü / u:, or lv/nv syllables).
 * Safe for both live input hints and submit-time shake checks.
 */
export function hasExplicitPinyinMarker(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return false

  // Tone marks or explicit ü / u:
  if (/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüÜ]|u:/i.test(trimmed)) return true

  // Tone number attached to a valid Pinyin syllable (including unspaced "peng2you", "men2kou3", "lv4", "dian3r")
  const numberedRe = /([a-zA-ZüÜ]+)([1-5])(?![0-9])/g
  let m: RegExpExecArray | null
  while ((m = numberedRe.exec(trimmed)) !== null) {
    const low = m[1].toLowerCase().replace(/([nl])v/g, '$1ü')
    if (low.length >= 2) {
      if (isValidPinyinSyllable(low)) return true
      if (low.endsWith('r') && low.length > 2 && isValidPinyinSyllable(low.slice(0, -1))) {
        return true
      }
      if (cleanStrictPinyinBases(low, true)) return true
    } else if (/^[aeo]$/.test(low) && /^[aeo][1-5]$/i.test(trimmed)) {
      return true
    }
  }

  // Word-initial lv/nv shorthand for lü/nü (avoids mid-word English like "delve"/"silver")
  if (/(?:^|[\s'’])[nl]v(?:e|[\s'’]|$)/i.test(trimmed)) return true
  if (/(?:^|[\s'’])[nl]v/i.test(trimmed) && cleanStrictPinyinBases(trimmed, true)) return true

  return false
}

function getItemExpectedBareReadings(item: StudyItem): string[][] {
  const numberedList = new Set<string>(item.data.pinyinNumbered)
  if (item.kind === 'hanzi') {
    for (const pr of item.data.pronunciations) {
      if (pr.numbered) numberedList.add(pr.numbered)
    }
  }

  const out: string[][] = []
  for (const py of numberedList) {
    const parses = parsePinyinAll(py)
    if (parses.length > 0) {
      out.push(parses[0].map((s) => s.base))
    }
  }
  return out
}

function matchesItemPinyinExact(raw: string, item: StudyItem): boolean {
  const userParses = parsePinyinAll(raw)
  if (userParses.length === 0) return false
  const expectedReadings = getItemExpectedBareReadings(item)

  for (const up of userParses) {
    const userBare = up.map((s) => s.base).join('')
    for (const exp of expectedReadings) {
      const expBare = exp.join('')
      if (userBare === expBare && expBare.length >= 1) {
        return true
      }
    }
  }
  return false
}

function looksLikeGeneralOrNearPinyin(raw: string, item: StudyItem): boolean {
  const low = raw.trim().toLowerCase()
  if (!low || !/^[a-zü\s'’-]+$/.test(low)) return false
  // Do not let bare `v` inside English words (like "delve"/"silver") trigger untoned Pinyin
  if (low.includes('v')) return false

  const compact = low.replace(/[\s'’-]+/g, '')
  if (ENGLISH_PINYIN_COLLISIONS.has(compact)) return false

  // 1. Near-match to THIS item's multi-syllable reading (e.g. "menko" / "bi lu" / "peng yo")
  const expectedReadings = getItemExpectedBareReadings(item)
  const userBases = cleanStrictPinyinBases(low, true)
  if (userBases) {
    const userBare = userBases.join('')
    for (const exp of expectedReadings) {
      const expBare = exp.join('')
      if (expBare.length >= 5 && editDistance(userBare, expBare) <= 1) {
        return true
      }
      if (
        exp.length >= 2 &&
        userBases.length === exp.length &&
        userBases.some((s, idx) => s === exp[idx]) &&
        editDistance(userBare, expBare) <= 2
      ) {
        return true
      }
    }
  } else {
    // Even if user made a 1-char non-Pinyin typo on a long multi-syllable reading (e.g. "menko" for "menkou", "zhido" for "zhidao")
    for (const exp of expectedReadings) {
      const expBare = exp.join('')
      if (exp.length >= 2 && expBare.length >= 5 && editDistance(compact, expBare) <= 1) {
        return true
      }
    }
  }

  // 2. Spaced multi-syllable Mandarin Pinyin (even if it's the wrong reading for this card, e.g. "ni hao", "peng you", "bi ru")
  const tokens = low.split(/[\s'’-]+/).filter(Boolean)
  if (tokens.length >= 2 && tokens.length <= 6) {
    const allSingleSyl = tokens.every((t) => {
      const parsed = cleanStrictPinyinBases(t, false)
      return parsed !== null && parsed.length === 1
    })
    if (allSingleSyl) {
      const hasSignature = tokens.some((t) => MANDARIN_SIGNATURE_SYLLABLES.has(t))
      const nonEnglishCount = tokens.filter((t) => !ENGLISH_WORD_SYLLABLES.has(t)).length
      if (hasSignature || nonEnglishCount >= 2) {
        return true
      }
      if (
        tokens.length === 2 &&
        nonEnglishCount === 1 &&
        !tokens.some((t) =>
          ['a', 'an', 'he', 'she', 'me', 'you', 'can', 'man', 'men', 'run', 'sun', 'gun', 'pen', 'ten', 'hen', 'die', 'lie', 'pie', 'tie', 'long', 'song', 'hang', 'bang', 'gang', 'fang', 'rang', 'sang', 'bin', 'pin', 'pan', 'tan', 'ban', 'fan', 'ran'].includes(t),
        )
      ) {
        return true
      }
    }
  }

  // 3. Unspaced single-token unmistakably Mandarin Pinyin (e.g. "zhongguo", "xihuan", "zhidao", "juede", "shuo")
  if (tokens.length === 1 && !ENGLISH_WORD_SYLLABLES.has(tokens[0])) {
    const strictBases = cleanStrictPinyinBases(tokens[0], false)
    if (strictBases && strictBases.some((s) => MANDARIN_SIGNATURE_SYLLABLES.has(s))) {
      return true
    }
  }

  return false
}

const PINYIN_IN_MEANING_MSG = 'Looks like Pinyin — enter the English meaning and try again.'

export function gradeMeaning(
  userInput: string,
  item: StudyItem,
  note?: StudyNoteRecord,
): GradeResult {
  const raw = userInput.trim()
  if (!raw) {
    return { status: 'shake', message: 'Type an English meaning.' }
  }

  const accepted = getAcceptedMeanings(item, note)
  const normUser = normalizeEnglish(raw)
  const strippedUser = stripLeadingArticlesAndTo(normUser)

  // 1. Exact English meaning match first
  for (const cand of accepted) {
    if (normUser === cand || (strippedUser && strippedUser === cand)) {
      return { status: 'correct' }
    }
  }

  // 2. Explicit Pinyin markers (tone marks, numbered syllables like peng2you/men2kou, ü/lv/nv)
  if (hasExplicitPinyinMarker(raw)) {
    return { status: 'shake', message: PINYIN_IN_MEANING_MSG }
  }

  // 3. Exact bare match to this item's own Pinyin reading (e.g. "menkou", "ren", "hao")
  if (matchesItemPinyinExact(raw, item)) {
    return { status: 'shake', message: PINYIN_IN_MEANING_MSG }
  }

  // 4. Typo forgiveness on accepted English meanings (before broader Pinyin heuristics)
  let bestDist = Infinity
  let bestMatch = ''
  for (const cand of accepted) {
    if (cand.length < 3) continue
    const allowed = maxAllowedTypos(cand.length)
    if (allowed === 0) continue

    for (const u of [normUser, strippedUser]) {
      if (!u || Math.abs(u.length - cand.length) > allowed) continue
      const d = editDistance(u, cand)
      if (d <= allowed && d < bestDist) {
        bestDist = d
        bestMatch = cand
      }
    }
  }

  if (bestDist < Infinity) {
    return {
      status: 'correct',
      note: `Close enough — matched "${bestMatch}".`,
    }
  }

  // 5. Near-match to this item's Pinyin OR unmistakably Mandarin untoned Pinyin
  if (looksLikeGeneralOrNearPinyin(raw, item)) {
    return { status: 'shake', message: PINYIN_IN_MEANING_MSG }
  }

  let primary: string
  if (item.kind === 'hanzi') {
    primary = item.data.meaning
  } else if (item.data.senses && item.data.senses.length > 1) {
    const perSenseLimit = item.data.senses.length >= 3 ? 1 : 2
    primary = item.data.senses
      .map((s) => s.definitions.slice(0, perSenseLimit).join('; '))
      .filter(Boolean)
      .join(' / ')
  } else {
    primary = item.data.definitions.slice(0, 3).join('; ')
  }
  const customDefs = parseUserDefinitions(note?.customSynonyms)
  const expectedSummary =
    customDefs.length > 0 ? `${primary}; ${customDefs.join('; ')}` : primary

  return {
    status: 'incorrect',
    message: `Correct answer: ${expectedSummary}`,
  }
}

"""
Learner-focused definition cleaner and tutor curation layer for HSK 3.0 datasets.

Design principles:
  - `definitions` (vocab) / `meanings` (hanzi): 1-4 concise, natural, easy-to-type
    primary English meanings suitable for spaced-repetition recall.
  - `explanation`: Optional concise tutor note capturing grammar roles, nuance,
    register (formal/colloquial/literary), measure-word scope, or broader/secondary
    uses that cannot be distilled into a few words.
  - Systematically strips CC-CEDICT dictionary noise: internet slang, archaic
    historical/geographical trivia, '(bound form)' prefixes, 'sb'/'sth' shorthand,
    and semicolon-lumped gloss strings.
"""
from __future__ import annotations

import re
from typing import Any

# ---------------------------------------------------------------------------
# Curated tutor-grade vocab definitions & explanations
# Keyed by official HSK 3.0 / H2 ID (L1-0001 .. L7-5636, H2-*)
# Format: id -> (expected_term: str, definitions: list[str], explanation: str | None)
# Note: `expected_term` is strictly asserted against the vocab entry's term at
# build time so an ID typo can NEVER apply one word's definition to another word.
# ---------------------------------------------------------------------------
CURATED_VOCAB_TUTOR: dict[str, tuple[str, list[str], str | None]] = {
    'L1-0210': (
        '了',
        ['completed', 'change of state', 'done'],
        "One of Mandarin's most common particles — impossible to capture in a single English word, so anchor on 'completed / change of state' here and build intuition from sentences and immersion. Placed after a verb to mark completion (我吃了 'I ate'), or at the end of a sentence to signal a new situation (下雨了 'it started raining').",
    ),
    'L1-0067': (
        '的',
        ['of', 'possessive'],
        "Mandarin's all-purpose structural particle — you'll see it in almost every sentence. Links possessors or modifiers to nouns (我的书 'my book', 红色的苹果 'red apple'), forms noun phrases (吃的 'food'), and adds emphasis in 是…的 sentences.",
    ),
    'L1-0066': (
        '地',
        ['-ly', 'adverb marker'],
        "Turns a description into an adverb right before a verb, much like English '-ly' (慢慢地走 'walk slowly'). Compare with 的 (before nouns) and 得 (after verbs).",
    ),
    'L1-0469': (
        '着',
        ['ongoing', '-ing', 'continuous'],
        "Placed right after a verb to show an ongoing state or continuous action (门开着 'the door is open', 笑着说 'say while smiling').",
    ),
    'L2-0210': (
        '过',
        ['experienced', 'ever', 'done before'],
        "Placed after a verb to indicate past life experience (我去过北京 'I have been to Beijing'). Unlike 了, 过 highlights having had the experience at least once.",
    ),
    'L2-0118': (
        '得',
        ['degree marker', 'complement'],
        "Placed after a verb to introduce a complement of degree, manner, or ability (跑得很快 'run very fast', 看得懂 'able to understand'). Compare with 的 and 地.",
    ),
    'L1-0227': (
        '吗',
        ['question', 'question particle'],
        "Added to the end of any statement to turn it into a yes-no question (你好吗？'How are you?', 你去吗？'Are you going?').",
    ),
    'L1-0269': (
        '呢',
        ['how about', 'and you', 'question particle'],
        "Sentence-final particle with several conversational uses you'll pick up quickly in immersion: bouncing a question back (你呢？'and you?'), asking where something is (我的书呢？), or softening a statement about an ongoing action.",
    ),
    'L1-0005': (
        '吧',
        ["let's", 'right', 'suggestion'],
        "Sentence-final particle that softens commands into suggestions (我们走吧 'let's go') or asks for confirmation (你是学生吧？'you're a student, right?').",
    ),
    'L2-0001': (
        '啊',
        ['ah', 'exclamation', 'tone softener'],
        'Versatile sentence-final particle expressing surprise, warmth, or emphasis, or softening a question or statement depending on tone.',
    ),
    'L4-0840': (
        '呀',
        ['ah', 'oh', 'exclamation'],
        'Spoken variant of the sentence-final particle 啊 used after vowels (a, e, i, o, ü) to express surprise, warmth, or soften a sentence.',
    ),
    'L6-0834': (
        '哇',
        ['wow', 'ah', 'exclamation'],
        "Spoken variant of the particle 啊 after u/ao sounds, expressing surprise or softening tone; also an onomatopoeia for 'wow!' or crying.",
    ),
    'L6-0521': (
        '啦',
        ['exclamation', 'change of state'],
        "Casual spoken contraction of 了 + 啊 at the end of a sentence, adding a lively, friendly, or relaxed tone (走啦！'I'm off!').",
    ),
    'L3-0006': (
        '把',
        ['object marker', 'disposal marker', 'to take'],
        "A core Chinese grammar structure rather than a simple word: 把 moves the object before the verb to highlight what happens to it (把书放在桌子上 'put the book on the table'). Best internalized through examples and reading.",
    ),
    'L3-0032': (
        '被',
        ['passive', 'by', 'passive marker'],
        "Marks passive voice, showing the subject is affected by an action (杯子被他打破了 'the cup was broken by him'). Often used for unexpected or unfortunate events.",
    ),
    'L3-0355': (
        '叫',
        ['passive', 'by', 'passive marker'],
        "Colloquial passive marker equivalent to 被, requiring an explicit agent (我的伞叫他拿走了 'my umbrella was taken by him').",
    ),
    'L3-0752': (
        '为',
        ['passive', 'by', 'formal passive'],
        "Formal/written passive marker, frequently paired with 所 (为人所知 'known by people').",
    ),
    'L6-0778': (
        '所',
        ['that which', 'what'],
        "Placed before a verb to turn it into a noun phrase ('what / that which', e.g. 我所知道的 'what I know') or paired with 被/为 in formal passives.",
    ),
    'L7-5340': (
        '之',
        ['of', 'possessive'],
        "Literary/formal equivalent of 的, common in written Chinese, set phrases, and fractions/ratios (三分之一 'one third', 之一 'one of').",
    ),
    'L7-5339': (
        '之',
        ['it', 'him', 'her', 'them'],
        "Classical/formal object pronoun still widely used in idioms and written Chinese (换言之 'in other words', 总之 'in short').",
    ),
    'L3-0318': (
        '极了',
        ['extremely', 'exceedingly'],
        "Placed directly after an adjective or psychological verb to mean 'extremely' (高兴极了 'extremely happy', 冷极了 'freezing cold').",
    ),
    'L4-0242': (
        '分之',
        ['fraction', 'percent', 'out of'],
        "Used to form fractions and percentages: denominator + 分之 + numerator (三分之一 '1/3', 百分之五十 '50%').",
    ),
    'L1-0075': (
        '第',
        ['ordinal prefix', '-st / -nd / -rd / -th'],
        "Placed before numbers to create ordinals (第一 'first', 第二 'second', 第十 'tenth').",
    ),
    'L1-0241': (
        '们',
        ['plural marker', 'plural suffix'],
        'Added to pronouns (我们, 你们, 他们) and nouns for people (朋友们, 老师们) to make them plural. Not used with specific numbers.',
    ),
    'L1-0489': (
        '子',
        ['noun suffix'],
        "Neutral-tone suffix attached to many everyday nouns (桌子 'table', 椅子 'chair', 杯子 'cup', 孩子 'child').",
    ),
    'L2-0257': (
        '家',
        ['specialist suffix', '-ist', '-er'],
        "Suffix for experts, artists, or professionals (科学家 'scientist', 作家 'writer', 画家 'painter').",
    ),
    'L2-0340': (
        '老',
        ['old (prefix)', 'familiar prefix'],
        "Placed before a surname to address an older or familiar acquaintance warmly (老王 'Old Wang'), or before birth-order numbers (老大 'eldest').",
    ),
    'L2-0602': (
        '小',
        ['little (prefix)', 'young (prefix)'],
        "Placed before a surname to address someone younger or of similar age affectionately (小王 'Little Wang').",
    ),
    'L2-0550': (
        '头',
        ['noun suffix'],
        "Neutral-tone suffix used on certain nouns and location words (里头 'inside', 外头 'outside', 木头 'wood', 石头 'stone').",
    ),
    'L3-0103': (
        '初',
        ['early (prefix)', 'first (lunar/school)'],
        "Prefix for the first ten days of a lunar month (初一 '1st day of lunar month') and junior high school grades (初一 '7th grade').",
    ),
    'L3-0301': (
        '化',
        ['-ize', '-ify', '-ization'],
        "Suffix turning nouns or adjectives into verbs/processes meaning 'to become / make into' (现代化 'modernize', 变化 'change').",
    ),
    'L3-0810': (
        '性',
        ['-ness', '-ity', 'nature / property'],
        "Suffix forming abstract nouns for a quality, tendency, or nature (积极性 'enthusiasm', 可能性 'possibility', 重要性 'importance').",
    ),
    'L3-0869': (
        '员',
        ['member', 'staff', '-er (person suffix)'],
        "Suffix denoting a person belonging to a group or profession (服务员 'waiter', 演员 'actor', 运动员 'athlete').",
    ),
    'L3-0885': (
        '者',
        ['person who', '-er', '-ist'],
        "Suffix meaning 'one who does X' (志愿者 'volunteer', 作者 'author', 读者 'reader', 记者 'journalist').",
    ),
    'L5-0559': (
        '品',
        ['product', 'goods', 'item (suffix)'],
        "Suffix denoting a category of goods or articles (工艺品 'handicraft', 食品 'food product', 作品 'work of art').",
    ),
    'L6-0453': (
        '界',
        ['circle', 'world', 'community (suffix)'],
        "Suffix denoting a professional field or social sphere (文艺界 'arts circle', 体育界 'sports world', 科学界 'scientific community').",
    ),
    'L6-0536': (
        '力',
        ['power', 'ability', 'force (suffix)'],
        "Suffix indicating capacity or strength (影响力 'influence', 生产力 'productivity', 记忆力 'memory').",
    ),
    'L6-1043': (
        '长',
        ['chief', 'head', 'leader (suffix)'],
        "Suffix denoting the leader or head of an organization (校长 'principal', 部长 'minister', 秘书长 'secretary-general').",
    ),
    'L6-1128': (
        '族',
        ['group', 'tribe', 'class (suffix)'],
        "Suffix for a social demographic or lifestyle group (上班族 'office workers', 月光族 'people living paycheck to paycheck').",
    ),
    'L7-0948': (
        '度',
        ['degree', 'level', 'extent (suffix)'],
        "Suffix indicating a measurable degree or rate (知名度 'fame/recognition', 满意度 'satisfaction level', 透明度 'transparency').",
    ),
    'L7-1095': (
        '非',
        ['non-', 'un-', 'anti-'],
        "Prefix negating a category or quality (非金属 'non-metal', 非正式 'informal', 非法 'illegal').",
    ),
    'L7-1257': (
        '感',
        ['sense of', 'feeling of (suffix)'],
        "Suffix expressing a feeling or sense (责任感 'sense of responsibility', 安全感 'sense of security', 成就感 'sense of achievement').",
    ),
    'L7-2733': (
        '率',
        ['rate', 'ratio', 'percentage (suffix)'],
        "Suffix denoting a statistical rate or ratio (成功率 'success rate', 效率 'efficiency', 失业率 'unemployment rate').",
    ),
    'L7-4858': (
        '业',
        ['industry', 'sector', 'trade (suffix)'],
        "Suffix denoting an economic industry or trade (服务业 'service industry', 制造业 'manufacturing', 旅游业 'tourism').",
    ),
    'L1-0380': (
        '我',
        ['I', 'me', 'my'],
        'First-person singular pronoun.',
    ),
    'L1-0271': (
        '你',
        ['you'],
        "Informal singular 'you' (use polite 您 nín for elders, teachers, or formal situations).",
    ),
    'L1-0274': (
        '您',
        ['you (polite)'],
        "Courteous singular 'you', used with elders, teachers, customers, or strangers.",
    ),
    'L1-0354': (
        '他',
        ['he', 'him'],
        'Third-person singular pronoun; gender-neutral in spoken Mandarin, written 他 for males or mixed/unspecified people.',
    ),
    'L1-0356': (
        '她',
        ['she', 'her'],
        'Third-person feminine singular pronoun (pronounced the same as 他 tā).',
    ),
    'L2-0515': (
        '它',
        ['it'],
        'Third-person singular pronoun for animals, objects, or abstract things.',
    ),
    'L1-0355': (
        '他们',
        ['they', 'them'],
        'Third-person plural pronoun for males or mixed groups.',
    ),
    'L1-0464': (
        '这',
        ['this', 'these'],
        'Demonstrative pronoun/determiner. Often pronounced zhèi colloquially before a measure word.',
    ),
    'L1-0254': (
        '那',
        ['that', 'those'],
        'Demonstrative pronoun/determiner. Often pronounced nèi colloquially before a measure word.',
    ),
    'L2-0387': (
        '那',
        ['then', 'in that case', 'well then'],
        'Conjunction introducing a conclusion or response based on what was just said.',
    ),
    'L1-0250': (
        '哪',
        ['which'],
        "Interrogative determiner ('which one?' 哪个, 'which country?' 哪国). Colloquially often pronounced něi.",
    ),
    'L1-0325': (
        '谁',
        ['who', 'whom'],
        'Interrogative pronoun. Commonly pronounced shéi in speech; formal/dictionary reading is also shuí.',
    ),
    'L1-0328': (
        '什么',
        ['what', 'something', 'anything'],
        "Interrogative pronoun ('what?'), also used indefinitely in negatives or questions (没什么 'it's nothing').",
    ),
    'L1-0095': (
        '多少',
        ['how many', 'how much'],
        'Used to ask about quantities (especially >10), prices, or phone/room numbers.',
    ),
    'L1-0165': (
        '几',
        ['how many', 'a few', 'several'],
        "Asks about small quantities (typically under 10, e.g. 几个人) or means 'several / a few' in statements (几天 'a few days').",
    ),
    'L1-0027': ('别人', ['other people', 'others'], None),
    'L1-0120': (
        '个',
        ['general counter', 'measure word', 'individual'],
        'The default all-purpose measure word for people, everyday objects, and nouns without a specialized counter (一个人, 三个苹果).',
    ),
    'L1-0022': (
        '本',
        ['counter for books', 'notebook', 'volume'],
        'Measure word for bound printed materials like books, magazines, notebooks, and files (一本书, 两本杂志).',
    ),
    'L1-0202': (
        '口',
        ['mouth', 'counter for family members'],
        "Noun meaning 'mouth / opening', and measure word for household members (我家有五口人), bites/sips (一口水), or wells.",
    ),
    'L1-0231': (
        '毛',
        ['jiao', 'ten cents', 'dime'],
        'Colloquial unit of Chinese currency equal to 0.1 yuan (one tenth of a kuai/yuan); formal equivalent is 角.',
    ),
    'L1-0450': (
        '元',
        ['yuan', 'dollar'],
        'Formal unit of Chinese currency (RMB) and general term for dollars (十元; colloquially 块).',
    ),
    'L1-0203': (
        '块',
        ['piece', 'chunk', 'yuan'],
        "Colloquial unit of Chinese currency (十块钱 '10 yuan'), and measure word for pieces, chunks, cakes, watches, or land.",
    ),
    'L1-0109': (
        '分',
        ['minute', 'point', 'cent'],
        'Unit of time (minute), score/grade (point), money (0.01 yuan), or fraction (one tenth).',
    ),
    'L1-0353': (
        '岁',
        ['years old', 'age'],
        "Used directly after a number to state age without needing 个 (我二十岁 'I am 20 years old').",
    ),
    'L1-0053': (
        '次',
        ['time', 'occurrence'],
        "Measure word for repeated actions or events (第一次 'the first time', 去过两次 'been twice').",
    ),
    'L1-0172': (
        '间',
        ['counter for rooms', 'room'],
        "Measure word for rooms and small enclosed spaces (一间教室 'a classroom', 两间卧室 'two bedrooms').",
    ),
    'L1-0426': (
        '页',
        ['page', 'sheet'],
        "Measure word and noun for book/document pages (第一页 'page one').",
    ),
    'L1-0273': (
        '年',
        ['year'],
        "Functions as its own measure word without needing 个 (一年 'one year', 三年 'three years').",
    ),
    'L1-0359': (
        '天',
        ['day', 'sky', 'weather'],
        "Functions as its own measure word for days (三天 'three days'). Also means 'sky / heaven' and 'weather'.",
    ),
    'L1-0017': (
        '杯',
        ['cup', 'glass'],
        "Measure word for drinks in a cup, glass, or mug (一杯茶 'a cup of tea', 两杯水 'two glasses of water').",
    ),
    'L2-0058': (
        '场',
        ['counter for events', 'match', 'show'],
        "Measure word for scheduled events, games, performances, exams, or weather spells (一场电影 'a movie', 一场比赛 'a match', 一场雨 'a rainstorm').",
    ),
    'L2-0112': (
        '道',
        ['counter for dishes', 'counter for questions', 'course'],
        'Versatile measure word for courses of food (一道菜), test questions (一道题), doors/walls, rivers, orders, and rays of light.',
    ),
    'L2-0265': (
        '件',
        ['counter for clothes', 'item', 'piece'],
        'Measure word for upper-body clothing (一件衬衫), matters/events (一件事), and pieces of luggage.',
    ),
    'L2-0358': (
        '辆',
        ['counter for vehicles', 'vehicle counter'],
        'Measure word for wheeled land vehicles such as cars, bicycles, and buses (一辆车).',
    ),
    'L2-0534': (
        '条',
        ['counter for long things', 'strip', 'item'],
        'Measure word for long, narrow, or winding things (rivers, roads, fish, pants, dogs) as well as news items and rules.',
    ),
    'L2-0572': (
        '位',
        ['counter for people', 'seat', 'position'],
        "Polite measure word for people (一位老师 'a teacher', 各位 'everyone'). Also means 'seat / position / digit place'.",
    ),
    'L3-0883': (
        '张',
        ['counter for flat objects', 'sheet'],
        'Measure word for flat surfaces and sheets like paper, tables, beds, tickets, photos, and mouths (一张票, 一张桌子).',
    ),
    'L2-0730': (
        '只',
        ['only', 'just', 'merely'],
        "Adverb placed before verbs (我只会说一点儿中文 'I can only speak a little Chinese'). Compare with 只 zhī (counter for animals).",
    ),
    'L3-0905': (
        '只',
        ['counter for animals', 'one of a pair'],
        'Measure word for many animals and birds (一只猫, 两只鸟), boats, and one item of a pair (一只手, 一只鞋).',
    ),
    'L2-0169': (
        '封',
        ['counter for letters', 'letter counter'],
        'Measure word for sealed items such as letters, emails, and telegrams (一封信, 一封邮件).',
    ),
    'L2-0324': (
        '刻',
        ['quarter hour', '15 minutes'],
        "Used in telling time for 15-minute intervals (三点一刻 '3:15', 差一刻四点 '3:45').",
    ),
    'L2-0356': (
        '两',
        ['tael', '50 grams'],
        'Traditional Chinese weight unit equal to 50 grams (one tenth of a 斤 jīn), commonly used when ordering dumplings or noodles.',
    ),
    'L2-0376': (
        '米',
        ['meter'],
        "Metric unit of length (一米八 '1.8 meters tall'). Compare with HSK 3 米 (noun: rice).",
    ),
    'L2-0589': (
        '下',
        ['time', 'a bit', 'once'],
        "Measure word for brief actions, taps, or blows (看两下 'take a couple glances', 敲三下门 'knock three times').",
    ),
    'L2-0243': (
        '回',
        ['time', 'occurrence', 'chapter'],
        "Measure word for occurrences/times (一回 'once'), matters (一回事 'the same matter'), or chapters in classical novels.",
    ),
    'L2-0407': (
        '排',
        ['row', 'line'],
        "Noun and measure word for neat rows or lines of people, seats, or trees (第一排 'first row').",
    ),
    'L2-0288': (
        '节',
        ['festival', 'holiday', 'section', 'class period'],
        'Noun for holidays (春节) and measure word for class periods (一节课), train cars, or segments.',
    ),
    'L2-0139': (
        '度',
        ['degree', 'extent', 'kilowatt-hour'],
        "Unit for temperature (三十度 '30 degrees'), angles, electricity (kWh), or occasions.",
    ),
    'L3-0007': (
        '把',
        ['counter for handled objects', 'handful'],
        'Measure word for objects gripped by a handle (chairs, umbrellas, knives, keys) or a handful of small items (一把米).',
    ),
    'L3-0902': (
        '支',
        ['counter for pens', 'branch', 'team'],
        "Measure word for stick-like objects (一支笔 'a pen'), songs/melodies, teams, and military troops.",
    ),
    'L3-0691': (
        '所',
        ['counter for buildings', 'place', 'institute'],
        "Measure word for schools, hospitals, and houses (一所大学, 一所医院); also means 'office / institute' (研究所).",
    ),
    'L4-0660': (
        '首',
        ['counter for songs', 'counter for poems'],
        "Measure word specifically for poems and songs (一首歌 'a song', 一首诗 'a poem').",
    ),
    'L4-0556': (
        '批',
        ['batch', 'lot', 'group'],
        'Measure word for batches of goods, shipments, or groups of people arriving together (一批货物).',
    ),
    'L6-0123': (
        '成',
        ['one tenth', '10 percent'],
        "Used for percentages in tenths (八成 '80% / very likely', 三成 '30%').",
    ),
    'L6-0291': (
        '副',
        ['pair', 'set', 'expression'],
        "Measure word for paired items (一副眼镜 'a pair of glasses', 一副手套 'gloves'), sets (一副牌), or facial expressions.",
    ),
    'L6-0479': (
        '局',
        ['game', 'round', 'match'],
        'Measure word for rounds, sets, or games in sports and board games (一局棋, 三局两胜).',
    ),
    'L4-0134': (
        '打',
        ['dozen'],
        "Unit of twelve items (一打鸡蛋 'a dozen eggs'). Pronounced dá (2nd tone), distinct from dǎ ('to hit').",
    ),
    'L7-0748': (
        '担',
        ['carrying-pole load', 'picul'],
        'Measure word for two buckets carried on a shoulder pole (一担水) or a traditional weight of 50 kg.',
    ),
    'L7-5217': (
        '则',
        ['counter for news items', 'item', 'entry'],
        'Formal measure word for short written pieces such as news reports, notices, stories, or rules (一则新闻).',
    ),
    'L1-0034': (
        '不',
        ['no', 'not'],
        'General negation for present/future actions, habitual facts, and adjectives. Note tone sandhi: changes to bú before a 4th-tone syllable (不是 búshì).',
    ),
    'L1-0232': (
        '没',
        ['not', 'have not', "don't have"],
        "Negates past actions (我没去 'I didn't go') and possession with 有 (没有 'don't have'). Cannot negate adjectives or 是.",
    ),
    'L1-0146': (
        '很',
        ['very', 'quite'],
        "Means 'very', and is also routinely placed before predicate adjectives as a neutral linker even without strong emphasis (他很高 'he is tall').",
    ),
    'L1-0358': (
        '太',
        ['too', 'very', 'excessively'],
        "Often used in the pattern 太…了 to mean 'too ...' (太贵了 'too expensive') or positively 'so ...!' (太好了 'awesome!').",
    ),
    'L1-0492': (
        '最',
        ['most', '-est'],
        "Superlative adverb placed before adjectives or mental verbs (最好 'best', 最喜欢 'like the most').",
    ),
    'L1-0425': (
        '也',
        ['also', 'too', 'as well', 'either'],
        "Always placed before the verb/adjective (我也去 'I'm going too'). With negatives, means 'not ... either' (我也不知道). Also means 'even' in 连…也….",
    ),
    'L1-0089': (
        '都',
        ['all', 'both', 'entirely'],
        "Placed before the verb to refer back to a plural subject/topic (我们都是学生). Also used for emphasis meaning 'already' or 'even'.",
    ),
    'L1-0186': (
        '就',
        ['just', 'then', 'right away', 'already'],
        "One of Mandarin's most versatile adverbs: expresses immediacy ('right away'), earliness ('already'), logical consequence ('then'), or 'only / just'. Context determines the exact nuance.",
    ),
    'L2-0046': (
        '才',
        ['only then', 'not until', 'just', 'only'],
        "Often contrasts with 就: emphasizes lateness ('not until'), small quantity ('only'), or a necessary condition ('only then').",
    ),
    'L1-0132': (
        '还',
        ['still', 'yet', 'also', 'in addition'],
        "Broad adverb: continuation ('still'), addition ('also / furthermore'), mild degree ('fairly / passably'), or surprise ('even').",
    ),
    'L1-0453': (
        '再',
        ['again', 'once more', 'then'],
        "Used for future or planned repetition (明天再来 'come again tomorrow') and sequence ('first X, then Y' 先…再…). Compare with 又 (completed repetition).",
    ),
    'L2-0688': (
        '又',
        ['again', 'also', 'both... and...'],
        "Used for repetition that has already happened (他又迟到了 'he was late again') and for pairing qualities (又便宜又好吃 'cheap and delicious'). Compare with 再.",
    ),
    'L1-0472': (
        '正',
        ['just', 'precisely', 'in the middle of'],
        "Marks an action happening right at that moment (正吃饭呢) or exact match ('just right' 正好).",
    ),
    'L1-0473': (
        '正在',
        ['in the middle of', 'currently', '-ing'],
        "Placed before a verb to emphasize an action currently in progress (我正在看书 'I am reading right now').",
    ),
    'L1-0455': (
        '在',
        ['at', 'in', 'to be at', 'currently (-ing)'],
        "Functions as a verb ('to be located at'), a preposition ('at/in' before a verb), and an aspect adverb marking an ongoing action (他在工作).",
    ),
    'L1-0024': (
        '比',
        ['than', 'to compare', 'compared to'],
        "Core comparison preposition: A 比 B + adjective (他比我高 'he is taller than me'). Also a verb meaning 'to compare' and used for sports scores (2比1).",
    ),
    'L1-0054': (
        '从',
        ['from', 'since', 'through'],
        "Indicates starting point in space or time (从北京来 'come from Beijing', 从明天开始 'starting tomorrow').",
    ),
    'L1-0121': (
        '给',
        ['to give', 'for', 'to'],
        "Verb meaning 'to give' (给我一本书) and preposition meaning 'for / to' (我给你打电话 'I'll call you').",
    ),
    'L1-0122': (
        '跟',
        ['with', 'and', 'to follow'],
        "Everyday preposition meaning 'with' (我跟你一起去) or 'and' in speech; as a verb means 'to follow' (跟着我). Also a noun meaning 'heel'.",
    ),
    'L1-0145': (
        '和',
        ['and', 'with'],
        "Connects nouns or pronouns (你和我, 苹果和香蕉); does not normally connect full clauses. Also means 'with' (和他说话).",
    ),
    'L1-0337': (
        '是',
        ['to be', 'yes', 'correct'],
        "Links two nouns (我是学生 'I am a student'). Do not use 是 to link a subject to a plain adjective (say 他很高, not 他是高).",
    ),
    'L1-0441': (
        '有',
        ['to have', 'there is', 'there are'],
        "Expresses both possession (我有书 'I have a book') and existence (桌子上有一本书 'there is a book on the table'). Negated with 没, never 不.",
    ),
    'L1-0440': (
        '用',
        ['to use', 'with', 'using'],
        "Verb ('to use') and instrumental preposition ('using / with', e.g. 用中文说 'say it in Chinese'). Negated as 不用 ('no need to').",
    ),
    'L1-0143': (
        '号',
        ['date', 'day of month', 'number', 'size'],
        "In spoken Mandarin, marks days of the month (五月五号 'May 5th'), numbers (房间号 'room number'), and clothing/shoe sizes (大号 'large').",
    ),
    'L1-0213': (
        '里',
        ['inside', 'in', 'within'],
        "Location noun placed after a place word (房间里 'in the room', 心里 'in one's heart'). Also a traditional unit of distance (0.5 km).",
    ),
    'L1-0077': (
        '电',
        ['electricity', 'electric', 'power'],
        "Core word for electricity and power (停电 'power outage', 充电 'charge battery', 手机没电了 'phone is out of battery').",
    ),
    'L1-0259': (
        '奶',
        ['milk'],
        "Short for milk (牛奶 'cow's milk', 酸奶 'yogurt', 奶茶 'milk tea').",
    ),
    'L1-0015': (
        '包',
        ['bag', 'package', 'bun', 'to wrap'],
        "Noun for bag/backpack/parcel/steamed bun, measure word for packets (一包纸巾), and verb meaning 'to wrap' (包饺子 'make dumplings').",
    ),
    'L1-0416': (
        '行',
        ['okay', 'all right', 'capable', 'to walk'],
        "Very common in speech meaning 'okay / works / fine' (行，没问题!). Also means 'to go / travel / carry out' in compounds (旅行, 行动).",
    ),
    'L1-0051': (
        '穿',
        ['to wear', 'to put on', 'to pass through'],
        "Primary everyday meaning is 'to wear / put on' clothes or shoes (穿衣服, 穿鞋). Also means 'to pierce / pass through' (穿过马路).",
    ),
    'L1-0304': (
        '热',
        ['hot', 'warm', 'enthusiastic'],
        "Primary meaning is 'hot' (天气很热, 热水). As a verb means 'to heat up' (热一下饭).",
    ),
    'L1-0076': (
        '点',
        ["o'clock", 'a little', 'dot', 'to order'],
        "High-frequency word with several everyday uses: telling time (三点 '3 o'clock'), small amounts (一点儿 'a bit'), ordering food (点菜), clicking/tapping, and points/dots.",
    ),
    'L1-0372': (
        '晚',
        ['late', 'evening', 'night'],
        "As an adjective means 'late' (来晚了 'arrived late'); in compounds refers to evening/night (晚上, 晚饭).",
    ),
    'L1-0294': (
        '钱',
        ['money', 'cash'],
        "Everyday word for money (多少钱 'how much money?', 花钱 'spend money').",
    ),
    'L1-0037': (
        '差',
        ['bad', 'poor', 'to lack', 'short of'],
        "Means 'poor/inferior' (成绩很差), 'to be short of / fall short' (差五分钟八点 '7:55'), or 'to differ'.",
    ),
    'L1-0196': (
        '考',
        ['to take an exam', 'to test', 'exam'],
        "Everyday school/test verb (考试 'exam', 考大学 'take college entrance exam'). Also means 'to inspect / verify'.",
    ),
    'L1-0488': (
        '字',
        ['character', 'written word', 'letter'],
        'Refers to a written Chinese character (汉字, 写字) or handwriting/script.',
    ),
    'L1-0182': (
        '进',
        ['to enter', 'to go in', 'to advance'],
        "Primary everyday meaning is 'to enter / come in' (请进 'please come in', 进房间).",
    ),
    'L1-0052': ('床', ['bed'], None),
    'L1-0312': ('山', ['mountain', 'hill'], None),
    'L1-0261': (
        '男',
        ['male', 'man'],
        "Used before nouns (男生 'boy/male student', 男人 'man') or as an adjective.",
    ),
    'L1-0019': ('北', ['north', 'northern'], None),
    'L1-0084': ('东', ['east', 'eastern'], None),
    'L1-0447': ('右', ['right', 'right side'], None),
    'L1-0496': ('左', ['left', 'left side'], None),
    'L1-0315': (
        '上',
        ['up', 'above', 'to go up', 'previous'],
        "Ultra-versatile everyday word whose meaning shifts with context — anchor on 'up / on' here and absorb the rest in immersion. Covers position ('on / above'), time ('last / previous' 上周), and actions ('go up', 'board' 上车, 'attend class/work' 上课/上班).",
    ),
    'L1-0389': (
        '下',
        ['down', 'below', 'to go down', 'next'],
        "Ultra-versatile everyday word — anchor on 'down / under' here and let immersion fill in the patterns. Covers position ('under / below'), time ('next' 下周), and actions ('go down', 'get off' 下车, 'finish class/work' 下课, 'rain/snow' 下雨).",
    ),
    'L1-0188': (
        '开',
        ['to open', 'to turn on', 'to start', 'to drive'],
        "One of Mandarin's widest 'do-everything' verbs — anchor on 'to open' and pick up its combinations naturally in immersion: turn on lights/AC (开灯), drive (开车), boil water (开水), start/begin, or hold a meeting (开会).",
    ),
    'L1-0189': ('开车', ['to drive', 'to drive a car'], None),
    'L1-0162': ('机场', ['airport'], None),
    'L1-0056': (
        '打',
        ['to hit', 'to play', 'to call', 'to make'],
        "Mandarin's ultimate all-purpose action verb (like Japanese 取る/かける or English 'get') — don't try to memorize every sense from a card; learn its combinations in context: 打电话 (call), 打球 (play ball), 打字 (type), 打车 (take a taxi), 打折 (discount).",
    ),
    'L1-0249': (
        '拿',
        ['to take', 'to hold', 'to bring'],
        "Core everyday verb for taking, grabbing, or holding something in your hand (拿书 'take a book', 拿过来 'bring it over'). Also used loosely in speech like 把 or 'using' (拿筷子吃 'eat with chopsticks').",
    ),
    'L2-0101': (
        '带',
        ['to bring', 'to carry', 'to take', 'to lead'],
        "Everyday verb meaning 'to bring / carry along' (带伞 'bring an umbrella', 带孩子 'look after kids') or 'to lead / guide'. As a noun in compounds, also means 'belt / strap / zone' (皮带, 热带).",
    ),
    'L1-0103': (
        '放',
        ['to put', 'to place', 'to release', 'to play'],
        "Broad everyday verb — anchor on 'to put / release' and absorb its other uses in context: put down (放桌子上), let go / free, play music or movies (放音乐), take a break (放假), or add seasoning (放盐).",
    ),
    'L1-0490': (
        '走',
        ['to walk', 'to leave', 'to go'],
        "Primary meaning is 'to walk', and in everyday speech it very often means 'to leave / head out' (我走了 'I'm heading off', 走吧 'let's go'). Also means 'to move / run (of clocks or vehicles)' and euphemistically 'to pass away'.",
    ),
    'L1-0131': (
        '过',
        ['to pass', 'to cross', 'to spend', 'to celebrate'],
        "Broad core verb: cross a street/river (过马路), pass time or spend a holiday (过年, 过生日), or go past/exceed. Compare with neutral-tone particle 过 guo ('have experienced').",
    ),
    'L1-0064': (
        '到',
        ['to arrive', 'to reach', 'to go to', 'until'],
        "Verb meaning 'to arrive / reach' (到了 'arrived'), preposition ('to / until' 从早到晚), and a super common verb complement showing a successful result (看到 'saw', 找到 'found', 买到 'managed to buy').",
    ),
    'L1-0287': (
        '起',
        ['to rise', 'to get up', 'to start'],
        "Means 'to get up / rise' (起床 'get out of bed') and works in dozens of verb compounds to mean 'start up', 'upward', or 'can afford/bear' (看起来, 想起来, 买得起). Best learned through compounds in context.",
    ),
    'L1-0154': (
        '回',
        ['to return', 'to go back', 'to reply'],
        "Everyday verb for going/coming back (回家 'go home', 回国 'return home') and replying to messages or questions (回电话, 回信).",
    ),
    'L1-0462': (
        '找',
        ['to look for', 'to find', 'to give change'],
        "Everyday verb meaning 'to look for / seek' (找工作, 找人); at a store, also means 'to give change' (找钱).",
    ),
    'L1-0352': (
        '送',
        ['to give', 'to deliver', 'to see off'],
        "Three everyday meanings you'll meet constantly: give as a gift (送礼物), deliver (送外卖 'deliver food'), and escort / see someone off (送你回家 'walk/drive you home').",
    ),
    'L1-0345': (
        '水',
        ['water'],
        "Everyday word for water (喝水 'drink water', 热水 'hot water'). Also appears in river names and drinks/liquids (果汁, 香水).",
    ),
    'L1-0061': (
        '大',
        ['big', 'large', 'great', 'old'],
        "Core adjective for size ('big / large'), age ('older / how old?' 多大), and degree ('loud / heavy', e.g. 大雨 'heavy rain', 大声 'loudly').",
    ),
    'L1-0149': (
        '后天',
        ['day after tomorrow'],
        "Everyday word for 'the day after tomorrow'. In formal/academic contexts, also means 'acquired / learned after birth' (as opposed to 先天 'innate').",
    ),
    'L1-0433': (
        '一块儿',
        ['together', 'a piece'],
        "In everyday spoken Mandarin (especially northern China), means 'together' — the casual equivalent of 一起 (咱们一块儿去吧). Literally 'in one lump / a piece'.",
    ),
    'L1-0113': (
        '干',
        ['to do', 'to work'],
        "Casual, all-purpose spoken verb meaning 'to do / work on' (干什么？'what are you doing?', 干活儿 'do work'). Traditional character is 幹 (distinct from 乾 gān 'dry').",
    ),
    'L1-0111': (
        '干',
        ['dry', 'clean', 'dried'],
        "Means 'dry' (衣服干了), 'dried food' (饼干, 葡萄干), or 'clean' in 干净. Traditional character is 乾 (distinct from 幹 gàn 'to do').",
    ),
    'L1-0160': (
        '会',
        ['can', 'to know how', 'will'],
        "Modal verb with two core meanings: a learned skill ('know how to': 我会说中文) and future likelihood ('will / likely to': 明天会下雨).",
    ),
    'L1-0423': (
        '要',
        ['to want', 'to need', 'must', 'will'],
        "High-frequency verb covering wanting/ordering (我要一杯茶), needing/requiring, obligation ('must'), and near future ('going to': 要下雨了).",
    ),
    'L1-0270': (
        '能',
        ['can', 'to be able to', 'may'],
        "Expresses physical ability, possibility, or permission ('can / may': 你能帮我吗？). Compare with 会 (learned skill) and 可以 (permission).",
    ),
    'L1-0298': ('请进', ['please come in'], None),
    'L2-0460': (
        '让',
        ['to let', 'to allow', 'to make', 'by (passive)'],
        "Super common verb meaning 'to let / allow / make someone do something' (让他去, 这件事让我很开心). Colloquially also marks passive voice like 被, and means 'to yield / give way' (让座 'give up one's seat').",
    ),
    'L2-0154': (
        '发',
        ['to send', 'to emit', 'to issue', 'to develop'],
        'Very broad verb best absorbed through common combinations: send messages (发微信, 发邮件), develop/happen (发展, 发生), get a fever (发烧), get angry (发脾气), or hand out (发工资).',
    ),
    'L2-0008': (
        '办',
        ['to do', 'to handle', 'to arrange'],
        "Everyday verb for taking care of tasks, paperwork, or events (怎么办 'what to do?', 办护照 'apply for a passport', 办事 'run errands').",
    ),
    'L2-0402': (
        '弄',
        ['to do', 'to make', 'to fix', 'to handle'],
        "Ultra-versatile colloquial 'do / mess with / handle' verb — exact translation depends completely on the object and complement (弄坏 'break', 弄明白 'figure out', 弄脏 'get dirty').",
    ),
    'L5-0270': (
        '搞',
        ['to do', 'to make', 'to manage'],
        "All-purpose spoken verb very similar to 弄 ('do / work on / deal with / organize'): 搞活动 (run an event), 搞清楚 (get clear on), 搞笑 (hilarious).",
    ),
    'L2-0494': (
        '收',
        ['to receive', 'to collect', 'to put away'],
        'Everyday verb covering receiving (收到), collecting/charging money (收费), harvesting, and tidying/putting away (收拾, 收衣服).',
    ),
    'L2-0282': (
        '接',
        ['to pick up', 'to answer', 'to receive', 'to connect'],
        'Broad everyday verb whose sense shifts with the object: answer a phone (接电话), pick someone up (接人), catch a ball (接球), receive, or connect/continue (接着).',
    ),
    'L2-0269': (
        '交',
        ['to hand in', 'to pay', 'to make friends'],
        "Covers handing over (交作业 'turn in homework'), paying fees (交房租), making friends (交朋友), and intersecting/exchanging (交通, 交流).",
    ),
    'L2-0063': (
        '成',
        ['to become', 'to turn into', 'to succeed'],
        "Means 'to become / turn into' (especially as a verb complement: 变成, 翻译成中文) and 'to succeed / complete' (成功, 完成).",
    ),
    'L2-0025': (
        '变',
        ['to change', 'to become', 'to transform'],
        "Core verb for changing or becoming different (天气变冷了 'the weather turned cold', 变化 'change').",
    ),
    'L2-0334': (
        '拉',
        ['to pull', 'to drag', 'to play (strings)'],
        "Core verb 'to pull / drag' (拉门 'pull the door', 拉手 'hold hands'); also used for playing bowed instruments (拉小提琴) and giving someone a ride.",
    ),
    'L2-0360': (
        '留',
        ['to stay', 'to leave', 'to keep'],
        "Covers staying behind (留下), leaving something behind (留言 'leave a message', 留电话), keeping/saving, and growing hair/beard.",
    ),
    'L2-0292': (
        '借',
        ['to borrow', 'to lend'],
        "Covers BOTH 'to borrow' and 'to lend' — context (or direction words like 借给 'lend to' vs 向…借 'borrow from') tells you which way it goes.",
    ),
    'L2-0509': (
        '算',
        ['to calculate', 'to count', 'to consider as'],
        "Means 'to calculate / count' (算账) and very commonly 'to count as / be considered' (这不算贵 'this doesn't count as expensive', 算了 'forget it / never mind').",
    ),
    'L3-0266': (
        '管',
        ['to manage', 'to be in charge of', 'to care about'],
        "Broad everyday verb: manage/control (管理), look after, care about (不管 'no matter / don't care'), or call someone by a name (管他叫老师).",
    ),
    'L2-0510': (
        '虽然',
        ['although', 'even though'],
        "Usually paired with 但是 or 可是 later in the sentence: 虽然…，但是… ('Although ..., [but] ...').",
    ),
    'L2-0389': (
        '那么',
        ['like that', 'so', 'then'],
        "Means 'so / that much' before adjectives (那么大 'that big'), 'like that', or 'then / in that case' at the start of a sentence. Also 'about / or so' before numbers.",
    ),
    'L2-0222': (
        '河',
        ['river'],
        "Everyday word for a river (小河 'stream/creek', 黄河 'Yellow River').",
    ),
    'L3-0455': (
        '了',
        ['to finish', 'to understand', 'to be able to'],
        "Read liǎo (3rd tone), distinct from the particle le. Used in compounds like 了解 ('understand') and as a potential complement after 得/不 (受不了 'can't stand it', 吃得了 'can finish eating').",
    ),
    'L3-0107': (
        '除了',
        ['besides', 'except', 'apart from'],
        "Two key patterns: 除了…以外，都… ('except for X, all ...') and 除了…以外，还/也… ('in addition to X, also ...').",
    ),
    'L3-0392': (
        '旧',
        ['old', 'used', 'former'],
        "Used for old/worn objects, clothes, or past things (旧书 'used books', 旧朋友 'old friends'). Contrast with 新 ('new') and 老 ('old' of age/people).",
    ),
    'L3-0521': (
        '怕',
        ['perhaps', "I'm afraid", 'probably'],
        "Shortened spoken form of 恐怕 ('I'm afraid that / probably'). Compare with HSK 2 怕 (verb: 'to fear').",
    ),
    'L3-0768': (
        '武术',
        ['martial arts', 'kung fu'],
        'Chinese martial arts / wushu (also commonly called 功夫 kung fu).',
    ),
    'L3-0010': (
        '白菜',
        ['Chinese cabbage', 'napa cabbage'],
        "Literally 'white vegetable'; refers primarily to napa cabbage (大白菜) and in some regions to bok choy (小白菜).",
    ),
    'L3-0591': (
        '人民币',
        ['Renminbi', 'RMB', 'Chinese yuan'],
        'The official currency of mainland China (currency code RMB / CNY).',
    ),
    'L3-0300': (
        '华人',
        ['ethnic Chinese', 'Chinese people'],
        "Refers to people of Chinese heritage/ethnicity worldwide, regardless of nationality (compare with 中国人 'Chinese citizen').",
    ),
    'L3-0478': (
        '媒体',
        ['media', 'news media'],
        'Mass media, news outlets, or social media (社交媒体).',
    ),
    'L3-0743': (
        '外文',
        ['foreign language'],
        "Refers especially to written foreign languages, books, or publications (外文书 'foreign-language book').",
    ),
    'L4-0236': (
        '非',
        ['must', 'insist on', 'not'],
        "In spoken Mandarin, often means 'must / insist on' (especially in 非…不可 'absolutely must'). In formal words, means 'not / non-'.",
    ),
    'L4-0860': (
        '要',
        ['if', 'supposing'],
        "Shortened spoken form of 要是 ('if / in case', e.g. 要不去就算了 'if you're not going, forget it').",
    ),
    'L4-0629': (
        '身份',
        ['identity', 'status', 'role'],
        "Personal identity, social status, or capacity/role (身份证 'ID card', 以朋友的身份 'in the capacity of a friend').",
    ),
    'L4-0141': (
        '大巴',
        ['coach', 'large bus', 'tour bus'],
        'Short for 大型巴士; refers to a long-distance coach or tour bus.',
    ),
    'L5-0575': (
        '起到',
        ['to play a role', 'to have an effect'],
        "Almost always paired with an abstract noun like 作用 ('effect/role') or 效果: 起到…作用 ('play a ... role / produce an effect').",
    ),
    'L6-0169': (
        '此致',
        ['yours sincerely', 'respectfully'],
        "Formal letter-closing phrase placed right before 敬礼 ('with best regards') at the end of Chinese letters.",
    ),
    'L1-0437': (
        '一点儿',
        ['a little', 'a bit'],
        "Placed after a verb or adjective to mean 'a bit / slightly more' (大一点儿 'a bit bigger', 喝一点儿水 'drink a little water'). In negatives (一点儿也不…), means 'not at all'. Compare with 有点儿 (placed before adjectives).",
    ),
    'L4-0531': (
        '哪',
        ['exclamation', 'tone softener'],
        "Spoken variant of the sentence-final particle 啊 used after words ending in '-n' (e.g. 天哪 'good heavens!').",
    ),
    'L7-3920': (
        '四季',
        ['four seasons'],
        'Spring (春), summer (夏), autumn (秋), and winter (冬).',
    ),
    'L7-5136': (
        '元宵节',
        ['Lantern Festival'],
        'Traditional Chinese festival on the 15th day of the first lunar month, marking the finale of Chinese New Year celebrations.',
    ),
    'L7-3492': (
        '儒家',
        ['Confucianism', 'Confucian school'],
        'The philosophical tradition founded by Confucius (孔子) and developed by Mencius (孟子).',
    ),
    'H2-0068': (
        '甭',
        ['need not', "don't have to"],
        "Colloquial northern Mandarin contraction of 不用 ('no need to / don't').",
    ),
    'H2-0195': (
        '气功',
        ['qigong'],
        'Traditional Chinese practice of cultivating vital energy (气) through breathing, gentle movement, and meditation.',
    ),
    'L7-5102': (
        '与其',
        ['rather than'],
        "Paired with 不如: 与其 A，不如 B ('rather than doing A, it's better to do B').",
    ),
    'L1-0308': (
        '日',
        ['day', 'date', 'sun'],
        "Formal/written word for date (五月五日; spoken 号) and 'sun' in compounds (日出 'sunrise', 生日 'birthday').",
    ),
    'L1-0452': (
        '月',
        ['month', 'moon'],
        "Used for calendar months (一月 'January', 一个月 'one month') and 'moon' (月亮).",
    ),
    'L1-0476': (
        '中',
        ['middle', 'center', 'in', 'among'],
        "Indicates center/middle (中间), 'within / in the midst of' (工作中 'at work'), or China in compounds (中文, 中国).",
    ),
    'L1-0048': (
        '出',
        ['to go out', 'to come out', 'to happen', 'to produce'],
        "Core verb and directional complement ('out', e.g. 出去 'go out', 出来 'come out'). Also means 'to occur' (出事) or 'to pay/put out' (出钱).",
    ),
    'L1-0205': (
        '来',
        ['to come', 'to arrive'],
        "Core verb ('to come') and directional complement toward the speaker (进来 'come in'). Colloquially also stands in for verbs like 'order/have' (来一杯茶 'I'll have a tea').",
    ),
    'L1-0302': (
        '去',
        ['to go', 'to leave'],
        "Core verb ('to go to a place') and directional complement away from the speaker (进去 'go in', 出去 'go out').",
    ),
    'L1-0192': (
        '看',
        ['to look', 'to see', 'to watch', 'to read'],
        "Covers looking, watching (看电影), reading (看书), visiting someone (看朋友), seeing a doctor (看病), and 'to think / depend on' (看情况).",
    ),
    'L1-0400': (
        '想',
        ['to want', 'to think', 'to miss'],
        "Three core everyday meanings: 'would like / want to' (我想去), 'to think / suppose' (我想是的), and 'to miss someone' (我很想你).",
    ),
    'L1-0500': (
        '做',
        ['to do', 'to make', 'to work as'],
        'General verb for doing tasks, making/cooking things (做饭, 做作业), or working in a role (做老师).',
    ),
    'L1-0190': ('开会', ['to hold a meeting', 'to have a meeting'], None),
    'L1-0318': (
        '上车',
        ['to get on', 'to board (a vehicle)'],
        'Used for getting into a car or boarding a bus or train.',
    ),
    'L1-0392': (
        '下车',
        ['to get off', 'to exit (a vehicle)'],
        'Used for getting out of a car or off a bus or train.',
    ),
    'L1-0016': (
        '包子',
        ['steamed bun', 'baozi'],
        'Steamed stuffed bun, a staple Chinese breakfast food.',
    ),
    'L1-0245': (
        '名字',
        ['name'],
        'Name of a person or thing.',
    ),
    'L1-0424': (
        '爷爷',
        ['grandpa', 'paternal grandfather'],
        "Colloquial term for father's father (also used politely to address an elderly man).",
    ),
    'L1-0260': (
        '奶奶',
        ['grandma', 'paternal grandmother'],
        "Colloquial term for father's mother (also used politely to address an elderly woman).",
    ),
    'L1-0234': (
        '没什么',
        ["it's nothing", 'never mind', "you're welcome"],
        "Polite reply to 'sorry' ('no problem / never mind') or 'thank you' ('it's nothing / you're welcome').",
    ),
    'L1-0364': (
        '听写',
        ['dictation', 'to take dictation'],
        'Writing down words spoken aloud (common in Chinese character practice).',
    ),
    'L1-0429': ('医生', ['doctor', 'physician'], None),
    'L1-0117': ('告诉', ['to tell', 'to inform'], None),
    'L1-0406': ('小学', ['elementary school', 'primary school'], None),
    'L1-0063': ('大学生', ['college student', 'university student'], None),
    'L1-0105': (
        '放学',
        ['to finish school', 'dismiss class'],
        'Refers to the end of the school day when students head home.',
    ),
    'L1-0399': ('现在', ['now', 'right now', 'currently'], None),
    'L1-0404': (
        '小朋友',
        ['child', 'kid', 'little friend'],
        'Friendly way to refer to or address children.',
    ),
    'L1-0439': (
        '一些',
        ['some', 'a few', 'a little'],
        "Used before nouns ('some / several') or after an adjective ('a bit more ...', e.g. 大一些 'a bit bigger').",
    ),
    'L1-0174': (
        '见面',
        ['to meet', 'to see each other'],
        "Separable verb (见个面 'meet up', 见了一面 'met once').",
    ),
    'L1-0030': (
        '不大',
        ['not very', 'not too', 'not often'],
        "Softens an adjective or verb (不大清楚 'not very clear', 不大去 'don't go often').",
    ),
    'L1-0104': (
        '放假',
        ['to have a holiday', 'to go on vacation'],
        "Literally 'release leave'; used for schools or workplaces closing for a break.",
    ),
    'L1-0240': (
        '门票',
        ['admission ticket', 'entrance ticket'],
        'Ticket to enter a park, museum, concert, or venue.',
    ),
    'L1-0164': ('鸡蛋', ['egg', 'chicken egg'], None),
    'L1-0065': ('得到', ['to get', 'to obtain', 'to receive'], None),
    'L1-0334': (
        '时间',
        ['time'],
        "Refers to time in general or duration (没有时间 'don't have time'); for clock time use 点.",
    ),
    'L1-0087': ('动', ['to move', 'to touch', 'to stir'], None),
    'L1-0148': ('后边', ['behind', 'at the back', 'the rear'], None),
    'L1-0199': ('课', ['class', 'course', 'lesson', 'subject'], None),
    'L1-0218': (
        '楼',
        ['building', 'floor', 'story'],
        "Multi-story building (教学楼) or floor number (三楼 '3rd floor').",
    ),
    'L1-0009': (
        '班',
        ['class', 'team', 'shift'],
        'School class (一个班), work shift (上班/下班), or measure word for scheduled flights/buses (这班车).',
    ),
    'L1-0238': (
        '门',
        ['door', 'gate', 'entrance'],
        'Also a measure word for academic subjects/courses (一门课) and skills.',
    ),
    'L1-0035': (
        '菜',
        ['vegetable', 'dish', 'cuisine'],
        'Covers raw vegetables (买菜), cooked dishes (点菜), and styles of cuisine (中国菜).',
    ),
    'L1-0335': (
        '事',
        ['matter', 'thing', 'affair', 'business'],
        "Refers to events, tasks, or matters rather than physical objects (有事 'busy / have something to do', 没事 'no problem').",
    ),
    'L1-0445': (
        '有些',
        ['some', 'somewhat'],
        "Often used before nouns ('some') or adjectives ('a bit / somewhat').",
    ),
    'L2-0686': (
        '有点儿',
        ['a little', 'a bit', 'somewhat'],
        "Placed before adjectives (often slightly negative: 有点儿累 'a bit tired', 有点儿贵 'a bit pricey'). Compare with 一点儿 (after adjectives).",
    ),
    'L5-0087': (
        '差点儿',
        ['almost', 'nearly'],
        "Placed before a verb to mean something nearly happened (差点儿迟到了 'almost late').",
    ),
    'L6-0368': (
        '好容易',
        ['with great difficulty', 'finally', 'not easily'],
        "Both 好容易 and 好不容易 mean the same thing: 'only after much effort / finally managed to'.",
    ),
    'L1-0434': (
        '一下儿',
        ['a bit', 'briefly', 'once'],
        "Placed after a verb to make an action sound quick, casual, or polite (看一下儿 'take a quick look', 等一下儿 'wait a moment').",
    ),
    'L1-0432': (
        '一会儿',
        ['a moment', 'a little while'],
        "Refers to a short period of time (等一会儿 'wait a little while').",
    ),
    'L1-0021': (
        '北京',
        ['Beijing'],
        'Capital city of China.',
    ),
    'L1-0297': (
        '请假',
        ['to ask for leave', 'to take time off'],
        "Requesting time off from school or work (请病假 'take sick leave').",
    ),
    'L2-0086': (
        '打工',
        ['to work part-time', 'to work a job', 'temp job'],
        'Working for wages, especially a part-time, temporary, or migrant job.',
    ),
    'L2-0555': (
        '外地',
        ['out of town', 'another region', 'elsewhere'],
        "Any part of the country outside one's local city or hometown.",
    ),
    'L2-0208': (
        '过年',
        ['to celebrate New Year', 'Chinese New Year'],
        'Celebrating Spring Festival / Lunar New Year.',
    ),
    'L2-0739': ('中医', ['traditional Chinese medicine', 'TCM', 'Chinese medicine doctor'], None),
    'L2-0737': (
        '中小学',
        ['primary and secondary school', 'K-12 schools'],
        'Refers collectively to elementary, middle, and high schools.',
    ),
    'L2-0244': ('回国', ["to return to one's country", 'to go back home'], None),
    'L2-0708': (
        '早就',
        ['already', 'long ago'],
        "Emphasizes that something happened much earlier than expected (我早就知道了 'I knew long ago').",
    ),
    'L2-0580': ('午睡', ['afternoon nap', 'to take a nap'], None),
    'L2-0735': ('中级', ['intermediate', 'middle level'], None),
    'L2-0651': (
        '一路顺风',
        ['have a safe trip', 'bon voyage'],
        'Idiomatic farewell wishing someone a smooth journey.',
    ),
    'L2-0641': (
        '药片',
        ['pill', 'tablet'],
        'Medicine pill or tablet.',
    ),
    'L1-0098': (
        '二',
        ['two'],
        "Used for counting, numbers, dates, and ordinals (第二 'second'); before measure words use 两 (两个人 'two people').",
    ),
    'L1-0133': (
        '还是',
        ['or', 'still', 'had better'],
        "Means 'or' in choice questions (喝茶还是喝咖啡？), 'still' (还是那样), or 'had better' (我们还是走吧 'we'd better go').",
    ),
    'L1-0365': (
        '同学',
        ['classmate', 'fellow student'],
        'Everyday noun for a classmate or fellow student; also used to address students.',
    ),
    'L2-0018': (
        '比如',
        ['for example', 'for instance', 'such as'],
        "Introduces concrete examples (我喜欢运动，比如打球和游泳 'I like sports, such as ball games and swimming').",
    ),
    'L2-0021': (
        '笔记',
        ['notes', 'to take notes'],
        "Written notes (记笔记 'take notes', 笔记本 'notebook / laptop').",
    ),
    'L2-0027': (
        '遍',
        ['time', 'once through', 'all over'],
        "Measure word for actions carried out from start to finish (看一遍 'read through once', 再说一遍 'say it again'). Compare with 次.",
    ),
    'L2-0033': (
        '不过',
        ['but', 'however', 'only', 'merely'],
        "Very common softer conjunction meaning 'but / however' (很好看，不过有点儿贵); as an adverb means 'merely / no more than'.",
    ),
    'L2-0052': (
        '层',
        ['floor', 'story', 'layer'],
        "Measure word for building floors/stories (三层楼) and layers/coats (一层灰 'a layer of dust').",
    ),
    'L2-0107': (
        '当',
        ['when', 'to work as', 'to act as', 'facing'],
        "Preposition meaning 'when / at the time of' (当我到家的时候) or 'facing / in front of' (当面), and verb meaning 'to serve/work as' (当老师 'be a teacher').",
    ),
    'L2-0168': (
        '份',
        ['portion', 'share', 'copy', 'counter for sets'],
        'Measure word for portions of food (一份炒饭), copies of documents/newspapers (一份报纸), gifts (一份礼物), and jobs (一份工作).',
    ),
    'L2-0205': ('广告', ['advertisement', 'ad', 'commercial'], None),
    'L2-0247': (
        '或',
        ['or', 'perhaps', 'maybe'],
        "Formal/concise conjunction meaning 'or' (A或B); in speech 或者 is more common.",
    ),
    'L2-0272': (
        '交通',
        ['traffic', 'transportation'],
        "Covers road traffic, transit systems, and communications (公共交通 'public transit').",
    ),
    'L2-0293': (
        '斤',
        ['jin', 'half kilogram', '500 grams', 'catty'],
        "Standard Chinese market weight unit equal to 500 grams (0.5 kg) in mainland China (买两斤苹果 'buy 1 kg of apples').",
    ),
    'L2-0309': (
        '卡',
        ['card', 'calorie'],
        "Noun for cards (银行卡 'bank card', 公交卡 'transit card') and short for calorie (卡路里). In spoken/tech use, also means 'laggy / stuck' (网络很卡).",
    ),
    'L2-0323': (
        '克',
        ['gram'],
        "Metric unit of weight (500克 = 1斤; 千克 'kilogram').",
    ),
    'L2-0521': (
        '套',
        ['set', 'suit', 'suite', 'counter for sets'],
        'Measure word for matching sets of things: suits/outfits (一套衣服), apartments/houses (一套房子), books, furniture, or methods.',
    ),
    'L2-0544': (
        '通过',
        ['through', 'via', 'by means of', 'to pass'],
        "Preposition meaning 'by means of / through / via' (通过努力 'through hard work'), and verb meaning 'to pass (an exam/bill) / go through'.",
    ),
    'L2-0574': (
        '喂',
        ['hello (on phone)', 'hey'],
        "Interjection used when answering the phone ('hello?') or getting someone's attention ('hey!'). Compare with HSK 4 喂 (verb: 'to feed').",
    ),
    'L2-0709': (
        '怎么办',
        ['what to do', "what's to be done"],
        "Everyday expression asking 'what should we/I do?' (下雨了，怎么办？).",
    ),
    'L2-0765': (
        '作文',
        ['essay', 'composition'],
        "Student essay or written composition (写作文 'write an essay').",
    ),
    'L2-0767': (
        '作用',
        ['effect', 'role', 'function', 'to act on'],
        "Very common in 起到…作用 ('play a ... role') and 有作用 ('have an effect').",
    ),
    'L2-0768': (
        '座',
        ['counter for mountains', 'counter for buildings', 'seat'],
        "Measure word for large, immovable structures like mountains, bridges, cities, and buildings (一座山, 一座桥, 一座城市); also means 'seat / base'.",
    ),
    'H2-0007': (
        '夏',
        ['summer'],
        "Used in 夏天 ('summer') and 夏季 ('summer season'). Also the historical Xia dynasty.",
    ),
    'L3-0004': (
        '按',
        ['according to', 'based on', 'to press', 'to push'],
        "Preposition meaning 'according to / in line with' (按时间 'on time', 按计划 'according to plan') and verb meaning 'to press / push' (按按钮).",
    ),
    'L3-0017': (
        '保安',
        ['security guard', 'public security'],
        'Most commonly refers to a building or venue security guard.',
    ),
    'L3-0083': (
        '朝',
        ['toward', 'facing', 'dynasty'],
        "Preposition/verb meaning 'facing / toward' (朝前走 'walk forward', 窗户朝南 'the window faces south'). Also means 'dynasty / imperial court' (朝代).",
    ),
    'L3-0170': (
        '顿',
        ['counter for meals', 'meal', 'to pause'],
        "Measure word for meals (一顿饭 'a meal'), scoldings, or beatings; also means 'to pause / stop suddenly'.",
    ),
    'L3-0358': ('教练', ['coach', 'instructor', 'trainer'], None),
    'L3-0577': (
        '缺',
        ['to lack', 'to be short of', 'missing'],
        "Everyday verb meaning 'to lack / be short of' (缺水 'short of water', 缺点 'shortcoming').",
    ),
    'L3-0681': (
        '属',
        ['to belong to', 'to be born in the year of', 'category'],
        "Means 'to belong to' (属于) and 'to be born under a Chinese zodiac animal' (你属什么？我属龙 'I'm a Dragon').",
    ),
    'L4-0087': ('成人', ['adult', 'to reach adulthood'], None),
    'L4-0261': (
        '盖',
        ['to cover', 'to build', 'lid', 'cover'],
        "Verb meaning 'to cover' (盖被子), 'to build' (盖房子), or 'to stamp/seal' (盖章); also a noun meaning 'lid / cover'.",
    ),
    'L4-0803': (
        '项',
        ['item', 'project', 'counter for items'],
        'Measure word for itemized things like tasks, projects, policies, records, or sports events (一项任务, 一项决定).',
    ),
    'L4-0812': (
        '些',
        ['some', 'a few', 'several'],
        "Plural measure word used after 一, 这, 那, 哪 (一些 'some', 这些 'these', 那些 'those'), or after adjectives ('a bit more').",
    ),
    'L4-0942': (
        '阵',
        ['burst', 'spell', 'gust', 'wave'],
        "Measure word for brief spells of weather, sound, or emotion (一阵风 'a gust of wind', 一阵雨 'a shower', 一阵掌声 'a burst of applause').",
    ),
    'L4-0961': (
        '中介',
        ['agent', 'agency', 'broker', 'intermediary'],
        "Commonly used for real estate or job agencies/brokers (房产中介 'real estate agent').",
    ),
    'L4-0999': (
        '作为',
        ['as', 'in the capacity of', 'to regard as', 'conduct'],
        "High-frequency preposition/verb meaning 'as / in the role of' (作为一名学生 'as a student') or 'to take/regard as'; as a noun means 'conduct / achievement'.",
    ),
    'L5-0219': (
        '朵',
        ['counter for flowers', 'counter for clouds', 'flower'],
        "Measure word for flowers and clouds (一朵花 'a flower', 一朵云 'a cloud').",
    ),
    'L5-0251': (
        '幅',
        ['counter for paintings', 'counter for pictures', 'width'],
        "Measure word for paintings, pictures, maps, banners, and textiles (一幅画 'a painting').",
    ),
    'L5-0402': (
        '届',
        ['session', 'graduating class', 'counter for regular events'],
        'Measure word for recurring events, conferences, competitions, or graduating classes (第一届奥运会, 2026届毕业生).',
    ),
    'L5-0552': (
        '匹',
        ['counter for horses', 'bolt of cloth'],
        "Measure word for horses, mules, and bolts of cloth (一匹马 'a horse').",
    ),
    'L6-0136': (
        '冲',
        ['toward', 'facing', 'because of', 'pungent'],
        "Read chòng (4th tone) as a colloquial preposition meaning 'toward / facing / on account of' (冲我笑 'smile at me'), or adjective 'strong / pungent'. Compare with chōng ('rush / rinse').",
    ),
    'L6-0148': (
        '除',
        ['except', 'besides', 'to divide', 'to remove'],
        "Means 'except / besides' (除了), 'to divide' in math (十除以二), and 'to eliminate / remove' (消除).",
    ),
    'L6-0199': (
        '当',
        ['to treat as', 'to regard as', 'to pawn', 'appropriate'],
        "Read dàng (4th tone) as a verb meaning 'to regard/treat as' (别把他当外人, 当作) or 'to pawn'; also means 'proper/appropriate' (适当) and 'that very same (day/year)' (当天).",
    ),
    'L6-0258': (
        '番',
        ['time', 'turn', 'kind', 'counter for efforts'],
        "Measure word for speeches, efforts, scenes, or multiplications (一番话 'a speech/talk', 一番努力 'a round of effort', 翻一番 'double').",
    ),
    'L6-0335': (
        '股',
        ['share', 'stock', 'stream', 'counter for currents'],
        'Measure word for smells, airflows, streams, forces, or groups (一股香味, 一股力量), and noun for company shares/stocks (股票).',
    ),
    'L6-0562': (
        '露',
        ['to reveal', 'to show', 'to expose', 'dew'],
        "Formal reading lù used in compounds like 露出 ('reveal/show'), 暴露 ('expose'), and 露营 ('camp outdoors'); also means 'dew / syrup'. Compare with colloquial reading lòu (露面).",
    ),
    'L6-0573': (
        '蒙',
        ['to guess blindly', 'to trick', 'to fool', 'dazed'],
        "Colloquial reading mēng (1st tone): 'to guess blindly' (蒙一个答案), 'to hoodwink / fool someone' (蒙人), or 'dazed / stunned' (发蒙).",
    ),
    'L6-0598': ('母鸡', ['hen'], None),
    'L6-0764': (
        '顺',
        ['along', 'smooth', 'in the same direction', 'to obey'],
        "Preposition/adjective meaning 'along / following' (顺着路走) and 'smooth / going well' (顺利, 顺风).",
    ),
    'L6-0996': (
        '于',
        ['in', 'at', 'to', 'from'],
        "Formal/written preposition used in compounds and set patterns: 位于 ('located in'), 出生于 ('born in'), 等于 ('equal to'), 大于 ('greater than').",
    ),
}

# ---------------------------------------------------------------------------
# Curated tutor-grade Hanzi meanings & explanations
# Fixes Make Me a Hanzi archaic/secondary-first ordering on core HSK 1-3 chars
# Format: char -> (meanings: list[str], explanation: str | None)
# ---------------------------------------------------------------------------
CURATED_HANZI_TUTOR: dict[str, tuple[list[str], str | None]] = {
    "了": (
        ["completed action", "change of state", "to finish"],
        "Read le (neutral tone) as the core grammar particle for completed actions or new states; read liǎo as a verb/complement meaning 'to finish / understand / be able to' (了解, 受不了).",
    ),
    "的": (
        ["of", "possessive", "'s"],
        "Read de as the primary possessive and attribute particle (我的书). Also read dì in 目的 ('purpose/target') and dí in 的确 ('indeed').",
    ),
    "地": (
        ["earth", "ground", "place", "-ly"],
        "Read dì as a noun meaning 'earth / ground / place' (地方, 地铁); read de as the adverbial particle '-ly' before verbs (慢慢地走).",
    ),
    "关": (
        ["to close", "to shut", "to turn off", "relation"],
        "Everyday verb for closing doors or turning off lights/devices (关门, 关灯); also means 'relation / concern' (关系, 关于) and 'checkpoint / pass'.",
    ),
    "次": (
        ["time", "occurrence", "second", "inferior"],
        "Most commonly used as the measure word for times/occurrences (第一次 'first time', 两次 'twice'); also means 'secondary / inferior' (次要, 次品).",
    ),
    "得": (
        ["to get", "must", "complement particle"],
        "Three key readings: de (verb complement particle: 跑得快), dé ('to obtain / get': 得到), and děi ('must / have to': 我得走了).",
    ),
    "几": (
        ["how many", "a few", "several"],
        "Read jǐ for small questions/quantities ('how many / several'); read jī in 几乎 ('almost') and 茶几 ('coffee table').",
    ),
    "他": (
        ["he", "him"],
        "Third-person pronoun (males or mixed groups); also means 'other' in formal compounds like 其他 ('other') and 他人 ('others').",
    ),
    "子": (
        ["child", "son", "noun suffix"],
        "Means 'child / son / seed' (儿子, 孩子) when read zǐ, and serves as a very common neutral-tone noun suffix zi (桌子, 杯子).",
    ),
    "们": (
        ["plural marker"],
        "Neutral-tone plural suffix for pronouns (我们, 他们) and people nouns (朋友们).",
    ),
    "吗": (
        ["question particle"],
        "Placed at the end of a sentence to form a yes-no question.",
    ),
    "呢": (
        ["question particle", "how about"],
        "Sentence-final particle for follow-up questions ('and you?' 你呢？) or ongoing actions.",
    ),
    "吧": (
        ["suggestion particle", "right?"],
        "Sentence-final particle softening suggestions (走吧 'let's go') or seeking confirmation. Also read bā in 酒吧 ('bar').",
    ),
    "着": (
        ["ongoing state", "-ing", "to touch"],
        "Read zhe as the continuous/state particle (门开着); also read zháo ('reach/catch/burn': 着急, 睡着) and zhuó ('wear/apply': 穿着).",
    ),
    "过": (
        ["to pass", "to cross", "experienced"],
        "Read guò as a verb ('cross / pass / spend time / celebrate'); read neutral guo after verbs for past life experience (去过).",
    ),
    "个": (
        ["general counter", "measure word", "individual"],
        "The all-purpose measure word (一个人), and means 'individual / personal' in compounds (个人, 个性).",
    ),
    "本": (
        ["root", "origin", "book counter", "this"],
        "Originally 'tree root'; used as the measure word for books (一本书), 'notebook' (笔记本), and 'original / this / own' (本来, 本人).",
    ),
    "号": (
        ["number", "date", "size"],
        "Read hào for dates (五号), numbers (号码), and sizes (大号). Rarely read háo meaning 'to wail / howl'.",
    ),
    "里": (
        ["inside", "in", "Chinese mile"],
        "Everyday location word 'inside / in' (家里, 里面). Also a traditional distance unit (0.5 km, 公里 = 1 km).",
    ),
    "太": (
        ["too", "very", "excessively"],
        "Core degree adverb (太好了, 太贵了); also in 太阳 ('sun') and 太太 ('Mrs. / wife').",
    ),
    "电": (
        ["electricity", "electric", "power"],
        "Forms core modern words: 电脑 (computer), 电话 (phone), 电视 (TV), 电影 (movie), 电池 (battery).",
    ),
    "奶": (
        ["milk", "grandmother"],
        "Used in milk words (牛奶, 酸奶, 奶茶) and 奶奶 ('paternal grandmother').",
    ),
    "包": (
        ["bag", "package", "to wrap", "bun"],
        "Covers bags/parcels (书包, 钱包), steamed buns (包子), and wrapping/including (包括, 包饺子).",
    ),
    "行": (
        ["okay", "to walk", "to do", "row", "profession"],
        "Two major readings: xíng ('okay / walk / travel / execute': 旅行, 行动) and háng ('row / line / profession / bank': 银行, 行业).",
    ),
    "长": (
        ["long", "to grow", "chief"],
        "Read cháng for length/duration ('long': 长城); read zhǎng for 'to grow' (长大) and 'chief / head' (校长, 家长).",
    ),
    "乐": (
        ["happy", "joy", "music"],
        "Read lè for happiness/pleasure (快乐, 乐观); read yuè for music (音乐, 乐器).",
    ),
    "干": (
        ["dry", "to do", "work"],
        "Merges two traditional characters: 乾 gān ('dry / clean': 干净, 饼干) and 幹 gàn ('to do / work / capable': 干活儿, 干嘛).",
    ),
    "发": (
        ["to send", "to emit", "to develop", "hair"],
        "Merges two traditional characters: 發 fā ('send / happen / develop': 发现, 发展, 发烧) and 髮 fà ('hair': 头发, 理发).",
    ),
    "面": (
        ["face", "side", "surface", "noodles", "flour"],
        "Merges two traditional characters: 面 ('face / side / surface': 见面, 里面) and 麵 ('noodles / flour': 面条, 面包).",
    ),
    "毛": (
        ["hair", "fur", "feather", "jiao (10 cents)"],
        "Means 'hair / fur / wool' (毛衣, 羽毛) and colloquially '0.1 yuan' (五毛钱).",
    ),
    "米": (
        ["rice", "meter"],
        "Means 'rice / grain' (米饭, 大米) and the metric unit 'meter' (一米, 厘米).",
    ),
    "穿": (
        ["to wear", "to put on", "to pass through"],
        "Everyday verb for wearing clothes/shoes (穿衣服) and piercing/crossing through (穿过).",
    ),
    "跟": (
        ["with", "to follow", "heel"],
        "Everyday preposition 'with' and verb 'to follow' (跟着); originally 'heel' (高跟鞋 'high heels').",
    ),
    "热": (
        ["hot", "warm", "enthusiastic"],
        "Means 'hot' (热水), 'to heat up', and 'warm/enthusiastic' (热情, 热闹).",
    ),
    "点": (
        ["dot", "point", "o'clock", "a little", "to order"],
        "Multi-use character: dot/spot, clock hour (三点), small amount (一点儿), lighting/clicking, and ordering food (点菜).",
    ),
    "在": (
        ["at", "in", "to be at", "currently"],
        "Indicates location ('at / in'), existence, or an ongoing action.",
    ),
    "给": (
        ["to give", "for", "to"],
        "Read gěi ('give / for / to'); in formal compounds like 供给 ('supply') read jǐ.",
    ),
    "哪": (
        ["which", "where"],
        "Interrogative character (哪个 'which', 哪里 'where', 哪儿 'where').",
    ),
    "很": (["very", "quite"], "Degree adverb also used as a default neutral linker before adjectives."),
    "晚": (["late", "evening", "night"], None),
    "最": (["most", "-est"], "Superlative prefix ('the most ...')."),
    "钱": (["money", "coin"], None),
    "差": (
        ["bad", "poor", "to lack", "difference"],
        "Read chà ('poor / lack / almost': 差不多), chā ('difference': 差别, 时差), and chāi ('send on a business errand': 出差).",
    ),
    "考": (["to test", "exam", "to inspect"], None),
    "字": (["character", "written word"], None),
    "进": (["to enter", "to go in", "to advance"], None),
    "间": (
        ["between", "room", "space"],
        "Read jiān ('between / space / room': 时间, 房间, 中间); read jiàn in 间隔 ('interval') and 间接 ('indirect').",
    ),
    "第": (["ordinal prefix"], "Placed before numbers to form ordinals (第一 'first')."),
    "块": (["piece", "chunk", "yuan"], "Measure word for pieces/chunks and colloquial yuan."),
    "元": (["yuan", "dollar", "first", "origin"], None),
    "打": (
        ["to hit", "to play", "to make", "dozen"],
        "Read dǎ as an ultra-versatile action verb (打电话, 打球, 打折, 打车); read dá as 'dozen'.",
    ),
    "开": (
        ["to open", "to start", "to turn on", "to drive"],
        "Versatile verb/complement meaning open, start, turn on, drive, boil, or hold (a meeting).",
    ),
    "上": (["up", "above", "previous", "to go up"], "Also means 'to attend' (上课, 上班) and 'to board' (上车)."),
    "下": (["down", "below", "next", "to go down"], "Also means 'to fall (rain/snow)' and 'to finish' (下课, 下班)."),
    "分": (
        ["to divide", "minute", "point", "cent"],
        "Read fēn ('divide / minute / point / cent'); read fèn ('portion / component / status': 成分, 身份).",
    ),
    "天": (["day", "sky", "weather"], None),
    "会": (
        ["can", "to know how", "will", "meeting"],
        "Read huì ('can / will / meeting': 开会, 机会); read kuài in 会计 ('accounting').",
    ),
    "要": (
        ["to want", "to need", "important", "will"],
        "Read yào ('want / need / must / will / important'); read yāo in 要求 ('require / demand').",
    ),
    "能": (["can", "able", "energy"], None),
    "对": (["correct", "right", "toward", "pair"], None),
    "好": (
        ["good", "well", "to be fond of"],
        "Read hǎo ('good / well / easy to / very'); read hào ('to be fond of / love': 爱好, 好奇).",
    ),
    "老": (["old", "always", "experienced"], None),
    "生": (["life", "to be born", "to grow", "raw", "student"], None),
    "白": (["white", "clear", "in vain"], None),
    "花": (["flower", "to spend", "patterned"], None),
    "就": (["just", "then", "right away", "already"], "Highly versatile adverb expressing immediacy, consequence, or 'only'."),
    "才": (["only then", "just", "talent"], None),
    "还": (
        ["still", "also", "to return"],
        "Read hái as the adverb 'still / also / fairly'; read huán as the verb 'to return / repay' (还钱, 归还).",
    ),
    "都": (
        ["all", "both", "capital city"],
        "Read dōu as the adverb 'all / both'; read dū as 'capital / metropolis' (首都, 都市).",
    ),
    "把": (
        ["to hold", "handle", "disposal marker"],
        "Read bǎ (disposal grammar marker, measure word for handled objects, 'to hold'); read bà ('handle / grip').",
    ),
    "被": (["passive", "by", "quilt"], "Passive voice marker and noun for blanket/quilt (被子)."),
    "道": (["road", "way", "to say", "course"], "Also a measure word for courses of food, questions, walls, or rivers."),
    "气": (["air", "gas", "breath", "anger", "weather"], None),
    "周": (["week", "cycle", "all around"], "Used in 周末 ('weekend'), 周围 ('surroundings'), and 周期 ('cycle'). Also a surname/dynasty."),
    "夏": (["summer"], "Used in 夏天 ('summer'). Also the historical Xia dynasty."),
    "王": (["king", "ruler"], "Also one of the most common Chinese surnames."),
    "黄": (["yellow"], "Also a common Chinese surname."),
    "蓝": (["blue", "indigo"], None),
    "李": (["plum", "luggage"], "Used in 行李 ('luggage') and 李子 ('plum'). Also a very common surname."),
    "克": (["gram", "to overcome", "to restrain"], "Used for weight in grams (千克 'kilogram') and verbs like 克服 ('overcome')."),
    "咖": (["coffee", "curry"], "Phonetic character used primarily in 咖啡 ('coffee') and 咖喱 ('curry')."),
    "啡": (["coffee"], "Phonetic character used in 咖啡 ('coffee')."),
    "区": (["area", "district", "region"], None),
    "幸": (["fortunate", "lucky"], "Used in 幸福 ('happy/blessed') and 幸运 ('lucky')."),
    "楚": (["clear", "distinct"], "Used in 清楚 ('clear')."),
    "封": (["to seal", "envelope", "counter for letters"], None),
    "范": (["model", "pattern", "scope"], "Used in 范围 ('scope/range') and 示范 ('demonstrate')."),
    "谈": (["to talk", "to chat", "to discuss"], None),
    "祝": (["to wish", "to congratulate"], None),
    "宣": (["to declare", "to announce"], None),
    "朝": (
        ["toward", "facing", "dynasty", "morning"],
        "Read cháo ('facing / toward / dynasty': 朝代, 朝前); read zhāo ('morning': 朝阳 'morning sun').",
    ),
    "重": (
        ["heavy", "important", "again", "layer"],
        "Read zhòng ('heavy / important / serious': 重要, 尊重); read chóng ('again / repeat / overlap': 重新, 重复).",
    ),
    "种": (
        ["kind", "type", "seed", "to plant"],
        "Read zhǒng as a noun/measure word ('type / species / seed': 一种); read zhòng as a verb ('to plant / grow': 种树).",
    ),
    "教": (
        ["to teach", "education", "religion"],
        "Read jiāo as the everyday verb 'to teach'; read jiào in nouns/compounds (教室 'classroom', 教育 'education', 佛教 'Buddhism').",
    ),
    "为": (
        ["for", "because of", "to act as", "to become"],
        "Read wèi ('for / because of': 因为, 为了); read wéi ('to be / act as / become': 认为, 成为).",
    ),
    "只": (
        ["only", "just", "counter for animals"],
        "Merges two traditional characters: 只 zhǐ ('only / merely': 只要, 只是) and 隻 zhī (measure word for animals / one of a pair).",
    ),
    "觉": (
        ["to feel", "to sense", "sleep"],
        "Read jué ('to feel / perceive': 觉得, 感觉); read jiào ('sleep': 睡觉, 午觉).",
    ),
    "少": (
        ["few", "little", "less", "young"],
        "Read shǎo ('few / less / lack': 多少, 减少); read shào ('young': 少年, 少女).",
    ),
    "数": (
        ["number", "figure", "to count"],
        "Read shù ('number / math': 数学, 数字); read shǔ ('to count': 数一数).",
    ),
    "便": (
        ["convenient", "inexpensive", "plain"],
        "Read biàn ('convenient / informal': 方便, 随便); read pián in 便宜 ('cheap / inexpensive').",
    ),
    "空": (
        ["empty", "sky", "air", "free time"],
        "Read kōng ('empty / sky / air': 空气, 空间, 天空); read kòng ('free time / blank space': 有空, 空白).",
    ),
    "调": (
        ["to adjust", "to mix", "tone", "to transfer"],
        "Read tiáo ('adjust / regulate / mix': 空调, 调节); read diào ('tone / tune / investigate / transfer': 调查, 声调).",
    ),
    "划": (
        ["to row", "to scratch", "to plan", "to divide"],
        "Read huá ('row a boat / swipe / worthwhile': 划算); read huà ('plan / draw a line / divide': 计划).",
    ),
    "倒": (
        ["to fall", "to pour", "upside down", "actually"],
        "Read dǎo ('fall over / collapse': 摔倒, 倒闭); read dào ('pour / reverse / upside down / on the contrary': 倒茶, 倒车).",
    ),
    "相": (
        ["each other", "mutual", "appearance", "photo"],
        "Read xiāng ('mutual / each other': 相信, 相同, 互相); read xiàng ('appearance / photo / prime minister': 照相, 长相).",
    ),
    "当": (
        ["to act as", "when", "appropriate"],
        "Read dāng ('serve as / at the time of / ought to': 当然, 当时); read dàng ('treat as / proper / pawn': 上当, 适当).",
    ),
    "应": (
        ["should", "ought to", "to respond", "to deal with"],
        "Read yīng ('should / ought to': 应该); read yìng ('respond / apply / cope with': 应用, 适应, 反应).",
    ),
    "传": (
        ["to pass on", "to spread", "biography"],
        "Read chuán ('transmit / spread / pass': 传统, 传染, 传播); read zhuàn ('biography / commentary': 自传).",
    ),
    "转": (
        ["to turn", "to transfer", "to revolve"],
        "Read zhuǎn ('turn / change / transfer': 转弯, 转变); read zhuàn ('spin / revolve': 转动, 旋转).",
    ),
    "假": (
        ["fake", "false", "if", "vacation"],
        "Read jiǎ ('fake / false / suppose': 假如, 真假); read jià ('holiday / leave': 放假, 请假, 暑假).",
    ),
    "处": (
        ["place", "department", "to handle", "to get along"],
        "Read chù ('place / office / point': 到处, 好处); read chǔ ('handle / dwell / get along': 处理, 相处).",
    ),
    "参": (
        ["to participate", "to refer to", "ginseng"],
        "Read cān ('participate / consult': 参加, 参考); read shēn in 人参 ('ginseng').",
    ),
    "率": (
        ["rate", "ratio", "to lead", "frank"],
        "Read lǜ ('rate / ratio': 效率, 概率); read shuài ('lead / direct / frank': 坦率, 率领).",
    ),
    "降": (
        ["to fall", "to drop", "to lower", "to surrender"],
        "Read jiàng ('descend / drop / reduce': 降低, 下降, 降落); read xiáng ('surrender / subdue': 投降).",
    ),
    "弹": (
        ["bullet", "bomb", "to pluck", "elastic"],
        "Read tán ('pluck / play strings / bounce / elastic': 弹钢琴, 弹性); read dàn ('bullet / shell / bomb': 子弹, 炸弹).",
    ),
    "省": (
        ["province", "to save", "to reflect"],
        "Read shěng ('province / economize / omit': 节省, 广东省); read xǐng ('reflect / wake up': 反省).",
    ),
    "背": (
        ["back", "to recite", "to carry on one's back"],
        "Read bèi ('back / recite from memory / violate': 背景, 背诵); read bēi ('carry on the back / bear': 背包).",
    ),
    "露": (
        ["dew", "syrup", "to reveal", "to show"],
        "Read lù ('dew / expose / reveal' in formal words: 暴露, 露出); read lòu colloquially ('show / reveal': 露面, 露一手).",
    ),
    "尽": (
        ["to exhaust", "to the utmost", "all"],
        "Read jìn ('use up / exhaust / all': 尽力, 尽量); read jǐn ('to the greatest extent / despite': 尽管, 尽早).",
    ),
    "担": (
        ["to carry", "to undertake", "burden", "picul"],
        "Read dān ('shoulder / bear / worry': 担心, 担任); read dàn ('burden / carrying load': 负担, 扁担).",
    ),
    "称": (
        ["to call", "to weigh", "to praise", "to fit"],
        "Read chēng ('call / name / weigh / praise': 称呼, 称赞); read chèn ('fit / suit / balanced': 对称, 称职).",
    ),
    "和": (
        ["and", "with", "peace", "harmony"],
        "Primary reading hé ('and / with / gentle / peace': 和平, 温和). Also read huò ('mix') and hè ('harmonize in verse').",
    ),
    "系": (
        ["system", "department", "to relate", "to tie"],
        "Read xì ('system / academic department / relate': 关系, 联系, 系统); read jì ('tie / fasten': 系鞋带, 系安全带).",
    ),
    "兴": (
        ["prosper", "rise", "excited", "interest"],
        "Read xīng ('flourish / excited': 兴奋, 复兴); read xìng ('mood / interest': 高兴, 兴趣).",
    ),
}

# ---------------------------------------------------------------------------
# Noise & meta-tag patterns for systematic cleaning across ALL 14,092 entries
# ---------------------------------------------------------------------------
NOISY_DEF_RE = re.compile(
    r"(?:"
    r"^\(slang\)"
    r"|Shadowsocks|circumventing Internet censorship|sexual joke|sexual content"
    r"|Kangxi radical\b|radical \d+"
    r"|earthly branch:|heavenly stem:|terrestrial branch|celestial stem|compass point:"
    r"|of the 8 trigrams|of the eight trigrams|hexagram"
    r"|baron, the lowest of the five ranks"
    r"|small bundle of straw for silkworms"
    r"|state in the Zhou|Zhou dynasty|Han dynasty|Song dynasty|Tang dynasty|Ming dynasty|Qing dynasty|Warring States|Spring and Autumn"
    r"|\bcounty in\b|\bdistrict in\b|\bprefecture\b|\bcity in\b|\bsubdistrict in\b|\bmountain in\b|\briver in\b|\btown in\b"
    r"|^old name for\b|^ancient name for\b|^short name for\b|^abbr\. for\b.*(?:Province|Autonomous Region|Municipality|University|Republic)"
    r"|^also pr\.|^Taiwan pr\.|^also written\b|^same as\b|^used in transliteration|^used in\s+[\u4e00-\u9fff]|^used for\s+[\u4e00-\u9fff]"
    r"|^surname\s+[A-Z]|^Japanese variant|^erhua (?:form|variant) of|^variant of\b"
    r"|^see also\b|^see\s+[\u4e00-\u9fff]|^cf\.\s+[\u4e00-\u9fff]"
    r")",
    re.IGNORECASE,
)

# Glosses that are CC-CEDICT syntax/cross-reference notes rather than typable English meanings
NON_TYPABLE_GLOSS_RE = re.compile(
    r"^(?:\+|\.\.\.|…|opposite:|also called\b|as in\b|as opposed to\b|short name for\b|equivalent to\b|replaces\b|similar to\b|although\s+[\u4e00-\u9fff])",
    re.IGNORECASE,
)
CJK_RE = re.compile(r"[\u4e00-\u9fff]")

REGISTER_TAG_MAP = {
    "bound form": "Often used as a bound component in compound words.",
    "literary": "Literary / formal register.",
    "formal": "Formal register.",
    "coll.": "Colloquial / spoken usage.",
    "colloquial": "Colloquial / spoken usage.",
    "informal": "Informal / spoken usage.",
    "fig.": "Also used figuratively.",
    "figurative": "Also used figuratively.",
    "idiom": "Idiomatic expression (chengyu).",
    "archaic": "Archaic / classical usage.",
    "polite": "Polite / courteous usage.",
    "humble": "Humble / self-deprecating register.",
    "derog.": "Derogatory connotation.",
    "euphem.": "Euphemistic expression.",
    "honorific": "Honorific / respectful term.",
    "dialect": "Regional / dialectal usage.",
    "Taiwan": "Common in Taiwan usage.",
    "Hong Kong": "Common in Hong Kong usage.",
    "math.": "Mathematics term.",
    "med.": "Medical term.",
    "law": "Legal term.",
    "chem.": "Chemistry term.",
    "phys.": "Physics term.",
    "econ.": "Economics term.",
    "comp.": "Computing term.",
    "computing": "Computing term.",
    "mus.": "Music term.",
    "music": "Music term.",
    "mil.": "Military term.",
    "sport": "Sports term.",
    "sports": "Sports term.",
    "ling.": "Linguistics term.",
    "grammar": "Grammar term.",
    "botany": "Botanical term.",
    "zoology": "Zoological term.",
    "astron.": "Astronomy term.",
    "geol.": "Geology term.",
    "politics": "Political term.",
    "finance": "Financial term.",
    "Buddhism": "Buddhist term.",
    "Daoism": "Daoist term.",
    "TCM": "Traditional Chinese Medicine term.",
    "slang": "Colloquial slang.",
    "loanword": "Loanword.",
    "dated": "Dated usage.",
}

CLASSIFIER_RE = re.compile(r"^(?:classifier|measure word)\s+for\s+(.+)$", re.IGNORECASE)


def expand_shorthand(text: str) -> str:
    """Expand CC-CEDICT dictionary abbreviations into natural learner English."""
    text = re.sub(r"\bsth\b", "something", text)
    text = re.sub(r"\bsb's\b", "someone's", text)
    text = re.sub(r"\bsb\b", "someone", text)
    text = re.sub(r"\besp\.", "especially", text)
    text = re.sub(r"\busu\.", "usually", text)
    text = re.sub(r"\borig\.", "originally", text)
    text = re.sub(r"\blit\.", "literally", text)
    text = re.sub(r"\bfig\.", "figuratively", text)
    text = re.sub(r"\bcoll\.", "colloquially", text)
    text = re.sub(r"\bapprox\.", "approximately", text)
    text = re.sub(r"\babbr\.\s+for\b", "short for", text)
    text = re.sub(r"\babbr\.", "short for", text)
    text = re.sub(r"\bshort for\s+for\b", "short for", text)
    text = re.sub(r"\bpr\.", "pronounced", text)
    text = re.sub(r"\betc\b(?!\.)", "etc.", text)
    return " ".join(text.split()).strip()


def split_top_level_parens(text: str) -> list[tuple[bool, str]]:
    """
    Split text into segments of (is_paren, content) at balanced top-level parentheses,
    correctly preserving nested parens like '(used in 会水 (huì shuǐ))'.
    """
    parts: list[tuple[bool, str]] = []
    buf: list[str] = []
    depth = 0
    for ch in text:
        if ch == "(":
            if depth == 0:
                if buf:
                    parts.append((False, "".join(buf)))
                    buf = []
            else:
                buf.append(ch)
            depth += 1
        elif ch == ")":
            if depth > 0:
                depth -= 1
                if depth == 0:
                    parts.append((True, "".join(buf)))
                    buf = []
                else:
                    buf.append(ch)
            else:
                # Stray closing paren: drop it
                continue
        else:
            buf.append(ch)
    if buf:
        parts.append((depth > 0, "".join(buf)))
    return parts


def split_top_level_semicolons(text: str) -> list[str]:
    """Split text on ';' only at parenthesis depth 0."""
    out: list[str] = []
    buf: list[str] = []
    depth = 0
    for ch in text:
        if ch == "(":
            depth += 1
            buf.append(ch)
        elif ch == ")":
            depth = max(0, depth - 1)
            buf.append(ch)
        elif ch == ";" and depth == 0:
            seg = "".join(buf).strip()
            if seg:
                out.append(seg)
            buf = []
        else:
            buf.append(ch)
    seg = "".join(buf).strip()
    if seg:
        out.append(seg)
    return out


def clean_single_gloss(raw: str) -> tuple[str, list[str], list[str]]:
    """
    Clean a single atomic English gloss for typability using balanced-paren parsing.
    Returns (clean_gloss, register_notes, detail_notes).
    """
    s = raw.replace("\xa0", " ").strip()
    reg_notes: list[str] = []
    detail_notes: list[str] = []

    # Strip matching outer quotes around an entire gloss (e.g. '"please come in"')
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"' and s.count('"') == 2:
        s = s[1:-1].strip()

    # Parse balanced top-level parentheses
    segments = split_top_level_parens(s)

    # If the entire gloss is a single top-level parenthetical, unwrap it
    non_empty = [(is_p, txt.strip()) for is_p, txt in segments if txt.strip()]
    if len(non_empty) == 1 and non_empty[0][0]:
        s = expand_shorthand(non_empty[0][1])
        return s, reg_notes, detail_notes

    out_chunks: list[str] = []
    for idx, (is_p, content) in enumerate(segments):
        if not is_p:
            out_chunks.append(content)
            continue

        inner = content.strip()
        if not inner:
            continue
        inner_low = inner.lower()
        is_leading = all(prev_is_p or not c.strip() for prev_is_p, c in segments[:idx])

        # Register tags anywhere: move cleanly to register_notes
        if inner_low in REGISTER_TAG_MAP:
            reg_notes.append(REGISTER_TAG_MAP[inner_low])
            continue

        # Leading usage context tags like "(of a person)", "(used before ...)" -> detail_notes
        if is_leading:
            if inner_low.startswith(("of ", "used ", "for ", "in ", "after ", "before ", "with ", "following ", "often ", "usually ", "especially ")):
                detail_notes.append(expand_shorthand(inner))
            continue

        # Inline/trailing parentheticals: lift long/nested/CJK/dictionary-style notes to detail_notes
        if (
            len(inner) > 14
            or "(" in inner
            or CJK_RE.search(inner)
            or re.search(
                r"\b(?:etc|e\.g\.|i\.e\.|as in|cf\.|esp\.|usu\.|lit\.|fig\.|sth|sb|coll\.|formal|informal|literary|archaic|idiom|bound form|short for|abbr\.|used in|used mostly|Taiwan|mainland)\b",
                inner,
                re.I,
            )
        ):
            detail_notes.append(expand_shorthand(inner))
            continue

        if inner_low in ("sth", "sb", "oneself", "to...", "a...", "doing sth", "old", "classical", "euph.", "euphem."):
            if inner_low in ("euph.", "euphem."):
                reg_notes.append("Euphemistic expression.")
            elif inner_low in ("old", "classical"):
                reg_notes.append("Archaic / classical usage.")
            continue

        out_chunks.append(f" ({expand_shorthand(inner)})")

    s = "".join(out_chunks)

    # Clean dictionary placeholders & stray punctuation in the typable gloss
    s = re.sub(r"\s+\b(?:sth|sb)\b$", "", s)
    s = re.sub(r"\b(?:sth|sb)\b", lambda m: "something" if m.group(0) == "sth" else "someone", s)
    s = re.sub(r"\s+etc\.?$", "", s)
    s = expand_shorthand(s)
    # Strip trailing inline CJK cross-references like "rice noodles 河粉 (hé fěn)" or "guqin 古琴 (gǔ qín)"
    s = re.sub(r"\s+[\u4e00-\u9fff|]+(?:\s*\([^)]*\))?$", "", s)
    # Strip matching outer quotes again if exposed after removing parens
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"' and s.count('"') == 2:
        s = s[1:-1].strip()
    s = re.sub(r"\s*([,;:])\s*$", "", s)
    s = re.sub(r"^\s*[,;:]\s*", "", s)
    s = " ".join(s.split()).strip()

    # Handle classifier phrasing cleanly (short typable 'counter for ...')
    m_cl = CLASSIFIER_RE.match(s)
    if m_cl:
        scope = m_cl.group(1).strip()
        if len(scope) > 22:
            short_scope = scope.split(",")[0].split(" or ")[0].strip()
            detail_notes.append(f"Measure word for {scope}.")
            s = f"counter for {short_scope}"
        else:
            s = f"counter for {scope}"

    return s, reg_notes, detail_notes


def clean_vocab_definitions(
    vocab_id: str,
    term: str,
    raw_defs: list[str],
    pos: list[str],
) -> tuple[list[str], str | None]:
    """
    Produce WaniKani-style learner-friendly, typable `definitions` (1-4 short glosses)
    and an optional tutor `explanation` string for any vocab entry.
    """
    # Priority 1: Hand-curated tutor entry (with hard term-match guard against ID typos)
    if vocab_id in CURATED_VOCAB_TUTOR:
        expected_term, curated_defs, curated_expl = CURATED_VOCAB_TUTOR[vocab_id]
        if expected_term != term:
            raise ValueError(
                f"CURATED_VOCAB_TUTOR mismatch for {vocab_id}: expected {expected_term!r}, got {term!r}"
            )
        return curated_defs, curated_expl

    # Step 1: Filter out noisy/archaic/slang definitions when real ones exist
    filtered = [d for d in raw_defs if not NOISY_DEF_RE.search(d)]
    if not filtered:
        filtered = list(raw_defs)

    # Step 2: Split semicolon-lumped strings at top level (never inside parens!)
    atomic_raw: list[str] = []
    for d in filtered:
        for p in split_top_level_semicolons(d):
            if p and not NOISY_DEF_RE.search(p):
                atomic_raw.append(p)
    if not atomic_raw:
        atomic_raw = filtered

    # Step 3: Clean each gloss and collect register / usage notes
    cleaned_glosses: list[str] = []
    deferred_notes: list[str] = []
    seen_lower: set[str] = set()
    reg_notes: list[str] = []
    detail_notes: list[str] = []

    for raw in atomic_raw:
        g, rnotes, dnotes = clean_single_gloss(raw)
        for rn in rnotes:
            if rn not in reg_notes:
                reg_notes.append(rn)
        for dn in dnotes:
            if dn and dn not in detail_notes:
                detail_notes.append(dn)
        if not g:
            continue
        # Move non-typable CC-CEDICT formula/cross-reference fragments into notes rather than definitions
        if NON_TYPABLE_GLOSS_RE.match(g) or CJK_RE.search(g):
            if len(g) >= 5:
                deferred_notes.append(g)
            continue
        key = re.sub(r"^(?:to|a|an|the)\s+", "", g.lower()).strip()
        if key in seen_lower or g.lower() in seen_lower:
            continue
        seen_lower.add(key)
        seen_lower.add(g.lower())
        cleaned_glosses.append(g)

    if not cleaned_glosses:
        # Fallback: keep non-CJK cleaned versions or raw defs
        for d in deferred_notes:
            if d not in cleaned_glosses:
                cleaned_glosses.append(d)
        if not cleaned_glosses:
            cleaned_glosses = [expand_shorthand(d) for d in raw_defs[:3] if d.strip()]

    # Step 4: Cap primary typable definitions to at most 3-4 concise items (WaniKani style);
    # move overflow meanings cleanly into `explanation`!
    primary: list[str] = []
    overflow: list[str] = []

    # If the very first gloss is long (> 34 chars) and there's a crisp gloss after it,
    # promote the crisp anchor gloss to the front!
    if len(cleaned_glosses) >= 2 and len(cleaned_glosses[0]) > 34:
        short_idx = next((i for i, g in enumerate(cleaned_glosses) if len(g) <= 26), None)
        if short_idx is not None:
            cleaned_glosses.insert(0, cleaned_glosses.pop(short_idx))

    for g in cleaned_glosses:
        if len(primary) < 4 and (len(primary) == 0 or len(g) <= 38):
            primary.append(g)
        else:
            overflow.append(g)

    # Step 5: Assemble a concise, genuinely helpful `explanation` only when it adds value
    exp_parts: list[str] = []

    # Add up to 1 concise register note (skip generic 'bound component' on multi-char words)
    useful_regs = [
        rn for rn in reg_notes
        if not (len(term) > 1 and rn.startswith("Often used as a bound"))
    ]
    if useful_regs:
        exp_parts.append(useful_regs[0])

    # Add informative usage detail notes (deduplicated & trimmed)
    for dn in detail_notes[:2]:
        dn_clean = dn.strip().rstrip(".")
        if len(dn_clean) >= 6 and dn_clean.lower() not in " ".join(primary).lower():
            exp_parts.append(dn_clean[0].upper() + dn_clean[1:] + ".")

    # Add overflow secondary meanings with WaniKani-style callout when a word has many senses
    if overflow:
        extra_str = "; ".join(overflow[:4])
        if len(overflow) >= 3:
            exp_parts.append(
                f"Has many contextual uses best picked up through reading and listening; other common senses include: {extra_str}."
            )
        else:
            exp_parts.append(f"Also means: {extra_str}.")

    explanation = " ".join(exp_parts).strip() or None
    return primary, explanation


def clean_hanzi_meaning(
    ch: str,
    mmh_def: str,
    prons: list[dict[str, Any]],
) -> tuple[str, list[str], str | None, list[dict[str, Any]]]:
    """
    Clean a Hanzi entry's primary `meaning` string, typable `meanings` list,
    optional `explanation`, and cleaned `pronunciations` definitions.
    """
    # First clean every per-reading definition list inside `pronunciations`
    cleaned_prons: list[dict[str, Any]] = []
    for pr in prons:
        raw_d = pr.get("definitions", [])
        c_defs, _ = clean_vocab_definitions(f"hz:{ch}:{pr['numbered']}", ch, raw_d, [])
        cleaned_prons.append(
            {
                "pinyin": pr["pinyin"],
                "numbered": pr["numbered"],
                "definitions": c_defs[:5],
            }
        )

    # Priority 1: Hand-curated tutor entry
    if ch in CURATED_HANZI_TUTOR:
        meanings, explanation = CURATED_HANZI_TUTOR[ch]
        summary = "; ".join(meanings[:3])
        return summary, meanings, explanation, cleaned_prons

    # Otherwise clean Make Me a Hanzi + primary pronunciation definitions
    notes: list[str] = []
    candidates: list[str] = []
    seen: set[str] = set()

    def _add_cand(raw_text: str) -> None:
        for seg in split_top_level_semicolons(raw_text):
            for sub in re.split(r",(?![^()]*\))", seg):
                sub = sub.strip()
                if not sub:
                    continue
                if re.search(r"^(?:surname|Kangxi radical|radical \d+|used in transliteration|translit)", sub, re.I):
                    if "surname" in sub.lower():
                        notes.append("Also used as a surname.")
                    continue
                if NOISY_DEF_RE.search(sub) or NON_TYPABLE_GLOSS_RE.match(sub):
                    continue
                g, rnotes, dnotes = clean_single_gloss(sub)
                if not g or len(g) > 34 or CJK_RE.search(g) or NON_TYPABLE_GLOSS_RE.match(g):
                    continue
                k = re.sub(r"^(?:to|a|an|the)\s+", "", g.lower()).strip()
                if k not in seen:
                    seen.add(k)
                    candidates.append(g)

    if mmh_def:
        _add_cand(mmh_def)
    if cleaned_prons:
        for d in cleaned_prons[0]["definitions"]:
            _add_cand(d)

    # Fallback for pure surname or rare characters (e.g. 冯, 赵, 郭, 粤)
    if not candidates:
        if mmh_def:
            candidates = [
                clean_single_gloss(s.strip())[0]
                for s in re.split(r"[;,]", mmh_def)
                if s.strip()
            ][:3]
            candidates = [c for c in candidates if c]
        elif cleaned_prons and cleaned_prons[0]["definitions"]:
            candidates = cleaned_prons[0]["definitions"][:3]

    meanings = candidates[:4]
    overflow = candidates[4:8]
    summary = "; ".join(meanings[:3])

    exp_parts: list[str] = []
    if len(cleaned_prons) > 1:
        alt_bits = [
            f"{p['pinyin']} ({', '.join(p['definitions'][:2])})"
            for p in cleaned_prons[1:3]
            if p["definitions"]
        ]
        if alt_bits:
            exp_parts.append("Other readings: " + "; ".join(alt_bits) + ".")
    if overflow:
        exp_parts.append("Also means: " + "; ".join(overflow[:3]) + ".")
    for n in dict.fromkeys(notes):
        if n not in exp_parts:
            exp_parts.append(n)

    explanation = " ".join(exp_parts).strip() or None
    return summary, meanings, explanation, cleaned_prons

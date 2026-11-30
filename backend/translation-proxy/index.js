// Translation proxy: POST /translate with { q, target } -> { translated }
// Server-side Cloud Translation API call; key never shipped to clients.
//
// Also fronts the trained review-summary model. The app posts to /summarize
// here; this process decides whether the trained model answers or the built-in
// extractive summariser does, so the mobile client only ever knows one URL.
const express = require('express')
const { Translate } = require('@google-cloud/translate').v2

// Default the model service to localhost:8000 so a developer who started
// uvicorn gets the trained model without setting anything. Set QF_MODEL_URL=""
// explicitly to force the extractive path.
// 6 s is deliberate: the Flutter client gives the proxy 8 s in total, so the
// model must either answer or yield to the extractive summariser inside that
// budget. A model that is merely slow should still produce a summary.
const DEFAULT_MODEL_URL = process.env.QF_MODEL_URL === undefined
  ? 'http://127.0.0.1:8000'
  : process.env.QF_MODEL_URL

// The checkpoint accepts at most 512 tokens. Workers can have 100+ reviews, so
// send a bounded sample rather than letting the whole group be rejected.
const MODEL_REVIEW_LIMIT = 20
const MODEL_CHAR_LIMIT = 2000
const MODEL_REVIEW_CHAR_LIMIT = 800

function createApp({ translator, timeoutMs = 8000, modelClient, modelUrl = DEFAULT_MODEL_URL, modelTimeoutMs = 6000 } = {}) {
const app = express()
app.use(express.json({ limit: '1mb' }))
const translate = translator === undefined
  ? (process.env.GOOGLE_TRANSLATE_API_KEY ? new Translate({ key: process.env.GOOGLE_TRANSLATE_API_KEY }) : null)
  : translator
const timed = async (operation) => {
  let timer
  try { return await Promise.race([operation, new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Provider timeout'), { code: 'PROVIDER_TIMEOUT' })), timeoutMs) })]) }
  finally { if (timer) clearTimeout(timer) }
}
const validTarget = (target) => typeof target === 'string' && /^[A-Za-z][A-Za-z0-9-]{0,34}$/.test(target)
const providerError = (res, error) => res.status(error.code === 'PROVIDER_TIMEOUT' ? 504 : 502).json({ error: error.code === 'PROVIDER_TIMEOUT' ? 'Translation provider timed out' : 'Translation provider unavailable' })

// ------------------------------------------------- trained model (optional)
// A missing or failing model is not an error: the extractive summariser below
// still answers, which is what keeps the summary card populated offline.
const model = modelClient === undefined
  ? (modelUrl ? async (payload) => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), modelTimeoutMs)
      try {
        const response = await fetch(`${modelUrl.replace(/\/+$/, '')}/summarize`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload), signal: controller.signal,
        })
        return response.ok ? await response.json() : null
      } finally { clearTimeout(timer) }
    } : null)
  : modelClient

// The checkpoint's two headings hold quoted source passages, or the literal
// string "None" when nothing was selected confidently. Labelling them is what
// lets a reader tell praise from complaint without the app knowing the schema.
function headingsToParagraphs(payload) {
  if (!payload || typeof payload !== 'object') return []
  const heading = (value) => {
    const text = typeof value === 'string' ? value.trim() : ''
    return text && text.toLowerCase() !== 'none' ? text : ''
  }
  const good = heading(payload.advantages)
  const bad = heading(payload.disadvantages)
  const paragraphs = []
  if (good) paragraphs.push(`Praise: ${good}`)
  if (bad) paragraphs.push(`Complaints: ${bad}`)
  return paragraphs
}

app.get('/health', (_req, res) => res.json({ ok: true, model: Boolean(model) }))

// v2 returns [Language[], apiResponse], with {code, name}, NOT v3 languageCode.
// English display names are UI labels, not a forced review-translation target.
// Native names are merged from the admin catalog; do not falsely label an English
// provider display name as a native-language name.
app.get('/languages', async (_req, res) => {
  if (!translate) return res.status(503).json({ error: 'Translation provider not configured' })
  try {
    const [languages] = await timed(translate.getLanguages('en'))
    if (!Array.isArray(languages)) throw new Error('Invalid provider response')
    res.json(languages.filter((language) => language && typeof language.code === 'string').map((language) => ({
      code: language.code, nativeName: typeof language.nativeName === 'string' ? language.nativeName : '',
      englishName: typeof language.name === 'string' ? language.name : language.code,
    })))
  } catch (error) { providerError(res, error) }
})
app.post('/translate', async (req, res) => {
  const { q, target = 'en' } = req.body || {}
  if (typeof q !== 'string' || !q.trim() || q.length > 10000 || !validTarget(target)) return res.status(400).json({ error: 'Provide review text and a valid target language code' })
  if (!translate) return res.status(503).json({ error: 'Translation provider not configured' })
  try {
    const [translated] = await timed(translate.translate(q, target))
    if (typeof translated !== 'string') throw new Error('Invalid provider response')
    res.json({ translated })
  } catch (error) { providerError(res, error) }
})

// ========================================================= summarization
// POST /summarize with { workerName, reviews: [{text, lang, rating}], target,
//                       category? } -> { paragraphs: [..], method, count }
//
// Two tiers, in this order:
//
//   1. t5-evidence  the trained checkpoint (backend/model-service). It returns
//      up to two quoted passages per heading, which are labelled and, when the
//      reader is not reading English, translated. Used only when the request
//      carries a category, because the category is part of its prompt.
//   2. tf-idf-extractive  every review is brought into the target language
//      (neural MT when the key is configured), split into sentences, scored
//      with TF-IDF plus sentiment lexicons, and the top sentences emitted —
//      1 paragraph for <=4 reviews, 2 paragraphs for more.
//
// Tier 1 is skipped whenever it cannot answer: no category, no model service,
// a timeout, an over-length group, or "None" for both headings. The response
// is therefore never empty because of a model problem.

const STOP = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'of', 'and', 'or', 'to',
  'in', 'on', 'at', 'it', 'he', 'she', 'they', 'i', 'you', 'we', 'my',
  'your', 'for', 'with', 'this', 'that', 'now', 'very', 'but', 'not',
  'ہے', 'ہیں', 'تھا', 'ہو', 'اور', 'کی', 'کا', 'کے', 'کو', 'سے', 'پر', 'یہ', 'وہ', 'میں', 'اس',
  'le', 'la', 'les', 'est', 'et', 'de', 'des', 'un', 'une', 'il', 'elle',
  'très', 'dans', 'pour', 'par', 'a', 'au', 'aux', 'du', 'que',
  'है', 'हैं', 'था', 'और', 'का', 'की', 'के', 'को', 'से', 'पर', 'यह', 'वह', 'में', 'इस',
])
const RTL = new Set(['ur', 'ar', 'fa', 'ps', 'sd'])

function tokenize(text, lang) {
  const rtl = RTL.has(lang)
  let t = String(text).toLowerCase()
  t = t.replace(rtl ? /[،。؟?!،؛;.,:]/g : /[.,!?;:'’-]+/g, ' ')
  return t.split(/\s+/).filter((w) => w && !STOP.has(w))
}

const POS = {
  en: new Set(['good', 'great', 'excellent', 'fast', 'quickly', 'quick', 'professional', 'skilled', 'fair', 'recommended', 'satisfied', 'beautiful', 'quality', 'punctual', 'polite', 'friendly', 'careful', 'on', 'time', 'perfectly', 'neat', 'bright', 'fresh', 'thank', 'highly']),
  ur: new Set(['اچھا', 'اچھی', 'بہترین', 'بہت', 'مہارت', 'پیشہ', 'مناسب', 'تیزی', 'وقت', 'مطمئن', 'خوبصورت', 'معیاری', 'شکریہ', 'دوست', 'مؤدب', 'احتیاط', 'روشن', 'سبز', 'تازہ', 'زبردست', 'مؤثر', 'ہمواری']),
  fr: new Set(['bon', 'excellent', 'très', 'rapidement', 'ponctuel', 'soigneux', 'professionnel', 'habile', 'juste', 'raisonnable', 'recommandé', 'satisfait', 'magnifique', 'qualité', 'amical', 'poli', 'lumineux', 'vert', 'fraîche', 'merci', 'parfaitement']),
  hi: new Set(['अच्छा', 'अच्छी', 'उत्कृष्ट', 'बहुत', 'हुनरमंद', 'पेशेवर', 'उचित', 'तेज़ी', 'समय', 'संतुष्ट', 'खूबसूरत', 'गुणवत्ता', 'धन्यवाद', 'दोस्ताना', 'शिष्ट', 'सावधान', 'स्पष्ट', 'रोशन', 'हरा', 'ताज़ा', 'सुचारू']),
}
const NEG = {
  en: new Set(['late', 'delayed', 'delay', 'slow', 'slowly', 'expensive', 'poor', 'problem', 'issue', 'bad', 'broken', 'leak', 'leaked', 'refuse', 'refused']),
  ur: new Set(['دیر', 'مہنگا', 'مسئلہ', 'آہستہ', 'بری', 'خراب']),
  fr: new Set(['retard', 'tardif', 'cher', 'mauvais', 'lent', 'problème']),
  hi: new Set(['देर', 'महँगा', 'समस्या', 'धीरे', 'बुरा', 'खराब']),
}
const LEAD = {
  en: (name, avg, n) => `Overall, customers rate ${name} ${avg}/5 across ${n} reviews.`,
  ur: (name, avg, n) => `کل طور پر، گاہکوں نے ${name} کو ${n} جائزوں میں ${avg}/5 درجہ دیا ہے۔`,
  fr: (name, avg, n) => `Dans l’ensemble, les clients notent ${name} ${avg}/5 sur ${n} avis.`,
  hi: (name, avg, n) => `सामान्य रूप से, ग्राहकों ने ${n} समीक्षाओं में ${name} को ${avg}/5 रेट किया है।`,
}

function summarizeReviews({ workerName, texts, target }) {
  const n = texts.length
  if (n === 0) return { paragraphs: [], method: 'tf-idf-extractive', count: 0 }
  const avg = (texts.reduce((s, r) => s + (r.rating || 5), 0) / n).toFixed(1)
  const lead = (LEAD[target] || LEAD.en)(workerName, avg, n)

  const sentences = []
  for (const t of texts) {
    for (const s of t.text.split(/(?<=[।.!؟?])/).map((x) => x.trim()).filter((x) => x.length > 2)) {
      sentences.push({ s, rating: t.rating })
    }
  }
  const docs = sentences.map((x) => tokenize(x.s, target))
  const df = {}
  for (const d of docs) for (const w of new Set(d)) df[w] = (df[w] || 0) + 1
  const N = docs.length
  const scoreDoc = (d) => {
    const tf = {}
    for (const w of d) tf[w] = (tf[w] || 0) + 1
    let score = 0
    for (const w of new Set(d)) score += tf[w] * Math.log(1 + N / (df[w] || 1))
    return score / Math.sqrt(d.length || 1)
  }
  const scored = sentences.map((x, i) => ({ ...x, score: scoreDoc(docs[i]), i }))
  const lex = POS[target] || POS.en
  const negLex = NEG[target] || NEG.en
  const isNeg = (s) => tokenize(s, target).some((w) => negLex.has(w))
  const isPos = (s) => tokenize(s, target).some((w) => lex.has(w))

  const twoParas = n > 4
  const picked = new Set()
  const pick = (pred, k) => {
    const cands = scored.filter((x) => !picked.has(x.i) && (!pred || pred(x)))
    cands.sort((a, b) => b.score - a.score)
    const take = cands.slice(0, k)
    take.forEach((x) => picked.add(x.i))
    return take
  }

  const p1count = twoParas ? 3 : 2
  let p1 = pick((x) => isPos(x.s) || !isNeg(x.s), p1count)
  if (p1.length < p1count) p1 = p1.concat(pick(null, p1count - p1.length))
  p1.sort((a, b) => a.i - b.i)

  let p2 = []
  if (twoParas) {
    p2 = pick(isNeg, 2)
    if (p2.length < 2) p2 = p2.concat(pick(null, 2 - p2.length))
    p2.sort((a, b) => a.i - b.i)
  }

  const join = (arr) => arr.map((x) => x.s).join(' ')
  const paragraphs = [lead + ' ' + join(p1)]
  if (twoParas) paragraphs.push(join(p2))
  return { paragraphs, method: 'tf-idf-extractive', count: n }
}

// Bring every review into `lang`, keeping its rating. Reviews already in that
// language pass through untouched; without a translator, reviews in another
// language are kept only when none match, which is the pre-existing behaviour.
const toLanguage = async (reviews, lang) => {
  if (!translate) {
    const matching = reviews.filter((r) => r.lang === lang)
    return matching.length ? matching : reviews
  }
  return timed(Promise.all(
    reviews.map(async (r) => {
      if (r.lang === lang) return { text: r.text, rating: r.rating }
      try {
        const [t] = await translate.translate(r.text, lang)
        return { text: t, rating: r.rating }
      } catch {
        return { text: r.text, rating: r.rating }
      }
    }),
  ))
}

function modelSample(reviews) {
  const selected = []
  let characters = 0
  for (const review of reviews) {
    if (selected.length >= MODEL_REVIEW_LIMIT) break
    const text = review.text.trim()
    if (!text || text.length > MODEL_REVIEW_CHAR_LIMIT) continue
    if (characters + text.length > MODEL_CHAR_LIMIT) break
    selected.push({ ...review, text })
    characters += text.length
  }
  return selected
}

app.post('/summarize', async (req, res) => {
  const { workerName, reviews, target = 'en', category } = req.body || {}
  if (!Array.isArray(reviews) || reviews.length === 0 || reviews.length > 500 || !validTarget(target) || reviews.some((review) => !review || typeof review.text !== 'string' || !review.text.trim() || review.text.length > 10000 || typeof review.rating !== 'number' || !Number.isFinite(review.rating) || review.rating < 1 || review.rating > 5)) {
    return res.status(400).json({ error: 'Missing "reviews" array' })
  }
  if (category !== undefined && (typeof category !== 'string' || category.length > 100)) {
    return res.status(400).json({ error: '"category" must be a short string' })
  }
  try {
    // 1. Trained model, when configured and the request names a category.
    //    The checkpoint is English-only, so it needs English input and an
    //    English (or translatable) output; otherwise the extractive path is
    //    the better answer and we fall through to it. Without a translator,
    //    use the English subset so a multilingual worker can still reach it.
    const candidates = translate ? reviews : reviews.filter((r) => r.lang === 'en')
    const sample = modelSample(candidates)
    const canUseModel = Boolean(model) && typeof category === 'string' && category.trim().length > 0
      && sample.length > 0 && (target === 'en' || Boolean(translate))
    if (canUseModel) {
      const english = await toLanguage(sample, 'en')
      try {
        const payload = await model({ category: category.trim(), reviews: english.map((r) => r.text) })
        const paragraphs = headingsToParagraphs(payload)
        if (paragraphs.length) {
          const localized = target === 'en' ? paragraphs : await timed(Promise.all(paragraphs.map(async (p) => {
            try { const [t] = await translate.translate(p, target); return t } catch { return p }
          })))
          return res.json({ paragraphs: localized, method: 't5-evidence', count: reviews.length })
        }
      } catch {
        // Model unreachable, timed out, or refused the group: use the fallback.
      }
    }
    // 2. Extractive fallback: TF-IDF over sentences in the target language.
    res.json(summarizeReviews({ workerName: workerName || 'the worker', texts: await toLanguage(reviews, target), target }))
  } catch (err) {
    providerError(res, err)
  }
})

app.use((error, _req, res, _next) => {
  res.status(error.type === 'entity.too.large' ? 413 : 400).json({ error: 'Invalid or excessive JSON request body' })
})
return app
}

if (require.main === module) {
  const port = Number(process.env.PORT || 8080)
  createApp().listen(port, '0.0.0.0', () => console.log(`Translation proxy listening on :${port}`))
}
module.exports = { createApp }

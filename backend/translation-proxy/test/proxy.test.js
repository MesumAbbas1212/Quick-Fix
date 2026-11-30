'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const { createApp } = require('../index')

async function request(options, callback) {
  const server = http.createServer(createApp(options))
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  try { await callback(origin) }
  finally { await new Promise(resolve => { server.close(resolve); server.closeAllConnections() }) }
}
const post = (origin, route, body) => fetch(`${origin}${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

test('Cloud Translation v2 language tuple is unwrapped into a dynamic catalog', async () => {
  await request({ translator: { getLanguages: async target => { assert.equal(target, 'en'); return [[{ code: 'ur', name: 'Urdu' }, { code: 'novel', name: 'Backend-added language' }], {}] } } }, async origin => {
    const response = await fetch(`${origin}/languages`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), [{ code: 'ur', nativeName: '', englishName: 'Urdu' }, { code: 'novel', nativeName: '', englishName: 'Backend-added language' }])
  })
})
test('ASCII text reaches ML with the user-supplied target, not a fixed English/dictionary shortcut', async () => {
  await request({ translator: { translate: async (text, target) => { assert.equal(text, 'Great work'); assert.equal(target, 'ur'); return ['بہت اچھا کام', {}] } } }, async origin => {
    const response = await post(origin, '/translate', { q: 'Great work', target: 'ur' })
    assert.equal(response.status, 200); assert.deepEqual(await response.json(), { translated: 'بہت اچھا کام' })
  })
})
test('unconfigured provider fails explicitly without invented translations/languages', async () => {
  await request({ translator: null }, async origin => {
    assert.equal((await fetch(`${origin}/languages`)).status, 503)
    assert.equal((await post(origin, '/translate', { q: 'Great work', target: 'ur' })).status, 503)
  })
})
test('hung ML provider cannot hold an HTTP response indefinitely', async () => {
  await request({ translator: { translate: () => new Promise(() => {}) }, timeoutMs: 25 }, async origin => {
    const response = await post(origin, '/translate', { q: 'Great work', target: 'ur' })
    assert.equal(response.status, 504); assert.match((await response.json()).error, /timed out/)
  })
})
test('invalid input is rejected and raw provider errors/secrets are not returned', async () => {
  let calls = 0
  await request({ translator: { translate: async () => { calls++; throw new Error('private-provider-token-DO-NOT-LEAK') } } }, async origin => {
    assert.equal((await post(origin, '/translate', { q: '', target: 'ur' })).status, 400)
    assert.equal(calls, 0)
    const response = await post(origin, '/translate', { q: 'Great work', target: 'ur' })
    assert.equal(response.status, 502); assert.doesNotMatch(await response.text(), /DO-NOT-LEAK/)
  })
})
test('extractive summary contract remains one paragraph through four reviews, two above four', async () => {
  await request({ translator: null }, async origin => {
    const reviews = Array.from({ length: 5 }, (_, index) => ({ text: `Good careful work number ${index}. The job was completed professionally.`, lang: 'en', rating: 5 }))
    const small = await (await post(origin, '/summarize', { workerName: 'Demo', target: 'en', reviews: reviews.slice(0, 4) })).json()
    const large = await (await post(origin, '/summarize', { workerName: 'Demo', target: 'en', reviews })).json()
    assert.equal(small.paragraphs.length, 1); assert.equal(large.paragraphs.length, 2); assert.equal(large.method, 'tf-idf-extractive')
  })
})
test('summary translation uses the requested target and times out instead of hanging', async () => {
  let targetSeen
  await request({ translator: { translate: (_text, target) => { targetSeen = target; return new Promise(() => {}) } }, timeoutMs: 25 }, async origin => {
    const response = await post(origin, '/summarize', { workerName: 'Demo', target: 'novel', reviews: [{ text: 'Genuine original review', lang: 'und', rating: 5 }] })
    assert.equal(response.status, 504); assert.equal(targetSeen, 'novel')
  })
})

// ---------------------------------------------------------- trained model
const englishReviews = [
  { text: 'The plumber arrived on time and fixed the leak.', lang: 'en', rating: 5 },
  { text: 'The office never called me back.', lang: 'en', rating: 2 },
]

test('the trained model answers when the request carries a category', async () => {
  let seen
  const modelClient = async (payload) => {
    seen = payload
    return { advantages: '“The plumber arrived on time and fixed the leak.”', disadvantages: '“The office never called me back.”' }
  }
  await request({ translator: null, modelClient }, async origin => {
    const body = await (await post(origin, '/summarize', { workerName: 'Demo', target: 'en', category: 'Plumbing', reviews: englishReviews })).json()
    assert.equal(body.method, 't5-evidence')
    assert.equal(body.count, 2)
    assert.deepEqual(seen, { category: 'Plumbing', reviews: englishReviews.map(r => r.text) })
    assert.equal(body.paragraphs.length, 2)
    assert.match(body.paragraphs[0], /^Praise: “The plumber/)
    assert.match(body.paragraphs[1], /^Complaints: “The office/)
  })
})

test('"None" for both headings is treated as no answer and the extractive path runs', async () => {
  const modelClient = async () => ({ advantages: 'None', disadvantages: 'None' })
  await request({ translator: null, modelClient }, async origin => {
    const body = await (await post(origin, '/summarize', { workerName: 'Demo', target: 'en', category: 'Plumbing', reviews: englishReviews })).json()
    assert.equal(body.method, 'tf-idf-extractive')
    assert.ok(body.paragraphs.length >= 1)
  })
})

test('a model service that throws degrades to the extractive summary instead of failing', async () => {
  const modelClient = async () => { throw new Error('connect ECONNREFUSED') }
  await request({ translator: null, modelClient }, async origin => {
    const response = await post(origin, '/summarize', { workerName: 'Demo', target: 'en', category: 'Plumbing', reviews: englishReviews })
    assert.equal(response.status, 200)
    assert.equal((await response.json()).method, 'tf-idf-extractive')
  })
})

test('without a category the model is never consulted', async () => {
  let calls = 0
  const modelClient = async () => { calls += 1; return { advantages: 'x', disadvantages: 'y' } }
  await request({ translator: null, modelClient }, async origin => {
    await post(origin, '/summarize', { workerName: 'Demo', target: 'en', reviews: englishReviews })
    assert.equal(calls, 0)
  })
})

test('a non-English reader gets the headings translated back, after reviews reach the model in English', async () => {
  const seen = []
  const modelClient = async (payload) => {
    seen.push(...payload.reviews)
    return { advantages: '“Fixed the leak.”', disadvantages: 'None' }
  }
  const translator = { translate: async (text, target) => [target === 'en' ? `EN:${text}` : `TGT:${text}`, {}] }
  await request({ translator, modelClient }, async origin => {
    const body = await (await post(origin, '/summarize', {
      workerName: 'Demo', target: 'ur', category: 'Plumbing',
      reviews: [{ text: 'نل ٹھیک کر دیا', lang: 'ur', rating: 5 }],
    })).json()
    assert.deepEqual(seen, ['EN:نل ٹھیک کر دیا'])
    assert.equal(body.method, 't5-evidence')
    assert.deepEqual(body.paragraphs, ['TGT:Praise: “Fixed the leak.”'])
  })
})

test('the model is skipped when its English-only input cannot be produced', async () => {
  let calls = 0
  const modelClient = async () => { calls += 1; return { advantages: 'a', disadvantages: 'b' } }
  // No translator, Urdu review, English target: the checkpoint would be fed Urdu.
  await request({ translator: null, modelClient }, async origin => {
    const body = await (await post(origin, '/summarize', {
      workerName: 'Demo', target: 'en', category: 'Plumbing',
      reviews: [{ text: 'نل ٹھیک کر دیا', lang: 'ur', rating: 5 }],
    })).json()
    assert.equal(calls, 0)
    assert.equal(body.method, 'tf-idf-extractive')
  })
})

test('a large worker history is sampled down to the model limit', async () => {
  let seen
  const modelClient = async (payload) => {
    seen = payload
    return { advantages: '"Great work."', disadvantages: 'None' }
  }
  await request({ translator: null, modelClient }, async origin => {
    const reviews = Array.from({ length: 120 }, (_, index) => ({
      text: `Great work number ${index}.`, lang: 'en', rating: 5,
    }))
    const body = await (await post(origin, '/summarize', {
      workerName: 'Demo', target: 'en', category: 'Plumbing', reviews,
    })).json()
    assert.equal(body.method, 't5-evidence')
    assert.equal(body.count, 120)
    assert.equal(seen.reviews.length, 20)
  })
})

test('without a translator, the model receives the English subset of a multilingual history', async () => {
  let seen
  const modelClient = async (payload) => {
    seen = payload
    return { advantages: '"Great work."', disadvantages: 'None' }
  }
  await request({ translator: null, modelClient }, async origin => {
    const reviews = [
      ...Array.from({ length: 90 }, (_, index) => ({ text: `Urdu review ${index}.`, lang: 'ur', rating: 5 })),
      ...Array.from({ length: 10 }, (_, index) => ({ text: `English review ${index}.`, lang: 'en', rating: 5 })),
    ]
    const body = await (await post(origin, '/summarize', {
      workerName: 'Demo', target: 'en', category: 'Plumbing', reviews,
    })).json()
    assert.equal(body.method, 't5-evidence')
    assert.equal(body.count, 100)
    assert.ok(seen.reviews.length > 0 && seen.reviews.length <= 20)
    assert.ok(seen.reviews.every(text => text.startsWith('English review')))
  })
})

test('a non-string category is rejected rather than passed to the model', async () => {
  await request({ translator: null, modelClient: async () => ({ advantages: 'a', disadvantages: 'b' }) }, async origin => {
    const response = await post(origin, '/summarize', { workerName: 'Demo', target: 'en', category: 42, reviews: englishReviews })
    assert.equal(response.status, 400)
  })
})

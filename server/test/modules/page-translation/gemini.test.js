/** @jest-environment node */

const { configuration, translate } = require('../../../modules/page-translation/gemini')
const { runInThisContext } = require('vm')
const fs = require('fs')
const path = require('path')
const yaml = require('js-yaml')
const { parseConfigValue } = require('../../../helpers/config')

beforeAll(() => {
  // This Jest version predates Node's fetch globals.
  global.AbortSignal = runInThisContext('AbortSignal')
})

const segments = [{ id: 1, text: 'Bonjour' }]
const options = { source: 'fr', target: 'en', apiKey: 'test-key', model: 'example-flash', wait: () => Promise.resolve() }

describe('Gemini settings from config.yml', () => {
  const env = process.env

  beforeEach(() => {
    process.env = { ...env, GEMINI_API_KEY: 'env-key', GEMINI_MODEL: 'env-model' }
  })

  afterEach(() => {
    process.env = env
    delete global.WIKI
  })

  function loadSample() {
    const template = fs.readFileSync(path.join(__dirname, '../../../../config.sample.yml'), 'utf8')
    global.WIKI = { config: yaml.safeLoad(parseConfigValue(template)) }
  }

  test('local YAML settings take effect even when other values exist in the environment', () => {
    global.WIKI = { config: { gemini: { apiKey: ' local-key ', model: ' local-model ' } } }
    expect(configuration()).toEqual({ apiKey: 'local-key', model: 'local-model' })
  })

  test('an older config without a gemini section leaves translation disabled', () => {
    global.WIKI = { config: {} }
    expect(configuration()).toBeNull()
  })

  test('the sample resolves both environment references', () => {
    loadSample()
    expect(configuration()).toEqual({ apiKey: 'env-key', model: 'env-model' })
  })

  test.each(['GEMINI_API_KEY', 'GEMINI_MODEL'])('the sample disables translation when %s is missing', key => {
    delete process.env[key]
    loadSample()
    expect(configuration()).toBeNull()
  })
})

function success(items = [{ id: 1, text: 'Hello' }]) {
  return { ok: true, json: async () => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(items) }] } }] }) }
}

test('Gemini gets a keyed structured request and retries rate limits', async () => {
  const responses = [{ ok: false, status: 429 }, success()]
  const fetch = jest.fn(async (url, request) => {
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/example-flash:generateContent')
    expect(request.headers['x-goog-api-key']).toBe('test-key')
    const body = JSON.parse(request.body)
    expect(body.generationConfig.responseMimeType).toBe('application/json')
    expect(JSON.parse(body.contents[0].parts[0].text).segments).toEqual(segments)
    return responses.shift()
  })

  await expect(translate(segments, { ...options, fetch })).resolves.toEqual([{ id: 1, text: 'Hello' }])
  expect(fetch).toHaveBeenCalledTimes(2)
})

test('incomplete provider output fails without persisting a response', async () => {
  const fetch = jest.fn(async () => ({ ok: true, json: async () => ({ candidates: [{ finishReason: 'MAX_TOKENS' }] }) }))
  await expect(translate(segments, { ...options, fetch })).rejects.toThrow(/incomplete/i)
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('invalid credentials are reported without echoing the response body', async () => {
  const fetch = jest.fn(async () => ({ ok: false, status: 403 }))
  await expect(translate(segments, { ...options, fetch })).rejects.toThrow('Gemini rejected the configured API key.')
  expect(fetch).toHaveBeenCalledTimes(1)
})

test('connection failures stop after the retry limit', async () => {
  const fetch = jest.fn(async () => {
    throw new Error('connection timed out')
  })
  await expect(translate(segments, { ...options, fetch })).rejects.toThrow(/timed out/i)
  expect(fetch).toHaveBeenCalledTimes(3)
})

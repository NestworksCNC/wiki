/** @jest-environment node */
const express = require('express')
const http = require('http')
const installSupport = require('../../core/support')

let gateway
let wiki
let received
let finishStream

function listen (app) {
  return new Promise(resolve => {
    const server = http.createServer(app).listen(0, '127.0.0.1', () => resolve(server))
  })
}

function request (path, method = 'GET', body = '', onChunk) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: wiki.address().port,
      path,
      method,
      headers: {
        'content-type': 'application/json',
        'if-none-match': method === 'PUT' ? '*' : '"previous"',
        cookie: 'jwt=wiki',
        authorization: 'Bearer community',
        'x-chat-session': 'guest',
        'last-event-id': 'last',
        'accept-language': 'zh-CN'
      }
    }, res => {
      let data = ''
      res.setEncoding('utf8')
      res.on('data', chunk => {
        data += chunk
        if (onChunk) onChunk(chunk)
      })
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, data }))
      res.on('error', reject)
    })
    req.on('error', reject)
    req.end(body)
  })
}

beforeAll(async () => {
  gateway = await listen((req, res) => {
    let body = ''
    req.on('data', chunk => { body += chunk })
    req.on('end', () => {
      received = { headers: req.headers, path: req.url, body }
      res.setHeader('Set-Cookie', 'jwt=upstream')
      if (req.url === '/api/chat/events') {
        res.setHeader('Content-Type', 'text/event-stream')
        finishStream = () => res.end('data: done\n\n')
        res.write('data: ready\n\n')
      } else if (req.url === '/api/chat/handoff') {
        res.writeHead(401, { 'WWW-Authenticate': 'Bearer' })
        res.end('{"detail":"Visitor login required"}')
      } else if (req.url === '/api/chat/languages') {
        res.writeHead(302, { Location: '/login' })
        res.end()
      } else {
        res.setHeader('X-Chat-Version', '13')
        res.end('{}')
      }
    })
  })
  const origin = 'http://127.0.0.1:' + gateway.address().port
  const app = express()
  installSupport(app, { WIKI_SUPPORT_ORIGIN: origin, WIKI_AUTH_ORIGIN: origin })
  app.use((req, res) => res.end('wiki'))
  wiki = await listen(app)
})

afterAll(() => {
  wiki.close()
  gateway.close()
})

beforeEach(() => { received = null })

test('forwards only the visitor session and community credentials, never Wiki cookies', async () => {
  const result = await request('/api/chat/state?after_seq=5')
  expect(received.path).toBe('/api/chat/state?after_seq=5')
  expect(received.headers).toMatchObject({ 'x-chat-session': 'guest', authorization: 'Bearer community' })
  expect(received.headers.cookie).toBeUndefined()
  expect(result.headers['set-cookie']).toBeUndefined()
  expect(result.headers['x-chat-version']).toBe('13')
  const handoff = await request('/api/chat/handoff', 'POST', '{}')
  expect(handoff.status).toBe(401)
  expect(handoff.headers['www-authenticate']).toBe('Bearer')
})

test('streams SSE without waiting for the entire upstream response', async () => {
  const result = await request('/api/chat/events', 'GET', '', chunk => {
    if (chunk.includes('ready')) finishStream()
  })
  expect(received.headers['last-event-id']).toBe('last')
  expect(result.headers['x-accel-buffering']).toBe('no')
  expect(result.data).toBe('data: ready\n\ndata: done\n\n')
})

test('does not send existing tokens when signing in or uploading a signed file', async () => {
  await request('/api/auth/login', 'POST', '{"email":"visitor@example.test"}')
  expect(received.body).toBe('{"email":"visitor@example.test"}')
  expect(received.headers['accept-language']).toBe('zh-CN')
  for (const name of ['cookie', 'authorization', 'x-chat-session']) {
    expect(received.headers[name]).toBeUndefined()
  }
  const path = '/storage/support/test/file?signature=abc%2B1'
  await request(path, 'PUT', 'test')
  expect(received.path).toBe(path)
  expect(received.headers['if-none-match']).toBe('*')
  expect(received.headers.authorization).toBeUndefined()
  expect(received.headers.cookie).toBeUndefined()
})

test('limits the proxy to the required routes and preserves Wiki authentication', async () => {
  expect((await request('/login')).data).toBe('wiki')
  expect((await request('/a')).data).toBe('wiki')
  expect((await request('/api/auth/admin')).status).toBe(404)
  expect((await request('/api/chat/session')).status).toBe(404)
  expect((await request('/storage/support/../private?key=x')).status).toBe(400)
  const callback = await request('/auth/callback?access_token=test')
  expect(callback.headers['referrer-policy']).toBe('no-referrer')
  expect(callback.data).toContain('/_assets/js/support-callback.js')
  expect(callback.data).not.toContain('access_token')
  expect(received).toBeNull()
  expect((await request('/api/chat/languages')).status).toBe(502)
})

const http = require('http')
const https = require('https')
const express = require('express')

const methods = {
  GET: /^\/api\/(?:chat\/(?:channel|languages|suggestions|events|state)|auth\/(?:register\/check-email|oauth\/(?:google|facebook)\/url))$/,
  POST: /^\/api\/(?:chat\/(?:session(?:\/switch)?|messages|feedback|presence|handoff(?:\/(?:continue|cancel))?|attachments\/(?:uploads|complete|downloads))|auth\/(?:login|register(?:\/send-code)?|refresh))$/
}

function pick (headers, names) {
  const result = {}
  for (const name of names) {
    if (headers[name] !== undefined) result[name] = headers[name]
  }
  return result
}

// 在 Wiki 的会话、JSON 解析、文档语言重定向之前转发。使用固定上游，不接受客户端指定目标。
function forward (req, res, target, chat, file) {
  const headers = pick(req.headers, ['accept', 'content-type', 'content-length'])
  if (chat) {
    Object.assign(headers, pick(req.headers, ['x-chat-session', 'authorization', 'last-event-id']))
  } else if (file) {
    Object.assign(headers, pick(req.headers, ['if-none-match']))
  } else {
    Object.assign(headers, pick(req.headers, ['accept-language']))
  }
  const transport = target.protocol === 'https:' ? https : http
  const stream = req.path === '/api/chat/events'
  res.set('Cache-Control', 'no-store, no-transform')
  if (stream) res.set('X-Accel-Buffering', 'no')

  const failed = () => {
    if (res.destroyed || res.writableEnded) return
    if (res.headersSent) res.destroy()
    else res.status(502).json({ detail: 'Community service unavailable' })
  }
  const upstream = transport.request(target, { method: req.method, path: req.url, headers }, response => {
    const type = response.headers['content-type'] || ''
    if ((response.statusCode >= 300 && response.statusCode < 400) ||
      (!file && type.includes('text/html'))) {
      response.resume()
      failed()
      return
    }
    res.status(response.statusCode)
    res.set(pick(response.headers, [
      'content-type', 'content-length', 'www-authenticate', 'retry-after',
      'x-chat-version', 'x-chat-generation'
    ]))
    if (file) {
      res.set('Content-Disposition', 'attachment')
      res.set('X-Content-Type-Options', 'nosniff')
    }
    if (stream) res.flushHeaders()
    response.on('error', failed)
    response.pipe(res)
  })
  upstream.setTimeout(stream || file ? 120000 : 30000, () => upstream.destroy(new Error('Timeout')))
  upstream.on('error', failed)
  res.on('close', () => upstream.destroy())
  req.pipe(upstream)
}

function origin (value) {
  const url = new URL(value)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Expected a community HTTP(S) origin')
  }
  return url
}

module.exports = function installSupport (app, env = process.env) {
  const site = origin(env.WIKI_COMMUNITY_ORIGIN || 'https://www.worksbase.com')
  const community = global.DEV ? 'http://127.0.0.1:8003' : site.origin
  const chat = origin(env.WIKI_SUPPORT_ORIGIN || community)
  const auth = origin(env.WIKI_AUTH_ORIGIN || community)
  app.locals.supportSite = site.origin
  app.locals.supportTurnstile = env.WIKI_TURNSTILE_SITE_KEY || ''
  app.locals.supportFeatures = env.WIKI_COMMUNITY_FEATURES || (global.DEV ? 'full' : 'public')

  const router = express.Router()
  // 回调页不装载 Wiki 布局或分析脚本，不将登录信息带入 Wiki 文档 URL。
  router.get('/auth/callback', (req, res) => {
    res.set({
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer'
    }).send('<!doctype html><meta charset="utf-8"><title>Worksbase</title><script src="/_assets/js/support-callback.js"></script>')
  })
  router.use((req, res, next) => {
    const file = req.path.startsWith('/storage/support/')
    const isChat = req.path.startsWith('/api/chat/')
    if (!file && !isChat && !req.path.startsWith('/api/auth/')) return next()
    if (file) {
      if (!['PUT', 'GET'].includes(req.method) || !req.url.includes('?') ||
        !/^\/storage\/support\/[\w./-]+$/.test(req.path) || req.path.includes('..')) return res.sendStatus(400)
    } else if (!methods[req.method] || !methods[req.method].test(req.path)) {
      return res.sendStatus(404)
    }
    forward(req, res, isChat || file ? chat : auth, isChat, file)
  })
  app.use(router)
}

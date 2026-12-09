const cheerio = require('cheerio')
const { URL } = require('url')
const pageHelper = require('../../helpers/page')
const { isVisible, fingerprint } = require('./page-state')

/* global WIKI */

function resolveSource(href, page, sourceLocale, absoluteLinks) {
  if (!href || href.startsWith('#') || href.startsWith('//') || /^(?!https?:)[a-z][a-z\d+.-]*:/i.test(href)) {
    return null
  }
  try {
    const host = /^https?:\/\/.+/.test(WIKI.config.host) ? new URL(WIKI.config.host).origin : 'https://wiki.invalid'
    const directory = absoluteLinks || page.path === 'home' ? '/' : '/' + page.path + '/'
    const url = new URL(href, host + directory)
    if (url.origin !== host || (host === 'https://wiki.invalid' && /^https?:/i.test(href)) ||
      /^\/[a-z](?:\/|$)/i.test(url.pathname) || url.pathname.includes('.')) {
      return null
    }
    const parsed = pageHelper.parsePath(url.pathname)
    if (parsed.explicitLocale && parsed.locale.toLowerCase() !== sourceLocale.toLowerCase()) {
      return null
    }
    const path = parsed.path || 'home'
    if (!pageHelper.isReservedPath(path)) {
      return { path, suffix: url.search + url.hash, fragment: decodeURIComponent(url.hash.slice(1)), explicit: parsed.explicitLocale }
    }
  } catch (err) {
    return null
  }
  return null
}

function hasFragment(page, fragment, fragmentIds) {
  if (!fragment) {
    return true
  }
  if (!fragmentIds.has(page.id)) {
    const $ = cheerio.load(page.render || '', {}, false)
    const anchors = $('[id],a[name]').toArray().flatMap(node => [$(node).attr('id'), $(node).attr('name')])
    fragmentIds.set(page.id, new Set(anchors))
  }
  return fragmentIds.get(page.id).has(fragment)
}

async function localizeLinks($, page, config) {
  const links = new Map()
  const db = WIKI.models.knex
  const binding = await db('pageTranslations').where({ targetPageId: page.id, targetLocale: page.localeCode }).first()
  if (!binding) {
    return { links, anchors: [] }
  }
  const anchors = binding.targetFingerprint === fingerprint(page) ? JSON.parse(binding.sourceAnchors) : []
  const candidates = new Map()
  $('a[href]').each((_, node) => {
    const candidate = resolveSource($(node).attr('href'), page, binding.sourceLocale, config.absoluteLinks)
    if (candidate) {
      candidates.set(node, candidate)
    }
  })
  const paths = Array.from(new Set(Array.from(candidates.values(), candidate => candidate.path)))
  const known = new Map()
  const visible = new Map()
  const fragmentIds = new Map()
  for (let index = 0; index < paths.length; index += 100) {
    const filter = paths.slice(index, index + 100)
    const originals = await db('pages').where({ localeCode: binding.sourceLocale }).whereIn('path', filter).pluck('path')
    originals.forEach(path => known.set(path, true))
    const translations = await db('pages').where({ localeCode: binding.targetLocale }).whereIn('path', filter)
      .select('id', 'path', 'isPrivate', 'isPublished', 'publishStartDate', 'publishEndDate', 'render')
    translations.filter(isVisible).forEach(target => visible.set(target.path, target))
  }
  for (const [node, candidate] of candidates.entries()) {
    const { path, suffix, fragment, explicit } = candidate
    const target = visible.get(path)
    if (!target && !known.has(path) && !explicit) {
      continue
    }
    const localeCode = target && hasFragment(target, fragment, fragmentIds) ? binding.targetLocale : binding.sourceLocale
    links.set(node, {
      href: '/' + localeCode + '/' + path + suffix,
      refs: [{ localeCode: binding.sourceLocale, path }, { localeCode: binding.targetLocale, path }]
    })
  }
  return { links, anchors }
}

function addHeadingAliases($, anchors) {
  const headings = $('h1,h2,h3,h4,h5,h6').toArray()
  if (headings.length !== anchors.length || headings.some((heading, index) => heading.name !== anchors[index].tag)) {
    return
  }
  const ids = new Set($('[id]').toArray().map(node => $(node).attr('id')))
  headings.forEach((heading, index) => {
    const id = anchors[index].id
    if (id && !ids.has(id)) {
      $(heading).before($('<span>').attr('id', id))
      ids.add(id)
    }
  })
}

module.exports = { localizeLinks, addHeadingAliases }

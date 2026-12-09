const moment = require('moment')
const cheerio = require('cheerio')
const { digest } = require('./content')

function published(page) {
  return !!page && (page.isPublished === true || page.isPublished === 1)
}

function isVisible(page) {
  return published(page) && !page.isPrivate &&
    (!page.publishStartDate || moment(page.publishStartDate).isSameOrBefore()) &&
    (!page.publishEndDate || moment(page.publishEndDate).isSameOrAfter())
}

function fingerprint(page) {
  if (!page) {
    return null
  }
  return digest([
    page.id, page.path, page.localeCode, page.title, page.description, page.content,
    page.editorKey, page.contentType, published(page), !!page.isPrivate,
    page.publishStartDate || '', page.publishEndDate || '', page.extra || {},
    (page.tags || []).map(tag => tag.tag).sort()
  ])
}

function headingAnchors(html) {
  const $ = cheerio.load(html || '', {}, false)
  return $('h1,h2,h3,h4,h5,h6').toArray().map(heading => ({
    tag: heading.name,
    id: $(heading).attr('id') || ''
  }))
}

module.exports = { isVisible, published, fingerprint, headingAnchors }

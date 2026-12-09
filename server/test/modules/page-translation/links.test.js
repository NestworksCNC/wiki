/** @jest-environment node */

const Knex = require('knex')
const cheerio = require('cheerio')
const { localizeLinks, addHeadingAliases } = require('../../../modules/page-translation/links')
const { fingerprint } = require('../../../modules/page-translation/page-state')
const schema = require('../../../db/migrations-sqlite/2.5.129')

let db
const page = { id: 5, localeCode: 'en', path: 'start', title: 'Start', content: '<h2>Start</h2>', isPublished: true }

beforeEach(async () => {
  db = Knex({ client: 'sqlite3', connection: { filename: ':memory:' }, useNullAsDefault: true })
  global.WIKI = { config: { host: 'https://wiki.example', lang: { code: 'zh', namespacing: true } }, data: { reservedPaths: ['admin'] }, models: { knex: db } }
  await db.schema.createTable('pages', table => {
    table.increments('id')
    table.string('localeCode')
    table.string('path')
    table.boolean('isPublished')
    table.boolean('isPrivate')
    table.string('publishStartDate')
    table.string('publishEndDate')
    table.text('render')
  })
  await schema.up(db)
  await db('pageTranslations').insert({
    sourcePageId: 1,
    sourceLocale: 'zh',
    targetPageId: page.id,
    targetLocale: 'en',
    targetFingerprint: fingerprint(page),
    segments: '[]',
    targetTags: '[]',
    sourceAnchors: '[{"tag":"h2","id":"开始"}]'
  })
})

afterEach(async () => {
  await db.destroy()
  delete global.WIKI
})

test('uses the source until a visible destination with the fragment exists', async () => {
  const $ = cheerio.load('<a href="/zh/guide?print=1#part">Guide</a><a href="https://different.example/zh/guide">External</a><a href="/zh/manual.pdf">PDF</a>')
  await db('pages').insert({ path: 'guide', localeCode: 'zh', isPublished: 1 })
  const fallback = await localizeLinks($, page, {})
  expect(fallback.links.get($('a')[0])).toEqual({
    href: '/zh/guide?print=1#part',
    refs: [{ localeCode: 'zh', path: 'guide' }, { localeCode: 'en', path: 'guide' }]
  })

  await db('pages').insert({ path: 'guide', localeCode: 'en', isPublished: 1, render: '<h2 id="part">Part</h2>' })
  const localized = await localizeLinks($, page, {})
  expect(localized.links.size).toBe(1)
  expect(localized.links.get($('a')[0]).href).toBe('/en/guide?print=1#part')
})

test('adds a source anchor alias alongside a localized heading', async () => {
  const $ = cheerio.load('<h2 id="start">Start</h2><a href="#开始">Go</a>')
  const { anchors } = await localizeLinks($, page, {})
  addHeadingAliases($, anchors)
  expect($('span[id="开始"]').length).toBe(1)
  expect($('h2').attr('id')).toBe('start')
})

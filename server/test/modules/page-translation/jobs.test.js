/** @jest-environment node */

const Knex = require('knex')
const { Model } = require('objection')
const { EventEmitter } = require('events')
const jobs = require('../../../modules/page-translation/jobs')
const pages = require('../../../models/pages')
const pageHistory = require('../../../models/pageHistory')
const tags = require('../../../models/tags')
const users = require('../../../models/users')
const initialSchema = require('../../../db/migrations-sqlite/2.0.0')
const translationSchema = require('../../../db/migrations-sqlite/2.5.129')

/* global WIKI */

const user = { id: 1, name: 'Administrator', email: 'admin@example.com', isActive: true, permissions: ['manage:system'] }
const manual = { ...user, id: 2, name: 'Editor', email: 'editor@example.com' }
const localePair = { sourceLocale: 'zh', targetLocale: 'en' }
const request = { ...localePair, userId: user.id }
const translator = jest.fn(async segments => segments.map(({ id, text }) => ({ id, text: 'EN ' + text })))
let db

async function create(locale, path, content, options) {
  return pages.createPage({
    title: '标题',
    description: '描述',
    content,
    editor: 'markdown',
    isPrivate: false,
    isPublished: true,
    locale,
    path,
    user,
    ...options
  })
}

async function edit(page, content, tags = [], isPublished = true) {
  return pages.updatePage({
    id: page.id,
    title: page.title,
    description: page.description,
    content,
    isPublished,
    locale: page.localeCode,
    path: page.path,
    user: manual,
    tags
  })
}

async function finish(id, translate = translator) {
  for (let i = 0; i < 30; i++) {
    await jobs.runNext({ translate })
    const job = await jobs.getJob(id)
    if (!['QUEUED', 'RUNNING'].includes(job.status)) {
      return job
    }
  }
  throw new Error('Job did not finish')
}

async function initialize() {
  const { confirmation } = await jobs.previewInitialization(localePair)
  return jobs.start({ ...request, mode: 'INITIALIZE', confirmation })
}

beforeEach(async () => {
  db = Knex({ client: 'sqlite3', connection: { filename: ':memory:' }, useNullAsDefault: true })
  Model.knex(db)
  global.WIKI = {
    config: {
      db: { type: 'sqlite' },
      lang: { code: 'zh', namespacing: false },
      gemini: { apiKey: 'test-key', model: 'test-model' }
    },
    models: { knex: db, pages, pageHistory, tags, users, storage: { pageEvent: jest.fn() } },
    auth: require('../../../core/auth'),
    data: {
      editors: [{ key: 'markdown', contentType: 'markdown' }, { key: 'code', contentType: 'html' }],
      searchEngine: { created: jest.fn(), updated: jest.fn(), renamed: jest.fn(), deleted: jest.fn() }
    },
    events: { outbound: new EventEmitter() },
    logger: { warn: jest.fn() }
  }
  await initialSchema.up(db)
  await require('../../../db/migrations-sqlite/2.2.17').up(db)
  await require('../../../db/migrations-sqlite/2.4.13').up(db)
  await translationSchema.up(db)
  await require('../../../db/migrations-sqlite/2.5.130').up(db)
  const date = new Date().toISOString()
  await db('locales').insert(['zh', 'en'].map(code => ({ code, name: code, nativeName: code, createdAt: date, updatedAt: date })))
  await db('editors').insert([{ key: 'markdown', config: '{}' }, { key: 'code', config: '{}' }])
  await db('users').insert([user, manual].map(({ id, name, email }) => ({
    id, name, email, providerKey: 'local', isActive: true, createdAt: date, updatedAt: date
  })))
  await db('groups').insert({ id: 1, name: 'Admins', permissions: '["manage:system"]', pageRules: '[]', createdAt: date, updatedAt: date })
  await db('userGroups').insert([{ userId: 1, groupId: 1 }, { userId: 2, groupId: 1 }])

  jest.spyOn(pages, 'renderPage').mockImplementation(async page => {
    await db('pages').where({ id: page.id }).update({ render: '<p>' + page.content + '</p>', updatedAt: new Date().toISOString() })
  })
  jest.spyOn(pages, 'rebuildTree').mockResolvedValue()
  jest.spyOn(pages, 'deletePageFromCache').mockResolvedValue()
  jest.spyOn(pages, 'reconnectLinks').mockResolvedValue()
  translator.mockClear()
})

afterEach(async () => {
  jest.restoreAllMocks()
  await db.destroy()
  delete global.WIKI
})

test('logs segment mismatches for the failed batch without storing the response in the task', async () => {
  const source = Array.from({ length: 82 }, (_, index) => '术语正文 ' + (index + 1)).join('\n\n')
  await create('zh', 'glossary', source)
  await create('zh', 'other', '另一篇')
  const { id } = await initialize()
  const job = await finish(id, async segments => {
    if (segments[0].id === 80) {
      return [
        { id: 80, text: 'sample translated text' },
        { id: 80, text: 'sample translated text' },
        { id: 82, text: ['invalid translated text'] },
        { id: 999, text: 'unexpected translated text' }
      ]
    }
    return translator(segments)
  })

  expect(job).toMatchObject({ status: 'COMPLETED_WITH_ISSUES', failed: 1, created: 1 })
  expect(await jobs.getIssues(id)).toEqual([expect.objectContaining({
    path: 'glossary',
    result: 'FAILED',
    message: 'Gemini did not return the expected translation segments.'
  })])
  expect(await pages.query().findOne({ localeCode: 'en', path: 'glossary' })).toBeUndefined()

  expect(WIKI.logger.warn).toHaveBeenCalledTimes(1)
  const [[message]] = WIKI.logger.warn.mock.calls
  expect(message).toContain('Page translation segment mismatch ')
  expect(JSON.parse(message.slice(message.indexOf('{')))).toEqual({
    jobId: id,
    path: 'glossary',
    sourceLocale: 'zh',
    targetLocale: 'en',
    batch: 2,
    expectedCount: 4,
    returnedCount: 4,
    missingIds: [81, 83],
    duplicateIds: [80],
    unexpectedIds: [999],
    invalidEntryCount: 1
  })
})

test('paginates results for the selected task and counts only completed page translations', async () => {
  const { id } = await initialize()
  await db('pageTranslationJobs').insert({
    ...await db('pageTranslationJobs').where({ id }).first(),
    id: 'other-job',
    claimKey: 'other-claim'
  })
  const item = { jobId: id, kind: 'PAGE', state: 'DONE' }
  await db('pageTranslationItems').insert([
    ...Array.from({ length: 26 }, (_, index) => ({ ...item, pageId: index + 1, path: 'new-' + (index + 1), result: 'CREATED' })),
    { ...item, pageId: 27, path: 'retranslated-page', result: 'RETRANSLATED' },
    { ...item, pageId: 28, path: 'failed-page', result: 'FAILED', message: 'Gemini timed out.' },
    { ...item, pageId: 29, path: 'conflict-page', result: 'CONFLICT', message: 'The target page changed.' },
    { ...item, pageId: 30, path: 'pending-page', state: 'FINALIZING', writeResult: 'CREATED' },
    { ...item, pageId: 31, path: 'link-refresh', kind: 'LINKS', result: 'FAILED', message: 'Could not render links.' },
    { ...item, jobId: 'other-job', pageId: 32, path: 'other-job-page', result: 'CREATED' }
  ])

  expect(await jobs.getJob(id)).toMatchObject({ created: 26, retranslated: 1, failed: 1, conflicts: 1, issueCount: 3 })
  const firstPage = await jobs.getResults(id, 0, 'CREATED')
  expect(firstPage.map(row => row.path)).toEqual(Array.from({ length: 25 }, (_, index) => 'new-' + (index + 1)))
  expect(await jobs.getResults(id, 1, 'CREATED')).toEqual([expect.objectContaining({ path: 'new-26', message: null })])
  expect(await jobs.getResults(id, 2, 'CREATED')).toEqual([])
  expect(await jobs.getResults(id, 0, 'RETRANSLATED')).toEqual([expect.objectContaining({ path: 'retranslated-page' })])
  expect(await jobs.getResults(id, 0, 'FAILED')).toEqual([expect.objectContaining({ path: 'failed-page', message: 'Gemini timed out.' })])
  expect(await jobs.getResults(id, 0, 'CONFLICT')).toEqual([expect.objectContaining({ path: 'conflict-page', message: 'The target page changed.' })])
  expect((await jobs.getResults(id, 0)).map(row => row.path)).toEqual(['failed-page', 'conflict-page', 'link-refresh'])
})

test('retries one failed page and preserves the original job result', async () => {
  await create('zh', 'glossary', '术语表')
  await create('zh', 'other', '另一篇')
  const original = await initialize()
  await finish(original.id, async () => [])
  const [failed, other] = await jobs.getIssues(original.id)
  const retry = await jobs.retry({ jobId: original.id, itemId: failed.id, userId: user.id })

  expect(await jobs.retry({ jobId: original.id, itemId: failed.id, userId: user.id })).toMatchObject({ id: retry.id })
  await expect(jobs.retry({ jobId: original.id, itemId: other.id, userId: user.id })).rejects.toMatchObject({ name: 'TranslationModeInProgress' })
  await expect(jobs.retry({ jobId: retry.id, itemId: failed.id, userId: user.id })).rejects.toThrow(/failed page/i)
  expect(await jobs.getJob(retry.id)).toMatchObject({ mode: 'RETRY', total: 1, processed: 0 })
  expect(await finish(retry.id)).toMatchObject({ status: 'COMPLETED', created: 1, total: 1 })
  expect(translator).toHaveBeenCalledTimes(1)
  expect(await pages.query().findOne({ localeCode: 'en', path: 'glossary' })).toMatchObject({ content: 'EN 术语表' })
  expect(await pages.query().findOne({ localeCode: 'en', path: 'other' })).toBeUndefined()
  expect(await jobs.getIssues(original.id)).toEqual([failed, other])
})

test('retry honors the original retranslation approval only for an untouched target', async () => {
  await create('zh', 'glossary', '术语表')
  await create('zh', 'other', '另一篇')
  const untouched = await create('en', 'glossary', 'Original glossary')
  const edited = await create('en', 'other', 'Original other page')
  const original = await initialize()
  await finish(original.id, async () => [])
  const [failed, other] = await jobs.getIssues(original.id)

  const retry = await jobs.retry({ jobId: original.id, itemId: failed.id, userId: user.id })
  expect(await finish(retry.id)).toMatchObject({ retranslated: 1 })
  expect(await pages.query().findById(untouched.id)).toMatchObject({ content: 'EN 术语表' })

  const otherRetry = await jobs.retry({ jobId: original.id, itemId: other.id, userId: user.id })
  await edit(edited, 'Changed by an editor')
  expect(await finish(otherRetry.id)).toMatchObject({ conflicts: 1 })
  expect(await pages.query().findById(edited.id)).toMatchObject({ content: 'Changed by an editor' })
})

test('historical pages are translated in place with history, then only changed text is sent', async () => {
  const source = await create('zh', 'guide', '第一段\n\n第二段\n\n第三段')
  const target = await create('en', 'guide', 'Old English')
  await create('zh', 'other', '另一篇')
  const started = await initialize()
  expect((await initialize()).id).toBe(started.id)
  await expect(jobs.start({ ...request, mode: 'INCREMENTAL' })).rejects.toThrow(/different translation mode/i)
  expect((await jobs.listJobs()).map(job => job.id)).toContain(started.id)

  expect(await finish(started.id)).toMatchObject({ status: 'COMPLETED', total: 2, processed: 2, created: 1, retranslated: 1 })
  const translated = await pages.query().findById(target.id)
  expect(translated.content).toBe('EN 第一段\n\nEN 第二段\n\nEN 第三段')
  expect(await pageHistory.query().where({ pageId: target.id }).select('content')).toEqual([{ content: 'Old English' }])

  translator.mockClear()
  await edit(source, '第三段\n\n第二段改了')
  const incremental = await jobs.start({ ...request, mode: 'INCREMENTAL' })
  expect(await finish(incremental.id)).toMatchObject({ updated: 1, skipped: 1 })
  expect(translator.mock.calls.flatMap(([segments]) => segments.map(segment => segment.text))).toEqual(['第二段改了'])
  expect((await pages.query().findById(target.id)).content).toBe('EN 第三段\n\nEN 第二段改了')

  translator.mockClear()
  await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  expect(translator).not.toHaveBeenCalled()
})

test('incremental preserves uninitialized translations and creates missing translations', async () => {
  const source = await create('zh', 'guide', '有旧译文的内容')
  const target = await create('en', 'guide', 'Old English')
  await create('zh', 'new', '待翻译的新内容')
  const { id } = await jobs.start({ ...request, mode: 'INCREMENTAL' })
  expect(await finish(id)).toMatchObject({
    status: 'COMPLETED_WITH_ISSUES', total: 2, processed: 2, created: 1, retranslated: 0, needsInitialization: 1, issueCount: 1
  })
  expect(await jobs.getIssues(id)).toEqual([expect.objectContaining({ path: 'guide', result: 'NEEDS_INIT' })])
  expect((await pages.query().findById(target.id)).content).toBe('Old English')
  expect(await pageHistory.query().where({ pageId: target.id })).toEqual([])
  expect(await db('pageTranslations').where({ sourcePageId: source.id })).toEqual([])
  expect(translator).toHaveBeenCalledTimes(1)
  expect(translator.mock.calls[0][0].map(segment => segment.text)).toContain('待翻译的新内容')
})

test('initialization preview counts existing eligible translations and requires a current confirmation', async () => {
  await create('zh', 'bound', '已翻译')
  await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  await create('zh', 'guide', '原文')
  await create('en', 'guide', 'Old English')
  await create('zh', 'new', '新页面')
  await create('zh', 'draft', '未发布', { isPublished: false })
  await create('en', 'draft', 'English draft')
  await create('zh', 'private-target', '原文')
  await create('en', 'private-target', 'Internal English', { isPrivate: true })
  await create('zh', 'unsupported', '纯文本', { contentType: 'text' })
  await create('en', 'unsupported', 'English text')

  const preview = await jobs.previewInitialization(localePair)
  expect(preview.retranslationCount).toBe(1)
  expect(await db('pageTranslationJobs').where({ mode: 'INITIALIZE' })).toEqual([])
  await expect(jobs.start({ ...request, mode: 'INITIALIZE' })).rejects.toThrow(/preview/i)
  await create('en', 'new', 'Newly written English')
  await expect(jobs.start({ ...request, mode: 'INITIALIZE', confirmation: preview.confirmation })).rejects.toThrow(/preview/i)
  expect(await db('pageTranslationJobs').where({ mode: 'INITIALIZE' })).toEqual([])
  expect((await jobs.previewInitialization(localePair)).retranslationCount).toBe(2)
})

test('initialization preserves a historical target outside the confirmed preview', async () => {
  const source = await create('zh', 'before', '原文')
  const target = await create('en', 'after', 'Old English')
  const preview = await jobs.previewInitialization(localePair)
  expect(preview.retranslationCount).toBe(0)
  const { id } = await jobs.start({ ...request, mode: 'INITIALIZE', confirmation: preview.confirmation })

  await pages.movePage({ id: source.id, destinationLocale: 'zh', destinationPath: 'after', user })
  expect(await finish(id)).toMatchObject({ needsInitialization: 1, retranslated: 0 })
  expect(await jobs.getIssues(id)).toEqual([expect.objectContaining({ path: 'after', result: 'NEEDS_INIT' })])
  expect((await pages.query().findById(target.id)).content).toBe('Old English')
  expect(translator).not.toHaveBeenCalled()
})

test('initialization preserves a confirmed target moved while queued', async () => {
  await create('zh', 'guide', '原文')
  const target = await create('en', 'guide', 'Old English')
  const { id } = await initialize()

  await pages.movePage({ id: target.id, destinationLocale: 'en', destinationPath: 'archived-guide', user })
  expect(await finish(id)).toMatchObject({ conflicts: 1, retranslated: 0, created: 0 })
  expect(await pages.query().findOne({ path: 'guide', localeCode: 'en' })).toBeUndefined()
  expect(await pages.query().findById(target.id)).toMatchObject({ path: 'archived-guide', content: 'Old English' })
  expect(translator).not.toHaveBeenCalled()
})

test('initialization protects a manual editor change without a history entry', async () => {
  await create('zh', 'guide', '<p>原文</p>', { editor: 'code' })
  const target = await create('en', 'guide', '<p>Old English</p>', { editor: 'code' })
  const { id } = await initialize()
  WIKI.data.editors.push({ key: 'ckeditor', contentType: 'html' })
  await db('editors').insert({ key: 'ckeditor', config: '{}' })
  await pages.convertPage({ id: target.id, editor: 'ckeditor', user })
  expect(await pageHistory.query().where({ pageId: target.id })).toEqual([])

  expect(await finish(id)).toMatchObject({ conflicts: 1, retranslated: 0 })
  expect(await pages.query().findById(target.id)).toMatchObject({ editorKey: 'ckeditor', content: '<p>Old English</p>' })
  expect(translator).not.toHaveBeenCalled()
})

test('incremental protects a manual edit after the translation is initialized', async () => {
  const source = await create('zh', 'guide', '原文')
  const target = await create('en', 'guide', 'Old English')
  expect(await finish((await initialize()).id)).toMatchObject({ retranslated: 1 })

  await edit(target, 'Human revision')
  await edit(source, '原文修改')
  translator.mockClear()
  const job = await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  expect(job).toMatchObject({ status: 'COMPLETED_WITH_ISSUES', conflicts: 1 })
  expect(await jobs.getIssues(job.id, 0)).toEqual([expect.objectContaining({ path: 'guide', result: 'CONFLICT' })])
  expect((await pages.query().findById(target.id)).content).toBe('Human revision')
  expect(translator).not.toHaveBeenCalled()
})

test('a target page created while Gemini runs is kept', async () => {
  await create('zh', 'new', '原文')
  const started = await initialize()
  const run = await finish(started.id, async segments => {
    await create('en', 'new', 'Written by an administrator')
    return translator(segments)
  })
  expect(run).toMatchObject({ conflicts: 1 })
  expect(await pages.query().where({ path: 'new', localeCode: 'en' }).select('content')).toEqual([{ content: 'Written by an administrator' }])
})

test('does not export stale content after a human edit during rendering', async () => {
  await create('zh', 'guide', '原文')
  const target = await create('en', 'guide', 'Old English')
  WIKI.models.storage.pageEvent.mockClear()
  pages.renderPage.mockImplementationOnce(async () => {
    await db('pages').where({ id: target.id }).update({ content: 'Written while rendering' })
  })
  const job = await finish((await initialize()).id)
  expect(job).toMatchObject({ status: 'COMPLETED_WITH_ISSUES', conflicts: 1 })
  expect(await pages.query().findById(target.id)).toMatchObject({ content: 'Written while rendering' })
  expect(WIKI.models.storage.pageEvent).not.toHaveBeenCalled()
})

test('resuming after a committed page does not add a second history version', async () => {
  await create('zh', 'guide', '原文')
  const target = await create('en', 'guide', 'Old English')
  const { id } = await initialize()
  pages.renderPage.mockRejectedValueOnce(new Error('Render interrupted'))
  await jobs.runNext({ translate: translator })
  expect((await pages.query().findById(target.id)).content).toBe('EN 原文')
  expect((await jobs.getJob(id)).processed).toBe(0)
  await db('pageTranslationJobs').where({ id }).update({ leaseOwner: 'stopped-process', leaseUntil: 1 })
  expect(await finish(id)).toMatchObject({ status: 'COMPLETED', retranslated: 1 })
  expect(await pageHistory.query().where({ pageId: target.id }).select('content')).toEqual([{ content: 'Old English' }])
  expect(translator).toHaveBeenCalledTimes(1)
})

test('moves and withdraws an untouched translation using the source page identity', async () => {
  const source = await create('zh', 'before', '原文')
  await finish((await initialize()).id)
  const target = await pages.query().findOne({ path: 'before', localeCode: 'en' })
  translator.mockClear()
  await pages.movePage({ id: source.id, destinationLocale: 'zh', destinationPath: 'after', user })
  await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  expect(await pages.query().findById(target.id)).toMatchObject({ path: 'after', content: 'EN 原文' })
  await db('pages').where({ id: source.id }).delete()
  await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  expect(await pages.query().findById(target.id)).toMatchObject({ isPublished: 0, content: 'EN 原文' })
  expect(WIKI.data.searchEngine.deleted).toHaveBeenCalledWith(expect.objectContaining({ id: target.id, path: 'after', localeCode: 'en' }))
  expect(translator).not.toHaveBeenCalled()
})

test('one incremental run both recovers previous effects and withdraws a deleted source', async () => {
  const source = await create('zh', 'guide', '原文')
  const { id } = await initialize()
  for (let index = 0; index < 3; index++) {
    pages.renderPage.mockRejectedValueOnce(new Error('Interrupted'))
    await jobs.runNext({ translate: translator })
  }
  expect(await finish(id)).toMatchObject({ failed: 1 })
  await db('pages').where({ id: source.id }).delete()
  const next = await jobs.start({ ...request, mode: 'INCREMENTAL' })
  expect(await finish(next.id)).toMatchObject({ status: 'COMPLETED', updated: 1 })
  expect(await pages.query().findOne({ localeCode: 'en', path: 'guide' })).toMatchObject({ isPublished: 0 })
  expect(translator).toHaveBeenCalledTimes(1)
})

test('rejects a storage configuration that writes both languages to the same file', async () => {
  WIKI.models.storage.targets = [{ key: 'git', config: { alwaysNamespace: false } }]
  await expect(initialize()).rejects.toThrow(/multilingual.*storage|language.*namespaces/i)
  expect(await jobs.listJobs()).toEqual([])
  WIKI.models.storage.targets[0].config.alwaysNamespace = true
  await expect(initialize()).resolves.toMatchObject({ status: 'QUEUED' })
})

test('syncs source tags while retaining tags on the historical translation', async () => {
  const source = await create('zh', 'guide', '原文', { tags: ['internal'] })
  const target = await create('en', 'guide', 'Old English', { tags: ['regional'] })
  await finish((await initialize()).id)
  const names = async () => (await pages.getPageFromDb(target.id)).tags.map(tag => tag.tag).sort()
  expect(await names()).toEqual(['internal', 'regional'])
  await edit(source, source.content, ['staff'])
  translator.mockClear()
  await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  expect(await names()).toEqual(['regional', 'staff'])
  expect(translator).not.toHaveBeenCalled()
})

test('republishing survives an already absent search entry', async () => {
  const source = await create('zh', 'guide', '原文')
  await finish((await initialize()).id)
  await edit(source, source.content, [], false)
  await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  const search = WIKI.data.searchEngine
  search.deleted.mockRejectedValue(Object.assign(new Error('Not Found'), { meta: { statusCode: 404 } }))
  await edit(source, source.content)
  const job = await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)
  expect(job).toMatchObject({ status: 'COMPLETED', updated: 1 })
  expect(search.created).toHaveBeenLastCalledWith(expect.objectContaining({ localeCode: 'en', path: 'guide', isPublished: 1 }))
})

test('a new incremental job retries a failed link refresh without translating again', async () => {
  await create('zh', 'guide', '原文')
  const { id } = await initialize()
  await jobs.runNext({ translate: translator })
  const target = await pages.query().findOne({ localeCode: 'en', path: 'guide' })
  await db('pageLinks').insert({ pageId: target.id, localeCode: 'en', path: 'guide' })
  for (let index = 0; index < 3; index++) {
    pages.renderPage.mockRejectedValueOnce(new Error('Interrupted refresh'))
    await jobs.runNext({ translate: translator })
  }
  expect(await finish(id)).toMatchObject({ status: 'COMPLETED_WITH_ISSUES', issueCount: 1 })

  pages.renderPage.mockClear()
  translator.mockClear()
  const next = await jobs.start({ ...request, mode: 'INCREMENTAL' })
  expect(await finish(next.id)).toMatchObject({ status: 'COMPLETED', skipped: 1 })
  expect(pages.renderPage).toHaveBeenCalledWith(expect.objectContaining({ id: target.id }))
  expect(translator).not.toHaveBeenCalled()
})

test('previews and rolls back a legacy initialization, keeping new pages and later edits', async () => {
  const original = await create('en', 'guide', '<p>Old manual</p>', {
    title: 'Original guide', description: 'Original summary', editor: 'code', tags: ['original'], user: manual
  })
  const edited = await create('en', 'edited', 'Previous English')
  await create('zh', 'guide', '第一版', { tags: ['source'] })
  await create('zh', 'edited', '第二篇')
  await create('zh', 'new', '新增')
  const { id } = await initialize()
  await finish(id)
  await edit(edited, 'Human revision')
  // Simulate rows written by the released version, before the additive migration.
  await db('pageTranslationItems').where({ jobId: id }).update({ previousVersionId: null })
  const plan = await jobs.previewRollback(id)
  expect(plan.items).toEqual(expect.arrayContaining([
    expect.objectContaining({ path: 'guide', reason: 'READY', originalTitle: 'Original guide' }),
    expect.objectContaining({ path: 'edited', reason: 'CHANGED' }),
    expect.objectContaining({ path: 'new', reason: 'CREATED' })
  ]))
  expect((await pages.query().findById(original.id)).content).toBe('EN 第一版')
  await expect(jobs.startRollback({ jobId: id, userId: user.id, confirmation: 'wrong' })).rejects.toThrow(/preview/i)
  WIKI.config.offline = true
  const undo = await jobs.startRollback({ jobId: id, userId: user.id, confirmation: plan.confirmation })
  pages.renderPage.mockRejectedValueOnce(new Error('restart'))
  expect(await finish(undo.id)).toMatchObject({ mode: 'ROLLBACK', restored: 1, skipped: 2, failed: 0 })
  const restored = await pages.getPageFromDb(original.id)
  expect(restored).toMatchObject({ title: 'Original guide', description: 'Original summary', content: '<p>Old manual</p>', editorKey: 'code', contentType: 'html', authorId: manual.id })
  expect(restored.tags.map(tag => tag.tag)).toEqual(['original'])
  expect(await db('pageHistory').where({ pageId: original.id }).orderBy('id').pluck('content')).toEqual(['<p>Old manual</p>', 'EN 第一版'])
  expect((await pages.query().findById(edited.id)).content).toBe('Human revision')
  expect((await pages.query().findOne({ localeCode: 'en', path: 'new' })).content).toBe('EN 新增')
  expect((await jobs.previewRollback(id)).items).toContainEqual(expect.objectContaining({ path: 'guide', reason: 'ALREADY_RESTORED' }))
  WIKI.config.offline = false
  expect(await finish((await jobs.start({ ...request, mode: 'INCREMENTAL' })).id)).toMatchObject({ needsInitialization: 1 })
})

test('rollback rechecks approval at submission and under the page lock before restoring', async () => {
  const first = await create('en', 'first', 'Old first')
  const second = await create('en', 'second', 'Old second')
  await create('zh', 'first', '原文一')
  await create('zh', 'second', '原文二')
  const { id } = await initialize()
  await expect(jobs.previewRollback(id)).rejects.toThrow()
  await finish(id)
  const before = await jobs.previewRollback(id)
  await edit(first, 'Edited after preview')
  await expect(jobs.startRollback({ jobId: id, userId: user.id, confirmation: before.confirmation })).rejects.toThrow(/preview/i)
  const approved = await jobs.previewRollback(id)
  const undo = await jobs.startRollback({ jobId: id, userId: user.id, confirmation: approved.confirmation })
  await edit(second, 'Edited after confirmation')
  expect(await finish(undo.id)).toMatchObject({ restored: 0, skipped: 2 })
  expect(await jobs.getResults(undo.id, 0, 'SKIPPED')).toContainEqual(expect.objectContaining({ path: 'second', message: 'CHANGED' }))
  expect((await pages.query().findById(second.id)).content).toBe('Edited after confirmation')
})

test('rollback skips missing or ambiguous legacy snapshots and later writes with identical text', async () => {
  const targets = []
  for (const path of ['purged', 'ambiguous', 'resaved']) {
    targets.push(await create('en', path, 'Old English'))
    await create('zh', path, '新')
  }
  const { id } = await initialize()
  await finish(id)
  const versions = await db('pageTranslationItems').where({ jobId: id, kind: 'PAGE' }).pluck('previousVersionId')
  expect(versions.every(Number.isInteger)).toBe(true)
  await db('pageTranslationItems').where({ jobId: id }).update({ previousVersionId: null })
  await db('pageHistory').where({ pageId: targets[0].id }).delete()
  const snapshot = await db('pageHistory').where({ pageId: targets[1].id }).first()
  delete snapshot.id
  await db('pageHistory').insert(snapshot)
  const resaved = await pages.getPageFromDb(targets[2].id)
  await pages.updatePage({ id: resaved.id, locale: 'en', path: resaved.path, title: resaved.title, description: resaved.description, content: resaved.content, tags: [], isPublished: true, user })
  const plan = await jobs.previewRollback(id)
  expect(plan.items.map(row => row.reason)).toEqual(['HISTORY_MISSING', 'HISTORY_AMBIGUOUS', 'HISTORY_AMBIGUOUS'])
  await expect(jobs.startRollback({ jobId: id, userId: user.id, confirmation: plan.confirmation })).rejects.toThrow()
})

test('older task pages include initialization jobs outside the twelve most recent results', async () => {
  const id = (await initialize()).id
  await finish(id)
  const original = await db('pageTranslationJobs').where({ id }).first()
  await db('pageTranslationJobs').insert(Array.from({ length: 13 }, (_, n) => ({
    ...original,
    id: 'newer-' + n,
    claimKey: 'finished-' + n,
    mode: 'INCREMENTAL',
    finishedAt: '2099-01-01T00:00:00.000Z'
  })))
  const newest = await jobs.listJobs()
  expect(newest).toHaveLength(12)
  expect(newest.some(job => job.id === id)).toBe(false)
  const older = await jobs.listJobs(newest[11].id)
  expect(older).toHaveLength(2)
  expect(older[1]).toMatchObject({ id, mode: 'INITIALIZE' })
  expect(await jobs.listJobs(older[1].id)).toEqual([])
})

test('rollback protects a subsequent synchronization even if it produced the same translated text', async () => {
  const source = await create('zh', 'guide', '原文')
  const target = await create('en', 'guide', 'Manual')
  const { id } = await initialize()
  await finish(id)
  await edit(source, '原文修改')
  const next = await jobs.start({ ...request, mode: 'INCREMENTAL' })
  await finish(next.id, async segments => segments.map(s => ({ id: s.id, text: 'EN 原文' })))
  expect((await jobs.previewRollback(id)).items).toContainEqual(expect.objectContaining({ path: 'guide', reason: 'OTHER_TASK' }))
  expect((await pages.getPageFromDb(target.id)).content).toBe('EN 原文')
})

test('rollback skips a snapshot with a missing original author instead of hiding the restored page', async () => {
  const target = await create('en', 'guide', 'Manual')
  await create('zh', 'guide', '新')
  const { id } = await initialize()
  await finish(id)
  await db('pageHistory').where({ pageId: target.id }).update({ authorId: null })
  expect((await jobs.previewRollback(id)).items).toContainEqual(expect.objectContaining({ path: 'guide', reason: 'HISTORY_MISMATCH' }))
})

const { randomUUID } = require('crypto')
const { contentTypes, digest, translatePage, TranslationSegmentMismatch } = require('./content')
const gemini = require('./gemini')
const rollback = require('./rollback')
const { isTranslationTargetDisabled } = require('./target-language')
const { isVisible, published, fingerprint, headingAnchors } = require('./page-state')

/* global WIKI */

const runnable = ['QUEUED', 'RUNNING']
const draining = ['PAUSING', 'STOPPING']
const workerStatuses = [...runnable, ...draining]
const unfinished = [...workerStatuses, 'PAUSED']
const issueResults = ['CONFLICT', 'FAILED', 'NEEDS_INIT']
const results = {
  CREATED: 'created',
  RETRANSLATED: 'retranslated',
  RESTORED: 'restored',
  UPDATED: 'updated',
  SKIPPED: 'skipped',
  NEEDS_INIT: 'needsInitialization',
  CONFLICT: 'conflicts',
  FAILED: 'failed'
}
const leaseDuration = 90000
const resultPageSize = 25
const targetDisabledMessage = 'English and Chinese are disabled as translation target languages.'
const pageConflict = 'The target page changed or another page occupies its path.'
const storageRequiringNamespaces = new Set(['azure', 'digitalocean', 's3', 's3generic', 'sftp'])

class LeaseLost extends Error {}
class TargetChanged extends Error {}
class InitializationPreviewRequired extends Error {
  constructor() {
    super('Preview and confirm the pages to retranslate before initializing.')
    this.name = 'InitializationPreviewRequired'
  }
}

class TranslationModeInProgress extends Error {
  constructor() {
    super('A different translation mode is already running for these languages.')
    this.name = 'TranslationModeInProgress'
  }
}

function available() {
  return !WIKI.config.offline && !!gemini.configuration()
}

function storageMessage() {
  if (WIKI.config.lang.namespacing) {
    return null
  }
  const unsafe = (WIKI.models.storage.targets || []).find(target => {
    return storageRequiringNamespaces.has(target.key) || (target.key === 'git' && !(target.config && target.config.alwaysNamespace))
  })
  return unsafe ? 'Enable language namespaces for multilingual storage before translating. Storage target: ' + unsafe.key + '.' : null
}

async function validateRequest({ sourceLocale, targetLocale }) {
  if (isTranslationTargetDisabled(targetLocale)) {
    throw new Error(targetDisabledMessage)
  }
  if (!available()) {
    throw new Error('Set gemini.apiKey and gemini.model in config.yml and enable online mode.')
  }
  if (sourceLocale === targetLocale) {
    throw new Error('Select different source and target languages.')
  }
  const storageError = storageMessage()
  if (storageError) {
    throw new Error(storageError)
  }
  const installed = await WIKI.models.knex('locales').whereIn('code', [sourceLocale, targetLocale]).pluck('code')
  if (!installed.includes(sourceLocale) || !installed.includes(targetLocale)) {
    throw new Error('Select two installed languages.')
  }
}

async function initializationPlan(db, { sourceLocale, targetLocale }) {
  const rows = await db('pages as source')
    .join('pages as target', 'target.path', 'source.path')
    .leftJoin('pageTranslations as binding', function() {
      this.on('binding.sourcePageId', 'source.id').andOn('binding.targetLocale', 'target.localeCode')
    })
    .leftJoin('pageTranslations as owner', 'owner.targetPageId', 'target.id')
    .where({ 'source.localeCode': sourceLocale, 'source.isPrivate': false, 'source.isPublished': true, 'target.localeCode': targetLocale })
    .whereIn('source.contentType', [...contentTypes])
    .whereNull('binding.sourcePageId')
    .select('source.id', 'source.path', 'source.isPrivate', 'source.isPublished', 'source.publishStartDate', 'source.publishEndDate',
      'target.id as targetId', 'target.isPrivate as targetPrivate', 'target.updatedAt as targetUpdatedAt',
      'target.editorKey', 'target.contentType', 'owner.targetPageId as targetOwner')
    .orderBy('source.id')
  const matches = new Map()
  for (const row of rows) {
    // More than one page at this path is a conflict, including private matches.
    const eligible = !matches.has(row.id) && !row.targetPrivate && !row.targetOwner && isVisible(row)
    matches.set(row.id, eligible ? row : null)
  }
  const targets = new Map([...matches].filter(([, row]) => row))
  const revisions = [...targets.values()].map(row => [row.id, row.path, row.targetId, row.targetUpdatedAt, editorFingerprint(row)])
  return { targets, confirmation: digest([sourceLocale, targetLocale, revisions]) }
}

async function previewInitialization(locales) {
  await validateRequest(locales)
  const { targets, confirmation } = await initializationPlan(WIKI.models.knex, locales)
  return { retranslationCount: targets.size, confirmation }
}

function reuseJob(job, mode) {
  if (job.mode !== mode) {
    throw new TranslationModeInProgress()
  }
  return job
}

function createJob(mode, { sourceLocale, targetLocale }, userId) {
  return {
    id: randomUUID(),
    claimKey: sourceLocale + '>' + targetLocale,
    mode,
    sourceLocale,
    targetLocale,
    userId,
    status: 'QUEUED',
    createdAt: new Date().toISOString(),
    prepared: mode !== 'INCREMENTAL'
  }
}

async function start({ mode, sourceLocale, targetLocale, userId, confirmation }) {
  if (!['INITIALIZE', 'INCREMENTAL'].includes(mode)) {
    throw new Error('Select a translation mode.')
  }
  const locales = { sourceLocale, targetLocale }
  await validateRequest(locales)
  const db = WIKI.models.knex
  const job = createJob(mode, locales, userId)
  const { claimKey } = job
  const existing = await db('pageTranslationJobs').where({ claimKey }).first()
  if (existing) {
    return reuseJob(existing, mode)
  }
  try {
    if (mode === 'INITIALIZE') {
      await db.transaction(async trx => {
        const plan = await initializationPlan(trx, locales)
        if (confirmation !== plan.confirmation) {
          throw new InitializationPreviewRequired()
        }
        await trx('pageTranslationJobs').insert(job)
        await preparePages(job, trx, plan.targets)
      })
    } else {
      await db('pageTranslationJobs').insert(job)
    }
    return job
  } catch (err) {
    const duplicate = await db('pageTranslationJobs').where({ claimKey }).first()
    if (duplicate) {
      return reuseJob(duplicate, mode)
    }
    throw err
  }
}

async function startRollback({ jobId, confirmation, userId }) {
  const db = WIKI.models.knex
  return db.transaction(async trx => {
    const plan = await rollback.preview(jobId, trx)
    if (plan.confirmation !== confirmation || !plan.items.some(row => row.reason === 'READY')) {
      const err = new Error('Review a new rollback preview before confirming.')
      err.name = 'RollbackPreviewRequired'
      throw err
    }
    const job = { ...createJob('ROLLBACK', plan.job, userId), rollbackOf: jobId }
    const activeJob = await trx('pageTranslationJobs').where({ claimKey: job.claimKey }).first()
    if (activeJob) {
      throw new TranslationModeInProgress()
    }
    await trx('pageTranslationJobs').insert(job)
    const items = plan.items.map(row => ({
      jobId: job.id,
      pageId: row.pageId,
      targetPageId: row.targetPageId,
      path: row.path,
      kind: 'PAGE',
      state: row.proof ? 'PENDING' : 'DONE',
      result: row.proof ? null : 'SKIPPED',
      message: row.proof ? null : row.reason,
      rollbackProof: row.proof || null
    }))
    for (let index = 0; index < items.length; index += 100) {
      await trx('pageTranslationItems').insert(items.slice(index, index + 100))
    }
    return job
  })
}

async function retry({ jobId, itemId, userId }) {
  const db = WIKI.models.knex
  const failed = await db('pageTranslationItems').where({ jobId, id: itemId, kind: 'PAGE', state: 'DONE', result: 'FAILED' }).first()
  if (!failed) {
    throw new Error('Select a failed page from this task.')
  }
  const original = await db('pageTranslationJobs').where({ id: jobId }).first()
  if (original.mode === 'ROLLBACK') {
    throw new Error('This page belongs to a rollback task.')
  }
  await validateRequest(original)
  const job = createJob('RETRY', original, userId)
  const item = { jobId: job.id, pageId: failed.pageId, path: failed.path, kind: 'PAGE', state: 'PENDING' }

  async function reuseRetry(existing) {
    if (existing.mode === 'RETRY' && await db('pageTranslationItems')
      .where({ jobId: existing.id, pageId: failed.pageId, kind: 'PAGE' }).first('id')) {
      return existing
    }
    throw new TranslationModeInProgress()
  }

  const existing = await db('pageTranslationJobs').where({ claimKey: job.claimKey }).first()
  if (existing) {
    return reuseRetry(existing)
  }
  if (failed.targetPageId && !failed.writeResult) {
    // Carry the original approval forward only for a target that has not changed.
    item.targetPageId = failed.targetPageId
    item.targetFingerprint = failed.targetFingerprint
    if (original.mode === 'INITIALIZE') {
      const target = await WIKI.models.pages.getPageFromDb(failed.targetPageId)
      item.targetFingerprint = target && target.updatedAt <= original.createdAt &&
        editorFingerprint(target) === failed.targetFingerprint ? fingerprint(target) : null
    }
  }
  try {
    await db.transaction(async trx => {
      await trx('pageTranslationJobs').insert(job)
      await trx('pageTranslationItems').insert(item)
    })
    return job
  } catch (err) {
    const duplicate = await db('pageTranslationJobs').where({ claimKey: job.claimKey }).first()
    if (duplicate) {
      return reuseRetry(duplicate)
    }
    throw err
  }
}

async function withProgress(jobs) {
  if (jobs.length === 0) {
    return jobs
  }
  const counts = await WIKI.models.knex('pageTranslationItems')
    .whereIn('jobId', jobs.map(job => job.id))
    .select('jobId', 'state', 'result', 'kind')
    .count({ count: '*' })
    .groupBy('jobId', 'state', 'result', 'kind')
  return jobs.map(job => {
    const progress = { total: 0, processed: 0, created: 0, retranslated: 0, restored: 0, updated: 0, skipped: 0, needsInitialization: 0, conflicts: 0, failed: 0, issueCount: 0 }
    for (const row of counts.filter(count => count.jobId === job.id)) {
      const count = Number(row.count)
      if (row.kind === 'PAGE') {
        progress.total += count
        if (row.state === 'DONE') {
          progress.processed += count
          progress[results[row.result]] += count
        }
      }
      if (issueResults.includes(row.result)) {
        progress.issueCount += count
      }
    }
    return { ...job, ...progress }
  })
}

async function listJobs(beforeId) {
  const db = WIKI.models.knex
  const recent = db('pageTranslationJobs').whereNotIn('status', unfinished)
    .orderBy('finishedAt', 'desc').orderBy('id', 'desc').limit(12)
  if (beforeId) {
    const cursor = await db('pageTranslationJobs').where({ id: beforeId }).first('finishedAt')
    if (!cursor || !cursor.finishedAt) {
      return []
    }
    recent.where(builder => builder.where('finishedAt', '<', cursor.finishedAt)
      .orWhere(sub => sub.where({ finishedAt: cursor.finishedAt }).where('id', '<', beforeId)))
    return withProgress(await recent)
  }
  const [running, finished] = await Promise.all([
    db('pageTranslationJobs').whereIn('status', unfinished).orderBy('createdAt', 'desc'),
    recent
  ])
  return withProgress(running.concat(finished))
}

async function getJob(id) {
  const job = await WIKI.models.knex('pageTranslationJobs').where({ id }).first()
  return job ? (await withProgress([job]))[0] : null
}

async function control({ jobId, action }) {
  const db = WIKI.models.knex
  const job = db('pageTranslationJobs').where({ id: jobId })
  let changed
  let accepted
  switch (action) {
    case 'PAUSE':
      // Keep a live worker's lease until it finishes the page it already claimed.
      changed = await job.clone().whereIn('status', runnable).update({
        status: db.raw('CASE WHEN ?? IS NULL THEN ? ELSE ? END', ['leaseOwner', 'PAUSED', 'PAUSING'])
      })
      accepted = ['PAUSING', 'PAUSED']
      break
    case 'RESUME':
      changed = await job.clone().where({ status: 'PAUSED' }).update({ status: 'QUEUED' })
      accepted = runnable
      break
    case 'TERMINATE':
      changed = await job.clone().whereIn('status', [...runnable, 'PAUSING', 'PAUSED']).update({ status: 'STOPPING' })
      accepted = ['STOPPING', 'STOPPED']
      break
    default:
      throw new Error('Unknown translation task action.')
  }
  if (!changed && !await job.whereIn('status', accepted).first('id')) {
    throw new Error('The translation task is no longer in a state that allows this action.')
  }
  return { id: jobId }
}

function getResults(id, page = 0, result) {
  const query = WIKI.models.knex('pageTranslationItems as item')
    .join('pageTranslationJobs as job', 'job.id', 'item.jobId')
    .where({ 'item.jobId': id, 'item.state': 'DONE' })
  if (result) {
    query.where({ kind: 'PAGE', result })
  } else {
    query.whereIn('result', issueResults)
  }
  return query
    .select('item.id', 'item.path', 'item.kind', 'item.result', 'item.message', 'job.mode', 'job.targetLocale').orderBy('item.id')
    .offset(Math.min(Math.max(0, page), 1000000) * resultPageSize).limit(resultPageSize)
}

function getIssues(id, page) {
  return getResults(id, page)
}

function leased(db, job, { currentStatusOnly = false } = {}) {
  const statuses = currentStatusOnly ? [job.status] : workerStatuses
  return db('pageTranslationJobs').where({ id: job.id, leaseOwner: job.leaseOwner }).whereIn('status', statuses)
}

async function withLease(job, callback, options) {
  return WIKI.models.knex.transaction(async trx => {
    if (!await leased(trx, job, options).update({ leaseUntil: Date.now() + leaseDuration })) {
      throw new LeaseLost()
    }
    return callback(trx)
  })
}

async function preparePages(job, trx, confirmedTargets = new Map()) {
  const sources = await trx('pages').select('id', 'path', 'isPrivate', 'isPublished', 'publishStartDate', 'publishEndDate')
    .where({ localeCode: job.sourceLocale, isPrivate: false, isPublished: true }).orderBy('id')
  const paths = new Map(sources.filter(isVisible).map(page => [page.id, page.path]))
  const bindings = await trx('pageTranslations')
    .leftJoin('pages', 'pages.id', 'pageTranslations.targetPageId')
    .where({ 'pageTranslations.sourceLocale': job.sourceLocale, 'pageTranslations.targetLocale': job.targetLocale })
    .select('pageTranslations.sourcePageId', 'pages.path')
  for (const page of bindings) {
    if (!paths.has(page.sourcePageId)) {
      paths.set(page.sourcePageId, page.path || String(page.sourcePageId))
    }
  }
  const items = Array.from(paths, ([pageId, path]) => {
    const target = confirmedTargets.get(pageId)
    const approved = target && target.path === path
    return {
      jobId: job.id,
      pageId,
      path,
      kind: 'PAGE',
      state: 'PENDING',
      // Pending items retain the approved identity and editor. Content edits are checked against page history.
      targetPageId: approved ? target.targetId : null,
      targetFingerprint: approved ? editorFingerprint(target) : null
    }
  })
  for (let index = 0; index < items.length; index += 100) {
    await trx('pageTranslationItems').insert(items.slice(index, index + 100))
  }
}

function completeItem(job, item, result, message = null, path = item.path) {
  return withLease(job, trx => trx('pageTranslationItems').where({ id: item.id }).update({ state: 'DONE', result, message, path }))
}

async function readPage(job, item, db = WIKI.models.knex) {
  const { pages } = WIKI.models
  const source = await pages.getPageFromDb(item.pageId, db)
  const binding = await db('pageTranslations').where({ sourcePageId: item.pageId, targetLocale: job.targetLocale }).first()
  const identities = source ? await db('pages').where({ path: source.path, localeCode: job.targetLocale }).select('id').limit(2) : []
  const targetId = binding ? binding.targetPageId : identities.length === 1 && identities[0].id
  const target = targetId ? await pages.getPageFromDb(targetId, db) : null
  const collision = identities.length > 1 || (binding && identities.some(row => row.id !== binding.targetPageId))
  const targetOwner = target ? await db('pageTranslations').where({ targetPageId: target.id }).first() : null
  return { source, binding, target, collision, targetOwner }
}

function hasConflict(job, { binding, target, collision, targetOwner }, moving = false) {
  return (moving && collision) ||
    (!binding && collision) ||
    (targetOwner && (!binding || targetOwner.sourcePageId !== binding.sourcePageId)) ||
    (binding && (binding.sourceLocale !== job.sourceLocale || !target || binding.targetFingerprint !== fingerprint(target))) ||
    (target && (target.isPrivate || target.localeCode !== job.targetLocale))
}

function editorFingerprint(page) {
  return digest([page.editorKey, page.contentType])
}

async function changedSinceStart(job, page) {
  if (page.createdAt > job.createdAt) {
    return true
  }
  return !!await WIKI.models.pageHistory.query().select('id').where({ pageId: page.id }).where('createdAt', '>', job.createdAt).first()
}

function resumeEffects(job, item, saved) {
  return withLease(job, async trx => {
    const fields = {
      state: 'FINALIZING',
      writeResult: saved.writeResult,
      targetPageId: saved.targetPageId,
      targetFingerprint: saved.targetFingerprint,
      previousPath: saved.previousPath,
      previousHash: saved.previousHash,
      previousContentType: saved.previousContentType,
      previousPublished: saved.previousPublished,
      effectIndex: saved.effectIndex,
      recheckSource: true
    }
    await trx('pageTranslationItems').where({ id: item.id }).update(fields)
    await trx('pageTranslations').where({ pendingItemId: saved.id }).update({ pendingItemId: item.id })
    return { ...item, ...fields }
  })
}

async function writePage(job, item, user, snapshot, translation, visible) {
  return withLease(job, async trx => {
    const { pages } = WIKI.models
    await pages.lockPageLocales(trx, [job.targetLocale])
    await pages.lockPageRecords(trx, [item.pageId, snapshot.target && snapshot.target.id])
    const current = await readPage(job, item, trx)
    const moving = visible && current.target && current.source && current.target.path !== current.source.path
    if (hasConflict(job, current, moving) || fingerprint(snapshot.target) !== fingerprint(current.target)) {
      await trx('pageTranslationItems').where({ id: item.id }).update({ state: 'DONE', result: 'CONFLICT', message: pageConflict })
      return null
    }
    if (fingerprint(snapshot.source) !== fingerprint(current.source) || visible !== (isVisible(current.source) && current.source.localeCode === job.sourceLocale)) {
      const attempts = item.attempts + 1
      const outcome = attempts < 3 ? {} : { state: 'DONE', result: 'CONFLICT', message: 'The source kept changing. Run incremental sync again.' }
      await trx('pageTranslationItems').where({ id: item.id }).update({ attempts, ...outcome })
      return null
    }

    const { source, target, binding } = current
    const page = visible ? source : target
    const targetTags = target ? target.tags : []
    const ownTags = binding ? JSON.parse(binding.targetTags) : (targetTags || []).map(tag => tag.tag)
    const tags = Array.from(new Set([...ownTags, ...(page.tags || []).map(tag => tag.tag)]))
    const opts = {
      user,
      id: target ? target.id : undefined,
      locale: job.targetLocale,
      path: page.path,
      editor: page.editorKey,
      contentType: page.contentType,
      tags,
      isPrivate: false,
      isPublished: visible,
      publishStartDate: page.publishStartDate,
      publishEndDate: page.publishEndDate,
      title: translation.fields.title,
      description: translation.fields.description,
      content: translation.fields.content,
      action: moving ? 'moved' : 'updated'
    }
    let previousVersionId = null
    const saved = target ? await pages.updatePageRecord(opts, trx, true, id => { previousVersionId = id }) : await pages.createPageRecord(opts, trx)
    const assignment = {
      sourcePageId: item.pageId,
      sourceLocale: job.sourceLocale,
      targetLocale: job.targetLocale,
      targetPageId: saved.id,
      sourceFingerprint: visible ? fingerprint(source) : null,
      targetFingerprint: fingerprint(saved),
      segments: JSON.stringify(translation.segments),
      sourceAnchors: visible ? JSON.stringify(headingAnchors(source.render)) : binding.sourceAnchors,
      targetTags: JSON.stringify(ownTags),
      pendingItemId: item.id
    }
    if (binding) {
      await trx('pageTranslations').where({ sourcePageId: item.pageId, targetLocale: job.targetLocale }).update(assignment)
    } else {
      await trx('pageTranslations').insert(assignment)
    }
    const fields = {
      state: 'FINALIZING',
      path: page.path,
      writeResult: binding ? 'UPDATED' : (target ? 'RETRANSLATED' : 'CREATED'),
      targetPageId: saved.id,
      targetFingerprint: assignment.targetFingerprint,
      previousVersionId,
      previousPath: target && target.path,
      previousHash: target && target.hash,
      previousContentType: target && target.contentType,
      previousPublished: target && published(target),
      effectIndex: 0,
      recheckSource: false,
      attempts: 0
    }
    await trx('pageTranslationItems').where({ id: item.id }).update(fields)
    return { ...item, ...fields }
  })
}

async function finishPage(job, item) {
  const { pages } = WIKI.models
  const page = await pages.getPageFromDb(item.targetPageId)
  let conflict = fingerprint(page) !== item.targetFingerprint
  const previous = item.previousPath ? {
    path: item.previousPath,
    hash: item.previousHash,
    contentType: item.previousContentType,
    isPublished: item.previousPublished,
    localeCode: job.targetLocale
  } : null
  if (!conflict) {
    try {
      await pages.finishPageWrite({ page, created: item.writeResult === 'CREATED', previous, translation: true }, async (index, effect) => {
        if (index <= item.effectIndex) {
          return
        }
        await withLease(job, async trx => {
          const current = await pages.getPageFromDb(item.targetPageId, trx)
          if (fingerprint(current) !== item.targetFingerprint) {
            throw new TargetChanged()
          }
        })
        const storageError = index >= 5 && index <= 6 && storageMessage()
        if (storageError) {
          throw new Error(storageError)
        }
        await effect()
        await withLease(job, trx => trx('pageTranslationItems').where({ id: item.id }).update({ effectIndex: index }))
      })
    } catch (err) {
      if (!(err instanceof TargetChanged)) {
        throw err
      }
      conflict = true
    }
  }
  await withLease(job, async trx => {
    await trx('pageTranslations').where({ pendingItemId: item.id }).update({ pendingItemId: null })
    if (item.recheckSource && !conflict) {
      await trx('pageTranslationItems').where({ id: item.id }).update({
        state: 'PENDING', effectIndex: 0, attempts: 0, recheckSource: false
      })
      return
    }
    await trx('pageTranslationItems').where({ id: item.id }).update({
      state: 'DONE',
      result: conflict ? 'CONFLICT' : item.writeResult,
      message: conflict ? (job.mode === 'ROLLBACK' ? 'EDITED_AFTER_RESTORE' : pageConflict) : null
    })
  })
}

async function translateItem(job, item, user, translate) {
  const snapshot = await readPage(job, item)
  const { source, target, binding } = snapshot
  if (binding && binding.pendingItemId) {
    const saved = await WIKI.models.knex('pageTranslationItems').where({ id: binding.pendingItemId }).first()
    return resumeEffects(job, item, saved)
  }
  const visible = isVisible(source) && source.localeCode === job.sourceLocale
  const moving = visible && target && target.path !== source.path
  if ((!visible && !binding) || (binding && job.mode === 'INITIALIZE')) {
    await completeItem(job, item, 'SKIPPED')
    return null
  }
  const confirmedTarget = !binding && item.targetPageId && item.path === source.path
  const confirmationConflict = confirmedTarget &&
    (!target || item.targetPageId !== target.id ||
      item.targetFingerprint !== (job.mode === 'RETRY' ? fingerprint(target) : editorFingerprint(target)))
  if (hasConflict(job, snapshot, moving) || confirmationConflict) {
    await completeItem(job, item, 'CONFLICT', pageConflict)
    return null
  }
  if ((!visible && !published(target)) || (binding && visible && fingerprint(source) === binding.sourceFingerprint)) {
    await completeItem(job, item, 'SKIPPED')
    return null
  }
  if (visible && !contentTypes.has(source.contentType)) {
    await completeItem(job, item, 'SKIPPED', 'This page format is not translated.')
    return null
  }
  if (!binding && target) {
    if (!confirmedTarget) {
      await completeItem(job, item, 'NEEDS_INIT', 'Run initialization to translate this page.', source.path)
      return null
    }
    if (await changedSinceStart(job, target)) {
      await completeItem(job, item, 'CONFLICT', pageConflict)
      return null
    }
  }
  const previous = binding ? JSON.parse(binding.segments) : []
  let translation
  try {
    translation = visible ? await translatePage(source, previous, translate) : { fields: target, segments: previous }
  } catch (err) {
    await completeItem(job, item, 'FAILED', err.message.slice(0, 240))
    if (err instanceof TranslationSegmentMismatch) {
      WIKI.logger.warn('Page translation segment mismatch ' + JSON.stringify({
        jobId: job.id,
        path: source.path,
        sourceLocale: job.sourceLocale,
        targetLocale: job.targetLocale,
        ...err.details
      }))
    }
    if (err.fatal) {
      await conclude(job, 'FAILED', err.message)
    }
    return null
  }
  return writePage(job, item, user, snapshot, translation, visible)
}

async function prepareLinks(job) {
  return withLease(job, async trx => {
    const changed = await trx('pageTranslationItems').where({ jobId: job.id, kind: 'PAGE' })
      .whereIn('writeResult', ['CREATED', 'RETRANSLATED', 'UPDATED', 'RESTORED']).select('path', 'previousPath')
    const paths = Array.from(new Set(changed.flatMap(item => [item.path, item.previousPath]).filter(Boolean)))
    const lastLinkAttempts = trx('pageTranslationItems as item')
      .join('pageTranslationJobs as job', 'job.id', 'item.jobId')
      .where({ 'job.sourceLocale': job.sourceLocale, 'job.targetLocale': job.targetLocale, 'item.kind': 'LINKS' })
      .groupBy('item.pageId').max('item.id')
    const failedRefreshes = job.status === 'STOPPING' || ['RETRY', 'ROLLBACK'].includes(job.mode) ? [] : await trx('pageTranslationItems as item')
      .join('pages', 'pages.id', 'item.pageId')
      .whereIn('item.id', lastLinkAttempts).where('item.result', 'FAILED')
      .select('pages.id', 'pages.path')
    const dependents = new Map(failedRefreshes.map(page => [page.id, page.path]))
    for (let index = 0; index < paths.length; index += 200) {
      const rows = await trx('pageLinks')
        .join('pageTranslations', 'pageTranslations.targetPageId', 'pageLinks.pageId')
        .join('pages', 'pages.id', 'pageLinks.pageId')
        .where('pageLinks.localeCode', job.targetLocale).whereIn('pageLinks.path', paths.slice(index, index + 200))
        .select('pages.id', 'pages.path')
      for (const page of rows) {
        dependents.set(page.id, page.path)
      }
    }
    const items = Array.from(dependents, ([pageId, path]) => ({ jobId: job.id, pageId, path, kind: 'LINKS', state: 'PENDING' }))
    for (let index = 0; index < items.length; index += 100) {
      await trx('pageTranslationItems').insert(items.slice(index, index + 100))
    }
    await leased(trx, job).update({ linksPrepared: true })
  }, { currentStatusOnly: true })
}

async function refreshLinks(job, item) {
  const page = await WIKI.models.pages.query().findById(item.pageId)
  if (page) {
    await WIKI.models.pages.renderPage(page)
    WIKI.events.outbound.emit('deletePageFromCache', page.hash)
  }
  await completeItem(job, item, 'UPDATED')
}

function conclude(job, status, message = null) {
  return withLease(job, trx => leased(trx, job).where({ status: job.status }).update({
    status,
    message,
    claimKey: job.id,
    leaseOwner: null,
    leaseUntil: 0,
    finishedAt: new Date().toISOString()
  }))
}

async function runNext({ translate } = {}) {
  const online = available()
  const db = WIKI.models.knex
  const now = Date.now()
  const ready = () => db('pageTranslationJobs').whereIn('status', workerStatuses).where('leaseUntil', '<=', now)
    .modify(query => {
      if (!online) {
        query.where(group => group.where({ mode: 'ROLLBACK' }).orWhereIn('status', draining))
      }
    })
  const job = await ready().orderByRaw('CASE WHEN ?? IN (?, ?) THEN 0 ELSE 1 END', ['status', ...draining])
    .orderBy('createdAt').orderBy('id').first()
  if (!job) {
    return
  }
  const claim = ready().where({ id: job.id, status: job.status })
  if (job.status === 'PAUSING') {
    // The previous worker exited before it could acknowledge the pause.
    await claim.update({ status: 'PAUSED', leaseOwner: null, leaseUntil: 0 })
    return
  }
  const stopping = job.status === 'STOPPING'
  job.status = stopping ? 'STOPPING' : 'RUNNING'
  job.leaseOwner = randomUUID()
  if (!await claim.update({ leaseOwner: job.leaseOwner, leaseUntil: now + leaseDuration, status: job.status })) {
    return
  }
  const renew = setInterval(() => {
    leased(db, job).update({ leaseUntil: Date.now() + leaseDuration }).catch(() => {})
  }, leaseDuration / 3)
  let item
  try {
    const storageError = storageMessage()
    if (storageError) {
      await conclude(job, stopping ? 'STOPPED' : 'FAILED', storageError)
      return
    }
    const user = await WIKI.models.users.query().findById(job.userId).withGraphFetched('groups')
    if (!user || !user.isActive || !WIKI.auth.checkAccess(user, ['manage:system'])) {
      await conclude(job, stopping ? 'STOPPED' : 'FAILED', 'The requesting administrator no longer has access.')
      return
    }
    // Select the next item only while this worker still owns the lease and no control request has changed the status.
    const queue = db('pageTranslationItems').where({ jobId: job.id }).whereNot('state', 'DONE')
      .whereExists(leased(db, job, { currentStatusOnly: true }).select('id'))
    if (!stopping && job.mode !== 'ROLLBACK' && isTranslationTargetDisabled(job.targetLocale)) {
      // After an upgrade, finish publishing an already committed page before releasing the job.
      item = await queue.clone().where({ kind: 'PAGE', state: 'FINALIZING' }).orderBy('id').first()
      if (item) {
        await finishPage(job, item)
      } else {
        await conclude(job, 'FAILED', targetDisabledMessage)
      }
      return
    }
    if (!stopping && !job.prepared) {
      await withLease(job, async trx => {
        await preparePages(job, trx)
        await leased(trx, job).update({ prepared: true })
      }, { currentStatusOnly: true })
    }
    const pageQueue = queue.clone().where({ kind: 'PAGE' })
    // Publish any previously committed writes, including after a worker restart.
    if (stopping) pageQueue.where({ state: 'FINALIZING' })
    item = await pageQueue.orderBy('id').first()
    if (item) {
      if (item.state !== 'FINALIZING') {
        if (job.mode === 'ROLLBACK') {
          item = await withLease(job, trx => rollback.restore(trx, job, item, user))
        } else {
          const request = translate || (segments => gemini.translate(segments, {
            ...gemini.configuration(), source: job.sourceLocale, target: job.targetLocale
          }))
          item = await translateItem(job, item, user, request)
        }
      }
      if (item) {
        await finishPage(job, item)
      }
      return
    }
    if (!job.linksPrepared) {
      await prepareLinks(job)
    }
    item = await queue.where({ kind: 'LINKS' }).orderBy('id').first()
    if (item) {
      await refreshLinks(job, item)
      return
    }
    if (stopping) {
      await conclude(job, 'STOPPED')
      return
    }
    const issues = await db('pageTranslationItems').where({ jobId: job.id }).whereIn('result', issueResults).first()
    await conclude(job, issues ? 'COMPLETED_WITH_ISSUES' : 'COMPLETED')
  } catch (err) {
    if (err instanceof LeaseLost) {
      return
    }
    WIKI.logger.warn('Page translation job ' + job.id + ' could not finish its current step (' + err.name + ').')
    if (!item) {
      await conclude(job, 'FAILED', 'The server could not prepare or complete the translation task.')
    } else if ((item.state === 'FINALIZING' || item.kind === 'LINKS') && item.attempts < 2) {
      await withLease(job, trx => trx('pageTranslationItems').where({ id: item.id }).increment('attempts', 1))
    } else {
      const message = job.mode === 'ROLLBACK' ?
        (item.writeResult === 'RESTORED' ? 'RESTORED_EFFECTS_FAILED' : 'ROLLBACK_FAILED') :
        'The server could not save or render this page. Run incremental sync again.'
      await completeItem(job, item, 'FAILED', message)
    }
  } finally {
    clearInterval(renew)
    await leased(db, job).update({
      status: db.raw('CASE WHEN ?? = ? THEN ? ELSE ?? END', ['status', 'PAUSING', 'PAUSED', 'status']),
      leaseOwner: null,
      leaseUntil: 0
    })
  }
}

module.exports = { available, previewInitialization, previewRollback: rollback.preview, startRollback, start, retry, control, listJobs, getJob, getIssues, getResults, runNext }

const { digest } = require('./content')
const { fingerprint, published } = require('./page-state')

/* global WIKI */

async function originalJob(db, id) {
  const job = await db('pageTranslationJobs').where({ id, mode: 'INITIALIZE' }).first()
  if (!job || !job.finishedAt || !['COMPLETED', 'COMPLETED_WITH_ISSUES', 'FAILED', 'STOPPED'].includes(job.status)) {
    throw new Error('Select a finished initialization task.')
  }
  return job
}

async function inspect(db, job, item) {
  if (item.writeResult === 'CREATED') {
    return { reason: 'CREATED' }
  }
  if (item.writeResult !== 'RETRANSLATED' || item.state !== 'DONE' || item.result !== 'RETRANSLATED') {
    return { reason: 'INCOMPLETE' }
  }
  if (!item.targetPageId) {
    return { reason: 'MOVED_OR_MISSING' }
  }
  const writes = await db('pageTranslationItems as i')
    .join('pageTranslationJobs as j', 'j.id', 'i.jobId')
    .where({ 'i.targetPageId': item.targetPageId, 'i.kind': 'PAGE' })
    .whereNot('j.id', job.id).whereNotNull('i.writeResult')
    .where(builder => builder.whereNull('j.finishedAt').orWhere('j.finishedAt', '>=', job.createdAt))
    .select('j.rollbackOf', 'i.writeResult')
  if (writes.some(row => row.rollbackOf === job.id && row.writeResult === 'RESTORED')) {
    return { reason: 'ALREADY_RESTORED' }
  }
  if (writes.length) {
    return { reason: 'OTHER_TASK' }
  }
  const target = await WIKI.models.pages.getPageFromDb(item.targetPageId, db)
  if (!target || target.isPrivate || target.localeCode !== job.targetLocale || target.path !== item.path || target.hash !== item.previousHash) {
    return { reason: 'MOVED_OR_MISSING' }
  }
  if (target.authorId !== job.userId || fingerprint(target) !== item.targetFingerprint) {
    return { reason: 'CHANGED' }
  }
  const binding = await db('pageTranslations').where({ targetPageId: target.id }).first()
  if (!binding || binding.pendingItemId || binding.sourcePageId !== item.pageId || binding.sourceLocale !== job.sourceLocale ||
    binding.targetLocale !== job.targetLocale || binding.targetFingerprint !== item.targetFingerprint) {
    return { reason: 'BINDING_CHANGED' }
  }

  // A later save can produce identical text. Check the revision chain as well as the fingerprint.
  const history = db('pageHistory').where({ pageId: target.id })
  if (item.previousVersionId) {
    history.where('id', '>=', item.previousVersionId)
  } else {
    history.where('createdAt', '>=', job.createdAt)
  }
  const revisions = await history.orderBy('id', 'desc').limit(2)
  if (revisions.length > 1) {
    return { reason: item.previousVersionId ? 'CHANGED' : 'HISTORY_AMBIGUOUS' }
  }
  const version = revisions[0]
  if (!version || (item.previousVersionId && version.id !== item.previousVersionId)) {
    return { reason: 'HISTORY_MISSING' }
  }
  if (version.action !== 'updated' || version.createdAt < job.createdAt || version.createdAt > job.finishedAt ||
    !version.authorId || !version.editorKey || !version.versionDate || (!item.previousVersionId && version.versionDate >= job.createdAt) ||
    version.path !== item.previousPath || version.path !== target.path || version.hash !== item.previousHash ||
    version.isPrivate || version.localeCode !== job.targetLocale || version.contentType !== item.previousContentType ||
    published(version) !== !!item.previousPublished || !version.content || !version.content.trim()) {
    return { reason: 'HISTORY_MISMATCH' }
  }
  let tags
  try {
    tags = JSON.parse(binding.targetTags)
  } catch (err) {
    return { reason: 'TAGS_MISSING' }
  }
  if (!Array.isArray(tags) || !tags.every(tag => target.tags.some(current => current.tag === tag))) {
    return { reason: 'TAGS_MISSING' }
  }
  const proof = digest([job.id, item.id, item.targetPageId, item.targetFingerprint, tags, version])
  return { reason: 'READY', version, tags, proof, target }
}

async function preview(jobId, db = WIKI.models.knex) {
  const job = await originalJob(db, jobId)
  const items = await db('pageTranslationItems').where({ jobId, kind: 'PAGE' })
    .whereIn('writeResult', ['RETRANSLATED', 'CREATED']).orderBy('id')
  const rows = []
  for (const item of items) {
    const { reason, version, proof } = await inspect(db, job, item)
    rows.push({
      pageId: item.pageId,
      targetPageId: item.targetPageId,
      path: item.path,
      reason,
      originalTitle: version && version.title,
      versionDate: version && version.versionDate,
      proof
    })
  }
  return { job, items: rows, confirmation: digest([jobId, rows.map(row => [row.pageId, row.reason, row.proof])]) }
}

async function restore(trx, job, item, user) {
  const { pages } = WIKI.models
  await pages.lockPageLocales(trx, [job.targetLocale])
  await pages.lockPageRecords(trx, [item.targetPageId])
  const original = await originalJob(trx, job.rollbackOf)
  const sourceItem = await trx('pageTranslationItems').where({ jobId: original.id, pageId: item.pageId, kind: 'PAGE' }).first()
  const checked = sourceItem ? await inspect(trx, original, sourceItem) : { reason: 'HISTORY_MISSING' }
  if (checked.reason !== 'READY' || checked.proof !== item.rollbackProof) {
    const message = checked.reason === 'READY' ? 'HISTORY_MISMATCH' : checked.reason
    await trx('pageTranslationItems').where({ id: item.id }).update({ state: 'DONE', result: 'SKIPPED', message })
    return null
  }
  const { version, target, tags } = checked
  await pages.updatePageRecord({
    id: target.id,
    user,
    locale: version.localeCode,
    path: version.path,
    title: version.title,
    description: version.description,
    content: version.content,
    editor: version.editorKey,
    contentType: version.contentType,
    isPublished: published(version),
    publishStartDate: version.publishStartDate,
    publishEndDate: version.publishEndDate,
    tags,
    action: 'restored'
  }, trx, true)
  await trx('pages').where({ id: target.id }).update({ authorId: version.authorId })
  await trx('pageTranslations').where({ targetPageId: target.id, sourcePageId: item.pageId, targetLocale: job.targetLocale }).delete()
  const saved = await pages.getPageFromDb(target.id, trx)
  if (!saved) {
    throw new Error('Restored page could not be loaded.')
  }
  const fields = {
    state: 'FINALIZING',
    writeResult: 'RESTORED',
    previousVersionId: version.id,
    targetFingerprint: fingerprint(saved),
    previousPath: target.path,
    previousHash: target.hash,
    previousContentType: target.contentType,
    previousPublished: published(target)
  }
  await trx('pageTranslationItems').where({ id: item.id }).update(fields)
  return { ...item, ...fields }
}

module.exports = { preview, restore }

const { isTranslationTargetDisabled } = require('../../modules/page-translation/target-language')
const graphHelper = require('../../helpers/graph')
const jobs = require('../../modules/page-translation/jobs')

module.exports = {
  Query: {
    pageTranslation: () => ({})
  },
  Mutation: {
    pageTranslation: () => ({})
  },
  PageTranslationQuery: {
    available: () => jobs.available(),
    jobs: (obj, { beforeId }) => jobs.listJobs(beforeId),
    rollbackPreview: (obj, { jobId }) => jobs.previewRollback(jobId),
    job: (obj, { id }) => jobs.getJob(id),
    results: (obj, { jobId, result, page }) => jobs.getResults(jobId, page, result),
    initializationPreview: (obj, args) => jobs.previewInitialization(args)
  },
  PageTranslationMutation: {
    async control(obj, args) {
      try {
        const job = await jobs.control(args)
        return { responseResult: graphHelper.generateSuccess(), jobId: job.id }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },
    async start(obj, args, { req }) {
      try {
        const job = await jobs.start({ ...args, userId: req.user.id })
        return { responseResult: graphHelper.generateSuccess(), jobId: job.id }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },
    async rollback(obj, args, { req }) {
      try {
        const job = await jobs.startRollback({ ...args, userId: req.user.id })
        return { responseResult: graphHelper.generateSuccess(), jobId: job.id }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },
    async retry(obj, args, { req }) {
      try {
        const job = await jobs.retry({ ...args, userId: req.user.id })
        return { responseResult: graphHelper.generateSuccess(), jobId: job.id }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    }
  },
  PageTranslationJob: {
    issues: ({ id }, { page }) => jobs.getIssues(id, page)
  },
  PageTranslationResultItem: {
    retryable: ({ kind, result, mode, targetLocale }) => kind === 'PAGE' && result === 'FAILED' &&
      mode !== 'ROLLBACK' && !isTranslationTargetDisabled(targetLocale)
  }
}

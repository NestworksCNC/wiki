<template lang='pug'>
  v-card.wiki-form
    v-toolbar(color='primary', dark, dense, flat)
      v-toolbar-title.subtitle-1 {{ label('title') }}
    v-card-text
      v-alert(v-if='configured === false', type='info', text, dense)
        | {{ label('configuration') }}
      v-alert(v-else-if='locales.length < 2', type='info', text, dense)
        | {{ label('installLanguages') }}
      v-alert(v-else-if='!allowedTargets.length', type='info', text, dense)
        | {{ label('noTargetLanguage') }}
      v-layout(row, wrap)
        v-flex(xs12, sm6, data-cy='translation-source')
          v-select(
            v-model='sourceLocale'
            :items='locales'
            item-value='code'
            item-text='nativeName'
            :label='label("source")'
            :disabled='!!starting || !!initializationPreview'
            outlined
            dense
            hide-details
          )
        v-flex(xs12, sm6, data-cy='translation-target')
          v-select(
            v-model='targetLocale'
            :items='targetLanguages'
            item-disabled='isTranslationTargetDisabled'
            :disable-lookup='targetLanguages.length !== allowedTargets.length'
            item-value='code'
            item-text='nativeName'
            :label='label("target")'
            :disabled='!!starting || !!initializationPreview'
            outlined
            dense
            hide-details
          )
      .d-flex.flex-wrap.mt-2
        v-btn.mr-2.mt-1(
          color='primary'
          depressed
          :disabled='!canStart'
          :loading='starting === "INITIALIZE"'
          data-cy='translation-initialize'
          @click='previewInitialization'
        ) {{ label('INITIALIZE') }}
        v-btn.mt-1(
          color='primary'
          outlined
          :disabled='!canStart'
          :loading='starting === "INCREMENTAL"'
          data-cy='translation-incremental'
          @click='start("INCREMENTAL")'
        ) {{ label('INCREMENTAL') }}
      v-alert.mt-4.mb-0(v-if='error', type='error', text, dense) {{ error }}
      v-dialog(
        :value='!!initializationPreview'
        max-width='520'
        @input='!$event && (initializationPreview = null)'
      )
        v-card(v-if='initializationPreview', data-cy='translation-confirmation')
          v-card-title {{ label('INITIALIZE') }}
          v-card-text
            p.mb-3 {{ localeName(initializationPreview.sourceLocale) }} → {{ localeName(initializationPreview.targetLocale) }}
            v-alert(
              color='error'
              :type='willOverwrite ? "error" : "info"'
              :role='willOverwrite ? "alert" : "status"'
              border='left'
              text
            )
              strong.text-h6.font-weight-bold {{ label('overwritePreview', { pageCount: initializationPreview.retranslationCount, targetLanguage: localeName(initializationPreview.targetLocale) }) }}
            p(v-if='willOverwrite') {{ label('overwriteHistory') }}
            p.mb-0 {{ label('createMissingTranslations') }}
          v-card-actions.flex-wrap.justify-end
            v-btn(text, data-cy='translation-cancel', @click='initializationPreview = null') {{ $t('common:actions.cancel') }}
            v-btn(
              :color='willOverwrite ? "error" : "primary"'
              depressed
              data-cy='translation-confirm'
              @click='confirmInitialization'
            ) {{ willOverwrite ? label('confirmOverwrite', { pageCount: initializationPreview.retranslationCount }) : label('confirmInitialization') }}
      template(v-if='job')
        v-divider.my-4
        v-select(
          v-if='jobs.length > 1'
          v-model='selectedId'
          :items='jobs'
          item-value='id'
          :item-text='jobName'
          :label='label("tasks")'
          outlined
          dense
          hide-details
        )
        v-btn.mt-1(v-if='moreJobs', small, text, :loading='loadingOlder', @click='loadOlder') {{ label('olderJobs') }}
        .mt-2(data-cy='translation-progress', aria-live='polite')
          .d-flex.flex-wrap.align-center
            strong.mr-2 {{ jobName(job) }}
            span.ml-auto {{ label(job.status) }} · {{ job.processed }} / {{ job.total }}
          v-progress-linear.mt-2(
            :value='progress'
            :indeterminate='canPause && (!job.prepared || job.processed === job.total)'
            :aria-label='label("progress")'
          )
          .body-2.mt-2(v-if='canPause && job.prepared && job.processed === job.total') {{ label('refreshLinks') }}
          .error--text.mt-2(v-if='job.message') {{ job.message }}
        .d-flex.flex-wrap.mt-2(v-if='canTerminate')
          v-btn.mr-2(v-if='canPause', small, outlined, :disabled='!!starting', data-cy='translation-pause', @click='controlJob("PAUSE")') {{ label('pause') }}
          v-btn.mr-2(v-if='job.status === "PAUSED"', small, outlined, :disabled='!!starting', data-cy='translation-resume', @click='controlJob("RESUME")') {{ label('resume') }}
          v-btn(small, outlined, color='error', :disabled='!!starting', data-cy='translation-stop', @click='stopJobId = job.id') {{ label('terminate') }}
        v-dialog(:value='stopJobId === job.id && canTerminate', max-width='460', @input='!$event && (stopJobId = null)')
          v-card(v-if='stopJobId === job.id && canTerminate')
            v-card-title {{ label('confirmStop') }}
            v-card-text
              p {{ jobName(job) }}
              p.mb-0 {{ label('stopExplanation') }}
            v-card-actions
              v-spacer
              v-btn(text, data-cy='translation-stop-cancel', @click='stopJobId = null') {{ $t('common:actions.cancel') }}
              v-btn(color='error', depressed, data-cy='translation-stop-confirm', @click='controlJob("TERMINATE")') {{ label('confirmStop') }}
        admin-page-translation-rollback(
          v-if='job.mode === "INITIALIZE" && !active(job)'
          :key='job.id'
          :job-id='job.id'
          :name='jobName(job)'
          :busy='pairInProgress(job.sourceLocale, job.targetLocale)'
          :label='label'
          @started='refresh'
        )
        .d-flex.flex-wrap.mt-2(v-if='job.prepared', role='group', :aria-label='label("resultFilter")')
          v-btn.mr-1.mb-1(
            v-for='(counter, result) in visibleCounters'
            :key='result'
            small
            :text='resultFilter !== result'
            :outlined='resultFilter === result'
            :color='resultFilter === result ? "primary" : undefined'
            :aria-pressed='resultFilter === result ? "true" : "false"'
            :data-cy='"translation-result-" + result'
            @click='selectResult(result)'
          ) {{ label(counter) }} {{ job[counter] }}
          v-btn.mb-1(
            v-if='job.issueCount'
            small
            :text='!!resultFilter'
            :outlined='!resultFilter'
            :color='!resultFilter ? "primary" : undefined'
            :aria-pressed='resultFilter ? "false" : "true"'
            data-cy='translation-result-issues'
            @click='selectResult(null)'
          ) {{ label('allIssues') }}
        template(v-if='resultFilter || job.issueCount')
          p.body-2.mt-3.mb-0(v-if='!resultCount', role='status', data-cy='translation-results-empty') {{ label('noResults') }}
          p.body-2.mt-3.mb-0(v-else-if='!currentResults', role='status') {{ label('loadingResults') }}
          p.error--text.mt-3.mb-0(v-else-if='currentResults.error', role='alert') {{ label('resultsUnavailable') }}
          v-simple-table.mt-3(v-else, dense, data-cy='translation-results')
            template(v-slot:default)
              thead
                tr
                  th {{ label('path') }}
                  th {{ label('result') }}
                  th {{ label('reason') }}
              tbody
                tr(v-for='item in currentResults.rows', :key='item.id')
                  td {{ item.path }}
                  td {{ label(visibleCounters[item.result]) }}
                  td
                    .d-flex.flex-wrap.align-center
                      span {{ itemMessage(item) }}
                      v-btn.ml-2(
                        v-if='item.retryable'
                        color='primary'
                        small
                        text
                        :disabled='!canRetry'
                        :loading='retryingItemId === item.id'
                        :aria-label='label("retryPage", { path: item.path })'
                        data-cy='translation-retry-page'
                        @click='retryPage(item)'
                      ) {{ label('retry') }}
          v-pagination.mt-2(
            v-if='resultCount > 25'
            v-model='resultPage'
            :length='Math.ceil(resultCount / 25)'
            :total-visible='6'
            data-cy='translation-results-pages'
          )
</template>

<script>
import AdminPageTranslationRollback from './admin-page-translation-rollback.vue'
import jobsQuery from 'gql/admin/locale/page-translation-query-jobs.gql'
import resultsQuery from 'gql/admin/locale/page-translation-query-results.gql'
import previewQuery from 'gql/admin/locale/page-translation-query-preview.gql'
import startMutation from 'gql/admin/locale/page-translation-mutation-start.gql'
import retryMutation from 'gql/admin/locale/page-translation-mutation-retry.gql'
import controlMutation from 'gql/admin/locale/page-translation-mutation-control.gql'

const english = {
  rollback: 'Roll back full retranslations',
  ROLLBACK: 'Retranslation rollback',
  restored: 'Restored',
  olderJobs: 'Load older tasks',
  originalTitle: 'Original title',
  originalVersion: 'Original version',
  previewAgain: 'Refresh preview',
  rollbackCounts: 'Ready to restore {{ready}} · New pages to keep {{kept}} · Skipped {{skipped}}',
  confirmRollback: 'Restore {{count}} pages',
  rollbackChanged: 'The pages have changed. Refresh the preview before confirming.',
  rollbackPreviewError: 'Could not load the rollback preview.',
  rollbackSubmitError: 'Could not confirm the rollback. Check the task list before trying again.',
  rollback_READY: 'Ready to restore',
  rollback_CREATED: 'New page from this task, kept',
  rollback_CHANGED: 'Edited after translation',
  rollback_ALREADY_RESTORED: 'Already restored',
  rollback_BINDING_CHANGED: 'Translation ownership or sync state changed',
  rollback_OTHER_TASK: 'Another task wrote to this page',
  rollback_MOVED_OR_MISSING: 'Page moved, removed or its identity changed',
  rollback_HISTORY_MISSING: 'Original revision unavailable',
  rollback_HISTORY_AMBIGUOUS: 'Multiple revisions since the task started',
  rollback_HISTORY_MISMATCH: 'The revision does not match the overwritten page',
  rollback_INCOMPLETE: 'The original write did not finish normally',
  rollback_TAGS_MISSING: 'Original page tags cannot be verified',
  rollback_EDITED_AFTER_RESTORE: 'The page changed after restoration. Remaining publishing steps were skipped.',
  rollback_RESTORED_EFFECTS_FAILED: 'Original saved. Publishing the restored page failed.',
  rollback_ROLLBACK_FAILED: 'Could not complete this rollback step.',
  title: 'Document translation',
  source: 'Source language',
  target: 'Target language',
  configuration: 'Enable online mode and set gemini.apiKey and gemini.model in config.yml.',
  noTargetLanguage: 'Select another source or install a target language other than English or Chinese.',
  installLanguages: 'Install at least two languages to translate documents.',
  overwritePreview: 'Original {{targetLanguage}} pages to overwrite · {{pageCount}}',
  overwriteHistory: 'New translations will replace the current content of these pages. You can view the originals in page history.',
  createMissingTranslations: 'Pages without a translation will get a new one.',
  confirmOverwrite: 'Confirm overwrite ({{pageCount}})',
  confirmInitialization: 'Start initialization',
  previewError: 'Could not load the initialization preview.',
  previewChanged: 'The pages to retranslate have changed. Open the preview again and confirm the updated count.',
  otherModeRunning: 'A translation task is running for this language pair. Try again when it finishes.',
  initializationNeeded: 'Run initialization to translate this page.',
  tasks: 'Translation tasks',
  progress: 'Translation progress',
  refreshLinks: 'Refreshing document links',
  resultFilter: 'Filter translation results',
  allIssues: 'All issues',
  noResults: 'No pages with this result.',
  loadingResults: 'Loading translation results…',
  resultsUnavailable: 'Could not load translation results.',
  path: 'Page path',
  result: 'Result',
  reason: 'Details',
  unavailable: 'Could not load translation progress.',
  startError: 'Could not start the translation task.',
  retry: 'Retry',
  retryPage: 'Retry {{path}}',
  retryError: 'Could not retry this page.',
  INITIALIZE: 'Initialize translation',
  INCREMENTAL: 'Sync changed translations',
  RETRY: 'Retry page translation',
  QUEUED: 'Queued',
  RUNNING: 'Running',
  PAUSING: 'Pausing after the current step',
  PAUSED: 'Paused',
  STOPPING: 'Stopping',
  STOPPED: 'Terminated',
  pause: 'Pause',
  resume: 'Resume',
  terminate: 'Terminate',
  confirmStop: 'Confirm termination',
  stopExplanation: 'The current step will finish and completed pages will be kept. Termination is permanent.',
  controlError: 'Could not update the task. Check its current status.',
  COMPLETED: 'Completed',
  COMPLETED_WITH_ISSUES: 'Completed with issues',
  FAILED: 'Failed',
  created: 'Created',
  retranslated: 'Retranslated',
  updated: 'Updated',
  skipped: 'Skipped',
  needsInitialization: 'Needs initialization',
  conflicts: 'Conflicts',
  failed: 'Failed'
}
const chinese = {
  rollback: '回退本次全文重译',
  ROLLBACK: '全文重译回退',
  restored: '已恢复',
  olderJobs: '加载更早任务',
  originalTitle: '原稿标题',
  originalVersion: '原稿版本时间',
  previewAgain: '重新预览',
  rollbackCounts: '可恢复 {{ready}} 篇 · 保留新建 {{kept}} 篇 · 跳过 {{skipped}} 篇',
  confirmRollback: '确认恢复 {{count}} 篇',
  rollbackChanged: '页面状态已变化，请重新预览并确认。',
  rollbackPreviewError: '无法读取回退预览。',
  rollbackSubmitError: '未能确认回退结果，请先查看任务列表。',
  rollback_READY: '可恢复',
  rollback_CREATED: '本次新建，保留页面',
  rollback_CHANGED: '翻译后有编辑，已跳过',
  rollback_ALREADY_RESTORED: '此前已恢复',
  rollback_BINDING_CHANGED: '翻译关联已变化或有写入待完成',
  rollback_OTHER_TASK: '其他任务也写入过此页',
  rollback_MOVED_OR_MISSING: '页面已移动、删除或身份已变化',
  rollback_HISTORY_MISSING: '找不到原稿历史版本',
  rollback_HISTORY_AMBIGUOUS: '任务开始后存在多个历史版本，无法唯一确认原稿',
  rollback_HISTORY_MISMATCH: '历史版本与被覆盖的页面记录不符',
  rollback_INCOMPLETE: '原任务的页面写入未正常完成',
  rollback_TAGS_MISSING: '无法核实原稿标签',
  rollback_EDITED_AFTER_RESTORE: '原稿写回后页面又有编辑，已停止后续刷新。',
  rollback_RESTORED_EFFECTS_FAILED: '原稿已写回，刷新页面或发布到存储时失败',
  rollback_ROLLBACK_FAILED: '本页的回退步骤未完成',
  title: '文档翻译',
  source: '源语言',
  target: '目标语言',
  configuration: '请启用在线模式，并在服务端 config.yml 中设置 gemini.apiKey 和 gemini.model。',
  noTargetLanguage: '当前没有可用的目标语言。请选择其他源语言，或安装中英文以外的目标语言。',
  installLanguages: '安装至少两种语言后即可翻译文档。',
  overwritePreview: '预计覆盖 {{pageCount}} 篇「{{targetLanguage}}」原稿',
  overwriteHistory: '新译文将替换这些页面的现有内容。覆盖前的原稿可在页面历史中查看。',
  createMissingTranslations: '尚无译文的页面会生成新译文。',
  confirmOverwrite: '确认覆盖 {{pageCount}} 篇',
  confirmInitialization: '确认并开始初始化',
  previewError: '无法加载初始化预览。',
  previewChanged: '待重译的页面已发生变化，请重新预览并确认。',
  otherModeRunning: '这组语言已有翻译任务在运行，请在任务结束后重试。',
  initializationNeeded: '可以运行初始化翻译处理此页面。',
  tasks: '翻译任务',
  progress: '翻译进度',
  refreshLinks: '正在刷新文档链接',
  resultFilter: '筛选翻译结果',
  allIssues: '全部异常',
  noResults: '此分类暂无页面。',
  loadingResults: '正在加载翻译结果…',
  resultsUnavailable: '暂时无法读取翻译结果。',
  path: '页面路径',
  result: '结果',
  reason: '详情',
  unavailable: '暂时无法读取翻译进度。',
  startError: '无法启动翻译任务。',
  retry: '重试',
  retryPage: '重试 {{path}}',
  retryError: '无法重试此页面。',
  INITIALIZE: '初始化翻译',
  INCREMENTAL: '增量同步翻译',
  RETRY: '单篇重试',
  QUEUED: '排队中',
  RUNNING: '运行中',
  PAUSING: '正在暂停，等待当前步骤完成',
  PAUSED: '已暂停',
  STOPPING: '正在终止',
  STOPPED: '已终止',
  pause: '暂停',
  resume: '继续',
  terminate: '终止',
  confirmStop: '确认终止任务',
  stopExplanation: '当前步骤会执行完毕，已完成的页面会保留。终止后无法继续此任务。',
  controlError: '操作失败，请查看任务的当前状态。',
  COMPLETED: '已完成',
  COMPLETED_WITH_ISSUES: '已完成，有待处理页面',
  FAILED: '失败',
  created: '新建',
  retranslated: '全文重译',
  updated: '更新',
  skipped: '跳过',
  needsInitialization: '待初始化',
  conflicts: '冲突',
  failed: '失败'
}

export default {
  components: { AdminPageTranslationRollback },
  props: {
    locales: { type: Array, required: true },
    defaultLocale: { type: String, required: true }
  },
  data() {
    return {
      sourceLocale: null,
      targetLocale: null,
      jobs: [],
      selectedId: null,
      moreJobs: false,
      historyExpanded: false,
      loadingOlder: false,
      configured: null,
      resultFilter: null,
      resultPage: 1,
      resultResponse: null,
      initializationPreview: null,
      stopJobId: null,
      starting: '',
      retryingItemId: null,
      error: '',
      counters: {
        CREATED: 'created',
        RETRANSLATED: 'retranslated',
        UPDATED: 'updated',
        SKIPPED: 'skipped',
        NEEDS_INIT: 'needsInitialization',
        CONFLICT: 'conflicts',
        FAILED: 'failed'
      }
    }
  },
  computed: {
    canPause() {
      return this.job && ['QUEUED', 'RUNNING'].includes(this.job.status)
    },
    canTerminate() {
      return this.canPause || (this.job && ['PAUSING', 'PAUSED'].includes(this.job.status))
    },
    willOverwrite() {
      return !!this.initializationPreview && this.initializationPreview.retranslationCount > 0
    },
    visibleCounters() {
      return this.job.mode === 'ROLLBACK' ? { RESTORED: 'restored', SKIPPED: 'skipped', CONFLICT: 'conflicts', FAILED: 'failed' } : this.counters
    },
    job() {
      return this.jobs.find(job => job.id === this.selectedId)
    },
    targetLanguages() {
      return this.locales.filter(locale => locale.code !== this.sourceLocale)
    },
    allowedTargets() {
      return this.targetLanguages.filter(locale => !locale.isTranslationTargetDisabled)
    },
    canStart() {
      return this.canSubmit && this.sourceLocale && this.allowedTargets.some(locale => locale.code === this.targetLocale) &&
        !this.pairInProgress(this.sourceLocale, this.targetLocale)
    },
    canRetry() {
      return this.canSubmit && this.job && !this.pairInProgress(this.job.sourceLocale, this.job.targetLocale)
    },
    canSubmit() {
      return this.configured && !this.starting && !this.retryingItemId && !this.initializationPreview
    },
    progress() {
      if (this.job.total) {
        return 100 * this.job.processed / this.job.total
      }
      return this.active(this.job) || this.job.status === 'STOPPED' ? 0 : 100
    },
    resultCount() {
      return this.job ? this.job[this.resultFilter ? this.visibleCounters[this.resultFilter] : 'issueCount'] : 0
    },
    resultPageKey() {
      return this.job ? [this.job.id, this.resultFilter, this.resultPage].join('/') : ''
    },
    resultRequest() {
      return this.resultCount ? [this.resultPageKey, this.resultCount].join('/') : ''
    },
    currentResults() {
      return this.resultResponse && this.resultResponse.key === this.resultPageKey ? this.resultResponse : null
    }
  },
  watch: {
    locales: {
      immediate: true,
      handler() {
        this.applyLocaleDefaults()
      }
    },
    defaultLocale(value, previous) {
      if (!this.selectedId && this.sourceLocale === previous && this.locales.some(locale => locale.code === value)) {
        this.sourceLocale = value
      }
    },
    sourceLocale() {
      this.applyTargetDefault()
    },
    selectedId() {
      this.stopJobId = null
      this.selectResult(null)
    },
    resultRequest() {
      this.loadResults()
    }
  },
  mounted() {
    this.refresh()
    this.translationTimer = setInterval(() => this.refresh(), 3000)
  },
  beforeDestroy() {
    this.translationClosed = true
    clearInterval(this.translationTimer)
  },
  methods: {
    label(key, options) {
      const language = this.$i18n.i18next.language
      const defaults = /^zh(?:-|$)/i.test(language) ? chinese : english
      return this.$t('admin:locale.documentTranslation.' + key, { defaultValue: defaults[key] || key, ...options })
    },
    localeName(code) {
      const locale = this.locales.find(value => value.code === code)
      return locale ? locale.nativeName : code
    },
    jobName(job) {
      return this.localeName(job.sourceLocale) + ' → ' + this.localeName(job.targetLocale) + ' · ' +
        this.label(job.mode) + ' · ' + this.$moment(job.createdAt).format('L LT')
    },
    active(job) {
      return !job.finishedAt
    },
    pairInProgress(sourceLocale, targetLocale) {
      return this.jobs.some(job => this.active(job) && job.sourceLocale === sourceLocale && job.targetLocale === targetLocale)
    },
    applyLocaleDefaults() {
      if (!this.locales.some(locale => locale.code === this.sourceLocale)) {
        const source = this.locales.find(locale => locale.code === this.defaultLocale) || this.locales[0]
        this.sourceLocale = source ? source.code : null
      }
      this.applyTargetDefault()
    },
    applyTargetDefault() {
      if (!this.allowedTargets.some(locale => locale.code === this.targetLocale)) {
        this.targetLocale = this.allowedTargets.length ? this.allowedTargets[0].code : null
      }
    },
    itemMessage(item) {
      if (item.result === 'NEEDS_INIT') return this.label('initializationNeeded')
      if (this.job.mode === 'ROLLBACK' && item.message && /^[A-Z_]+$/.test(item.message)) {
        return this.label('rollback_' + item.message)
      }
      return item.message
    },
    async loadOlder() {
      if (this.loadingOlder || !this.moreJobs) return
      this.loadingOlder = true
      this.historyExpanded = true
      const beforeId = this.jobs[this.jobs.length - 1].id
      try {
        const { data } = await this.$apollo.query({ query: jobsQuery, variables: { beforeId }, fetchPolicy: 'no-cache' })
        const older = data.pageTranslation.jobs
        const ids = new Set(this.jobs.map(job => job.id))
        this.jobs = this.jobs.concat(older.filter(job => !ids.has(job.id)))
        this.moreJobs = older.length === 12
      } catch (err) {
        this.error = this.label('unavailable')
      } finally {
        this.loadingOlder = false
      }
    },
    async refresh(preferredId) {
      if (this.translationRefreshing && !preferredId) {
        return
      }
      const request = {}
      this.translationRefreshing = request
      try {
        const { data } = await this.$apollo.query({ query: jobsQuery, fetchPolicy: 'no-cache' })
        if (this.translationClosed || this.translationRefreshing !== request) {
          return
        }
        this.configured = data.pageTranslation.available
        const recent = data.pageTranslation.jobs
        if (this.historyExpanded) {
          const ids = new Set(recent.map(job => job.id))
          this.jobs = recent.concat(this.jobs.filter(job => !this.active(job) && !ids.has(job.id)))
        } else {
          this.jobs = recent
          this.moreJobs = recent.filter(job => !this.active(job)).length === 12
        }
        const selected = this.jobs.find(job => job.id === (preferredId || this.selectedId))
        if (selected) {
          this.selectedId = selected.id
        } else if (this.jobs.length) {
          const first = this.jobs[0]
          if (!this.selectedId && this.active(first)) {
            this.sourceLocale = first.sourceLocale
            this.targetLocale = first.targetLocale
            this.applyTargetDefault()
          }
          this.selectedId = first.id
        }
        if (this.error === this.label('unavailable')) {
          this.error = ''
        }
      } catch (err) {
        if (!this.translationClosed && this.translationRefreshing === request) {
          this.error = this.label('unavailable')
        }
      } finally {
        if (this.translationRefreshing === request) {
          this.translationRefreshing = null
        }
      }
    },
    selectResult(result) {
      if (this.resultFilter === result && this.resultPage === 1 && this.currentResults && this.currentResults.error) {
        this.resultResponse = null
        this.loadResults()
      }
      this.resultFilter = result
      this.resultPage = 1
    },
    async loadResults() {
      const request = { id: this.resultRequest, key: this.resultPageKey }
      this.pendingResults = request
      if (!request.id) {
        return
      }
      const variables = { jobId: this.job.id, result: this.resultFilter, page: this.resultPage - 1 }
      const isCurrent = () => !this.translationClosed && this.pendingResults === request && this.resultRequest === request.id
      try {
        const { data } = await this.$apollo.query({
          query: resultsQuery,
          variables,
          fetchPolicy: 'no-cache'
        })
        if (isCurrent()) {
          this.resultResponse = { key: request.key, rows: data.pageTranslation.results }
        }
      } catch (err) {
        if (isCurrent()) {
          this.resultResponse = { key: request.key, error: true }
        }
      }
    },
    async previewInitialization() {
      if (!this.canStart) {
        return
      }
      this.starting = 'INITIALIZE'
      this.error = ''
      const variables = { sourceLocale: this.sourceLocale, targetLocale: this.targetLocale }
      try {
        const { data } = await this.$apollo.query({ query: previewQuery, variables, fetchPolicy: 'no-cache' })
        if (!this.translationClosed) {
          this.initializationPreview = { ...variables, ...data.pageTranslation.initializationPreview }
        }
      } catch (err) {
        const reason = err.graphQLErrors && err.graphQLErrors[0]
        this.error = reason ? reason.message : this.label('previewError')
      } finally {
        this.starting = ''
      }
    },
    confirmInitialization() {
      const preview = this.initializationPreview
      if (preview) {
        this.initializationPreview = null
        return this.start('INITIALIZE', preview)
      }
    },
    async start(mode, { sourceLocale, targetLocale, confirmation } = this) {
      if (!this.canStart || sourceLocale !== this.sourceLocale || targetLocale !== this.targetLocale) {
        return
      }
      this.starting = mode
      try {
        await this.submitJob(startMutation, { mode, sourceLocale, targetLocale, confirmation }, 'start', 'startError')
      } finally {
        this.starting = ''
      }
    },
    async controlJob(action) {
      if (this.starting || !this.job) return
      const jobId = this.job.id
      if (action === 'TERMINATE' && this.stopJobId !== jobId) return
      this.stopJobId = null
      this.starting = action
      try {
        await this.submitJob(controlMutation, { jobId, action }, 'control', 'controlError')
      } finally {
        this.starting = ''
      }
    },
    async retryPage(item) {
      if (!this.canRetry || !item.retryable) {
        return
      }
      this.retryingItemId = item.id
      try {
        await this.submitJob(retryMutation, { jobId: this.job.id, itemId: item.id }, 'retry', 'retryError')
      } finally {
        this.retryingItemId = null
      }
    },
    async submitJob(mutation, variables, action, errorLabel) {
      this.error = ''
      try {
        const { data } = await this.$apollo.mutate({ mutation, variables })
        const { jobId, responseResult } = data.pageTranslation[action]
        if (responseResult.succeeded) {
          await this.refresh(jobId)
        } else if (responseResult.slug === 'InitializationPreviewRequired') {
          this.error = this.label('previewChanged')
        } else if (responseResult.slug === 'TranslationModeInProgress') {
          this.error = this.label('otherModeRunning')
        } else {
          this.error = responseResult.message || this.label(errorLabel)
        }
      } catch (err) {
        this.error = this.label(errorLabel)
      }
    }
  }
}
</script>

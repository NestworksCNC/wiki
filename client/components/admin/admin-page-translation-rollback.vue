<template lang='pug'>
  div
    v-btn.mt-2(outlined, small, color='primary', :loading='loading', data-cy='rollback-preview', @click='preview') {{ label('rollback') }}
    v-alert.mt-2(v-if='error && !plan', dense, text, type='error') {{ error }}
    v-dialog(:value='!!plan', max-width='850', :persistent='submitting', @input='!$event && close()')
      v-card(v-if='plan')
        v-card-title {{ label('rollback') }}
        v-card-text
          p {{ name }}
          p.font-weight-bold {{ label('rollbackCounts', { ready, kept, skipped: rows.length - ready - kept }) }}
          v-data-table(
            dense
            :headers='headers'
            :items='rows'
            item-key='path'
            :items-per-page='10'
            :footer-props='{ itemsPerPageOptions: [10, 25, 50] }'
            :no-data-text='label("noResults")'
          )
          v-alert.mt-2(v-if='error', type='error', text, dense) {{ error }}
        v-card-actions
          v-spacer
          v-btn(text, :disabled='submitting', @click='close') {{ $t('common:actions.cancel') }}
          v-btn(v-if='stale', color='primary', :loading='loading', @click='preview') {{ label('previewAgain') }}
          v-btn(v-else, color='primary', depressed, :disabled='!ready || busy', :loading='submitting', data-cy='rollback-confirm', @click='confirm') {{ label('confirmRollback', { count: ready }) }}
</template>

<script>
import rollbackPreview from 'gql/admin/locale/page-translation-query-rollback.gql'
import rollbackMutation from 'gql/admin/locale/page-translation-mutation-rollback.gql'

export default {
  props: {
    jobId: { type: String, required: true },
    name: { type: String, required: true },
    busy: { type: Boolean, required: true },
    label: { type: Function, required: true }
  },
  data() {
    return { plan: null, loading: false, submitting: false, error: '', stale: false }
  },
  computed: {
    ready() {
      return this.plan.items.filter(item => item.reason === 'READY').length
    },
    kept() {
      return this.plan.items.filter(item => item.reason === 'CREATED').length
    },
    rows() {
      return this.plan.items.map(item => ({
        path: item.path,
        title: item.originalTitle,
        date: item.versionDate && this.$moment(item.versionDate).format('L LTS'),
        reason: this.label('rollback_' + item.reason)
      }))
    },
    headers() {
      return ['path', 'originalTitle', 'originalVersion', 'reason'].map((key, index) => ({
        text: this.label(key), value: ['path', 'title', 'date', 'reason'][index]
      }))
    }
  },
  methods: {
    close() {
      this.plan = null
      this.error = ''
    },
    async preview() {
      if (this.loading || this.submitting) return
      this.loading = true
      this.error = ''
      try {
        const { data } = await this.$apollo.query({ query: rollbackPreview, variables: { jobId: this.jobId }, fetchPolicy: 'no-cache' })
        this.plan = data.pageTranslation.rollbackPreview
        this.stale = false
      } catch (err) {
        this.error = this.label('rollbackPreviewError')
      } finally {
        this.loading = false
      }
    },
    async confirm() {
      if (!this.plan || !this.ready || this.stale || this.busy || this.submitting) return
      this.submitting = true
      this.error = ''
      try {
        const { data } = await this.$apollo.mutate({
          mutation: rollbackMutation, variables: { jobId: this.jobId, confirmation: this.plan.confirmation }
        })
        const { jobId, responseResult } = data.pageTranslation.rollback
        if (responseResult.succeeded) {
          this.close()
          this.$emit('started', jobId)
        } else {
          this.stale = responseResult.slug === 'RollbackPreviewRequired'
          this.error = this.stale ? this.label('rollbackChanged') : responseResult.message
        }
      } catch (err) {
        this.error = this.label('rollbackSubmitError')
      } finally {
        this.submitting = false
      }
    }
  }
}
</script>

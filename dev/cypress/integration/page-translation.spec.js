describe('Document translation in the language admin', () => {
  it('previews the number of retranslations before starting a job and restores its progress', () => {
    const email = Cypress.env('ADMIN_EMAIL')
    const password = Cypress.env('ADMIN_PASSWORD')
    cy.request('POST', '/graphql', {
      query: 'mutation Login($username: String!, $password: String!) { authentication { login(username: $username, password: $password, strategy: "local") { jwt responseResult { succeeded } } } }',
      variables: { username: email, password }
    }).then(({ body }) => {
      expect(body.data.authentication.login.responseResult.succeeded).to.equal(true)
      cy.setCookie('jwt', body.data.authentication.login.jwt)
    })

    let job
    let rollbackSubmitted = false
    function mock(operation) {
      switch (operation.operationName) {
        case 'PageTranslationJobs':
          return { data: { pageTranslation: { available: true, jobs: job ? [job] : [] } } }
        case 'PageTranslationInitializationPreview':
          expect(operation.variables).to.deep.equal({ sourceLocale: 'zh', targetLocale: 'en' })
          return { data: { pageTranslation: { initializationPreview: { retranslationCount: 3, confirmation: 'preview-token' } } } }
        case 'PageTranslationRollbackPreview':
          expect(operation.variables.jobId).to.equal('translation-task')
          return { data: { pageTranslation: { rollbackPreview: {
            confirmation: 'rollback-token',
            items: [
              { path: 'guide', reason: 'READY', originalTitle: 'English manual', versionDate: '2025-03-04T00:00:00Z' },
              { path: 'after-edit', reason: 'CHANGED', originalTitle: null, versionDate: null },
              { path: 'brand-new', reason: 'CREATED', originalTitle: null, versionDate: null }
            ]
          } } } }
        case 'PageTranslationRollback':
          expect(operation.variables).to.deep.equal({ jobId: 'translation-task', confirmation: 'rollback-token' })
          rollbackSubmitted = true
          job = { ...job, id: 'rollback-task', mode: 'ROLLBACK', total: 3, processed: 3, created: 0, retranslated: 0, restored: 1, skipped: 2 }
          return { data: { pageTranslation: { rollback: { jobId: job.id, responseResult: { succeeded: true, slug: 'ok', message: null } } } } }
        case 'PageTranslationStart':
          expect(operation.variables).to.deep.equal({ mode: 'INITIALIZE', sourceLocale: 'zh', targetLocale: 'en', confirmation: 'preview-token' })
          job = {
            id: 'translation-task',
            mode: 'INITIALIZE',
            sourceLocale: 'zh',
            targetLocale: 'en',
            status: 'RUNNING',
            prepared: true,
            linksPrepared: false,
            createdAt: '2026-01-05T10:00:00Z',
            finishedAt: null,
            message: null,
            total: 5,
            processed: 1,
            created: 1,
            retranslated: 0,
            restored: 0,
            updated: 0,
            skipped: 0,
            needsInitialization: 0,
            conflicts: 0,
            failed: 0,
            issueCount: 0
          }
          return { data: { pageTranslation: { start: { jobId: job.id, responseResult: { succeeded: true, slug: 'ok', message: null } } } } }
        default:
          if (operation.query.includes('localization') && operation.query.includes('installDate')) {
            const locales = ['zh', 'en'].map(code => ({
              code,
              name: code === 'zh' ? 'Chinese' : 'English',
              nativeName: code === 'zh' ? '简体中文' : 'English',
              isInstalled: true,
              isRTL: false,
              createdAt: '2026-01-05T10:00:00Z',
              installDate: '2026-01-05T10:00:00Z',
              updatedAt: '2026-01-05T10:00:00Z',
              availability: 100
            }))
            return { data: { localization: { locales, config: { locale: 'zh', autoUpdate: false, namespacing: true, namespaces: ['zh', 'en'] } } } }
          }
      }
    }

    function visitLanguageAdmin() {
      cy.visit('/a/locale', {
        onBeforeLoad(win) {
          const fetch = win.fetch.bind(win)
          cy.stub(win, 'fetch').callsFake(async (url, options) => {
            if (!url.endsWith('/graphql')) {
              return fetch(url, options)
            }
            const operations = JSON.parse(options.body)
            const responses = operations.map(mock)
            const forwarded = operations.filter((operation, index) => !responses[index])
            if (forwarded.length) {
              const response = await fetch(url, { ...options, body: JSON.stringify(forwarded) })
              const remaining = await response.json()
              return new win.Response(JSON.stringify(responses.map(result => result || remaining.shift())), { headers: response.headers })
            }
            return new win.Response(JSON.stringify(responses), { headers: { 'Content-Type': 'application/json' } })
          })
        }
      })
    }

    visitLanguageAdmin()
    cy.get('[data-cy=translation-initialize]').should('be.enabled').click()
    cy.get('[data-cy=translation-confirmation]').should('be.visible').and('contain', '3')
    cy.get('[data-cy=translation-cancel]').click()
    cy.get('[data-cy=translation-confirmation]').should('not.exist')
    cy.then(() => expect(job).to.be.undefined)
    cy.get('[data-cy=translation-initialize]').should('be.enabled').click()
    cy.get('[data-cy=translation-confirmation]').should('be.visible').and('contain', '3')
    cy.get('[data-cy=translation-confirm]').click()
    cy.get('[data-cy=translation-progress]').should('contain', '1 / 5')
    cy.visit('/a')
    cy.then(() => {
      job = { ...job, processed: 3, created: 2, retranslated: 1 }
    })
    visitLanguageAdmin()
    cy.get('[data-cy=translation-progress]').should('contain', '3 / 5')
    cy.get('[data-cy=translation-incremental]').should('be.disabled')
    cy.then(() => {
      job = { ...job, status: 'COMPLETED', finishedAt: '2026-01-05T10:05:00Z', processed: 5 }
    })
    cy.get('[data-cy=rollback-preview]').click()
    cy.get('[data-cy=rollback-confirm]').should('be.enabled')
    cy.contains('English manual').should('be.visible')
    cy.contains('after-edit').should('be.visible')
    cy.contains('brand-new').should('be.visible')
    cy.then(() => expect(rollbackSubmitted).to.equal(false))
    cy.get('[data-cy=rollback-confirm]').click()
    cy.get('[data-cy=translation-result-RESTORED]').should('contain', '1')
    cy.then(() => expect(rollbackSubmitted).to.equal(true))
  })
})

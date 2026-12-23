describe('Wiki support chat', () => {
  const launcher = '#wiki-support button[aria-expanded]'
  const modal = '.ant-modal:visible'
  const human = /Talk to a person|转人工客服/
  const categories = [
    'Getting started with the C500',
    'Work area and fourth axis',
    'Spindle, accuracy and tooling',
    'Setup',
    'Tools'
  ].map((label, i) => ({ id: String(i), label, questions: [{ id: String(i), text: label }] }))
  let calls, language

  it('omits support from both standalone Wiki login pages', () => {
    for (const url of ['/login?all=1', '/login?legacy=1']) {
      cy.visit(url)
      cy.get('.login').should('be.visible')
      cy.get('#wiki-support, script[src^="/_assets/support/"], link[href^="/_assets/support/"]').should('not.exist')
    }
  })

  function openChat () {
    let waiting = false
    cy.visit('/', {
      onBeforeLoad (win) {
        // 清理存储时上一页可能重连，等新页面加载后再建立独立的访客环境。
        win.localStorage.removeItem('wiki.support.default.guest')
        calls = []
        const fetch = win.fetch.bind(win)
        win.fetch = async (url, opts) => {
          if (typeof url !== 'string' || !/^\/api\/(chat|auth)\//.test(url)) return fetch(url, opts)
          const path = url.split('?')[0]
          const reply = data => new win.Response(JSON.stringify(data))
          calls.push(path)
          switch (path) {
            case '/api/chat/session':
            case '/api/chat/session/switch':
              language = JSON.parse(opts.body).language
              return reply({ session_token: 'test-' + language, language })
            case '/api/chat/state':
              return reply({
                language,
                conversation: { id: 'conversation', status: waiting ? 'waiting_human' : 'ai' },
                support_state: { mode: waiting ? 'waiting' : 'ai', version: 1, can_cancel: true },
                messages: url.includes('after_seq=0') ? [
                  { id: 'question', message_seq: 1, message_type: 0, content: 'Existing question' }
                ] : [],
                next_after_seq: 1,
                has_more: false
              })
            case '/api/chat/suggestions':
              return reply({ recommended_questions: [], categories })
            case '/api/chat/events':
              return new win.Response(': connected\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
            case '/api/chat/presence':
              return reply({})
            case '/api/auth/login':
              return reply({ code: '0', data: { user_id: 'test-user', access_token: 'support-token' } })
            case '/api/chat/handoff':
              if (opts.headers.Authorization !== 'Bearer support-token' ||
                opts.headers['X-Chat-Session'] !== 'test-' + language) return new win.Response('', { status: 401 })
              waiting = true
              return reply({ id: 'conversation', version: 1, status: 'waiting_human' })
            default:
              throw new Error('Unexpected support request ' + path)
          }
        }
      }
    })
    cy.get(launcher).first().should('be.visible').then(() => {
      expect(calls).to.deep.equal([])
    }).click()
    cy.contains('#wiki-support', 'Existing question')
  }

  it('shows the header shadow immediately and wraps categories by label length', () => {
    openChat()
    const header = '#wiki-support section[role="dialog"] > header'
    cy.get(header).should('have.css', 'box-shadow').and('include', '4px 10px')
    const checkTopics = buttons => {
      expect(buttons).to.have.length(categories.length)
      const width = buttons[0].parentElement.clientWidth
      for (const button of buttons.slice(0, 3).toArray()) {
        expect(button.offsetWidth).to.equal(width)
        expect(button.offsetHeight).to.equal(32)
      }
      expect(buttons[3].offsetTop).to.equal(buttons[4].offsetTop)
    }
    cy.contains('#wiki-support h3', /^(Topics|问题分类)$/).parent().find('button').should(checkTopics)
    cy.viewport(375, 720)
    cy.contains('#wiki-support h3', /^(Topics|问题分类)$/).parent().find('button').should(checkTopics)
    cy.get(header + ' button[aria-expanded]').click()
    cy.contains(header + ' button', categories[0].label).parent().find('button').should(checkTopics)
  })

  it('keeps the draft on cancel and continues the same visitor conversation once on login', () => {
    openChat()
    cy.get('#wiki-support textarea').type('My draft')
    cy.get(modal).should('not.exist')
    cy.contains('#wiki-support button', human).click()
    cy.get(modal).find('button').first().click()
    cy.get(modal).should('not.exist')
    cy.get('#wiki-support textarea').should('have.value', 'My draft').then(() => {
      expect(calls).not.to.include('/api/auth/login')
      expect(calls).not.to.include('/api/chat/handoff')
    })
    cy.contains('#wiki-support button', human).click()
    cy.get(modal).within(() => {
      cy.get('input[type=email]').type('visitor@example.test')
      cy.get('input[type=password]').type('TestUser123')
      cy.get('input[type=checkbox]').check()
      cy.contains('button', /Join us|加入我们/).click()
    })
    cy.get(modal).should('not.exist')
    cy.get('#wiki-support textarea').should('have.value', 'My draft')
    cy.window().should(win => {
      expect(win.localStorage.getItem('wiki.support.account')).to.contain('test-user')
      expect(calls.filter(path => path === '/api/chat/handoff')).to.have.length(1)
      expect(calls.filter(path => path === '/api/chat/session')).to.have.length(1)
    })
    cy.getCookie('jwt').should('be.null')
  })

  it('confirms only across support languages and switches when collapsed', () => {
    openChat()
    let target
    cy.get(launcher).first().click()
    cy.window().then(win => {
      target = language === 'zh-CN' ? 'ja' : 'zh'
      return win.wikiSupport.beforeLanguageChange(language === 'zh-CN' ? 'zh-Hant' : 'de')
    }).should('equal', true)
    cy.window().then(win => { win.wikiSupport.beforeLanguageChange(target) })
    cy.contains(modal + ' button', /Cancel|取\s*消/).click()
    cy.get(modal).should('not.exist').then(() => {
      expect(calls).not.to.include('/api/chat/session/switch')
    })
    cy.window().then(win => { win.wikiSupport.beforeLanguageChange(target) })
    cy.contains(modal + ' button', /Change language|确认切换/).click()
    cy.get(modal).should('not.exist').then(() => {
      expect(calls.filter(path => path === '/api/chat/session/switch')).to.have.length(1)
      expect(language).to.equal(target === 'ja' ? 'en-US' : 'zh-CN')
    })
  })
})

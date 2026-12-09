const { translatePage } = require('../../../modules/page-translation/content')

function page(content, contentType = 'markdown') {
  return { title: '标题', description: '说明', content, contentType }
}

const messages = {
  标题: 'Title',
  说明: 'Description',
  第一段: 'First paragraph',
  第二段: 'Second paragraph',
  第二段修改: 'Revised second paragraph',
  第三段: 'Third paragraph',
  正文: 'Body',
  开始: 'Start',
  左边: 'Left',
  右边: 'Right',
  名字: 'Name',
  详情: 'Details',
  示例: 'Example'
}

function translator(requests) {
  return async segments => segments.map(segment => {
    requests.push(segment.text)
    return { id: segment.id, text: segment.text.replace(/\p{Script=Han}+/gu, value => messages[value] || value) }
  })
}

test('initial translation retains HTML markup, code, links and template expressions', async () => {
  const input = page('<p ID="intro">开始 <strong>正文</strong> {{name}}</p>\n<table><tr><td>左边</td><td>右边</td></tr></table><a href="/zh/home?q=a#intro">详情</a><pre>示例</pre>', 'html')
  const result = await translatePage(input, [], translator([]))

  expect(result.fields).toEqual({
    title: 'Title',
    description: 'Description',
    content: '<p ID="intro">Start <strong>Body</strong> {{name}}</p>\n<table><tr><td>Left</td><td>Right</td></tr></table><a href="/zh/home?q=a#intro">Details</a><pre>示例</pre>'
  })
})

test('translates Markdown shortcut and collapsed link labels while retaining reference IDs', async () => {
  const input = '[详情] / [名字][] / [开始][详情]\n\n[详情]: /zh/guide\n[名字]: /zh/name'
  const result = await translatePage(page(input), [], translator([]))
  expect(result.fields.content).toBe('[Details][详情] / [Name][名字] / [Start][详情]\n\n[详情]: /zh/guide\n[名字]: /zh/name')
})

test('protects inline HTML code and AsciiDoc literal paragraphs', async () => {
  const requests = []
  const markdown = await translatePage(page('开始 <code>示例</code> 正文'), [], translator(requests))
  expect(markdown.fields.content).toBe('Start <code>示例</code> Body')
  const asciidoc = await translatePage(page('开始\n\n  示例\n  正文\n\n正文', 'asciidoc'), [], translator(requests))
  expect(asciidoc.fields.content).toBe('Start\n\n  示例\n  正文\n\nBody')
})

test('only changed paragraphs are sent after insertion, reordering and deletion', async () => {
  const previous = await translatePage(page('第一段\n\n第二段\n\n第三段'), [], translator([]))
  const requests = []
  const result = await translatePage(page('第三段\n\n第二段修改'), previous.segments, translator(requests))
  expect(requests).toEqual(['第二段修改'])
  expect(result.fields.content).toBe('Third paragraph\n\nRevised second paragraph')

  requests.length = 0
  const added = await translatePage(page('第一段\n\n第三段\n\n第二段修改'), result.segments, translator(requests))
  expect(requests).toEqual(['第一段'])
  expect(added.fields.content).toBe('First paragraph\n\nThird paragraph\n\nRevised second paragraph')
})

test('retains Markdown block syntax, nested link destinations and inline code', async () => {
  const input = '# 标题 {#intro}\r\n\r\n> 开始 **正文**\r\n> [详情](/zh/a(b)) `示例`\r\n\r\n- 名字\r\n\r\n| 左边 | 右边 |\r\n| --- | --- |\r\n| 正文 | 示例 |\r\n\r\n```js\r\nconst s = "正文"\r\n```'
  const result = await translatePage(page(input), [], translator([]))
  expect(result.fields.content).toBe('# Title {#intro}\r\n\r\n> Start **Body**\r\n> [Details](/zh/a(b)) `示例`\r\n\r\n- Name\r\n\r\n| Left | Right |\r\n| --- | --- |\r\n| Body | Example |\r\n\r\n```js\r\nconst s = "正文"\r\n```')
})

test('translates AsciiDoc prose and table cells while preserving attributes and source blocks', async () => {
  const input = '= 标题\n:toc: left\n\n== 开始\n\n正文 link:/zh/home[详情]\n\n[cols="1,1"]\n|===\n|左边 |右边\n|===\n\n[source,js]\n----\nconst s = "正文"\n----'
  const result = await translatePage(page(input, 'asciidoc'), [], translator([]))
  expect(result.fields.content).toBe('= Title\n:toc: left\n\n== Start\n\nBody link:/zh/home[Details]\n\n[cols="1,1"]\n|===\n|Left |Right\n|===\n\n[source,js]\n----\nconst s = "正文"\n----')
})

test('rejects missing segments or changed placeholder order', async () => {
  const input = page('<p>开始 <em>正文</em></p>', 'html')
  await expect(translatePage(input, [], async () => [])).rejects.toThrow(/segments/i)
  await expect(translatePage(input, [], async segments => segments.map(segment => ({
    id: segment.id,
    text: 'Missing placeholder'
  })))).rejects.toThrow(/placeholder/i)
})

test('reports all input IDs as missing when the response is not an array', async () => {
  const input = { content: '<p>正文</p>', contentType: 'html' }
  await expect(translatePage(input, [], async () => ({ text: 'unexpected response' }))).rejects.toMatchObject({
    details: {
      batch: 1,
      expectedCount: 1,
      returnedCount: null,
      missingIds: [0],
      duplicateIds: [],
      unexpectedIds: [],
      invalidEntryCount: 0
    }
  })
})

test('model output is inserted as text and preserves document structure', async () => {
  const translate = async segments => segments.map(({ id }) => ({ id, text: '<b>hello</b>' }))
  const result = await translatePage(page('<p>正文</p>', 'html'), [], translate)
  expect(result.fields.content).toBe('<p>&lt;b&gt;hello&lt;/b&gt;</p>')
})

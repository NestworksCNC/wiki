const crypto = require('crypto')
const cheerio = require('cheerio')
const he = require('he')
const markdown = require('markdown-it')({ html: true })

const contentTypes = new Set(['html', 'markdown', 'asciidoc'])
const htmlBlocks = new Set('address article aside blockquote caption dd details div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header li main nav p section summary table td th tr ul ol'.split(' '))
const protectedHtmlTags = new Set('code kbd math pre samp script style svg textarea'.split(' '))
const templatePattern = /\{\{[\s\S]*?\}\}|\$\{[^{}]*\}|⟪\d+⟫/gu
const inlineCodePattern = /(\x60+)[\s\S]*?\1|<(code|kbd|math|pre|samp|script|style|svg|textarea)\b[^>]*>[\s\S]*?<\/\2\s*>/giu
const maxSegmentLength = 4000
const maxBatchLength = 12000

class TranslationSegmentMismatch extends Error {
  constructor(batchNumber, batch, result) {
    super('Gemini did not return the expected translation segments.')
    this.name = 'TranslationSegmentMismatch'
    const expectedIds = new Set(batch.map(({ id }) => id))
    const seenIds = new Set()
    const duplicateIds = new Set()
    const unexpectedIds = new Set()
    const entries = Array.isArray(result) ? result : null
    let invalidEntryCount = 0
    for (const entry of entries || []) {
      if (!entry || !Number.isSafeInteger(entry.id)) {
        invalidEntryCount++
        continue
      }
      if (typeof entry.text !== 'string') {
        invalidEntryCount++
      }
      if (seenIds.has(entry.id)) {
        duplicateIds.add(entry.id)
      }
      if (!expectedIds.has(entry.id)) {
        unexpectedIds.add(entry.id)
      }
      seenIds.add(entry.id)
    }
    this.details = {
      batch: batchNumber,
      expectedCount: batch.length,
      returnedCount: entries ? entries.length : null,
      missingIds: Array.from(expectedIds).filter(id => !seenIds.has(id)),
      duplicateIds: Array.from(duplicateIds),
      unexpectedIds: Array.from(unexpectedIds),
      invalidEntryCount
    }
  }
}

function digest(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function textRanges(text, offset, protectedRanges = []) {
  const ranges = []
  let start = 0
  const endPoints = protectedRanges.concat([[text.length, text.length]])
  for (const [left, right] of endPoints) {
    const value = text.slice(start, left)
    if (left > start && value.trim()) {
      ranges.push([offset + start + value.length - value.trimStart().length, offset + start + value.trimEnd().length])
    }
    start = Math.max(start, right)
  }
  return ranges
}

function protectedRanges(text, patterns) {
  return patterns.flatMap(pattern => Array.from(text.matchAll(pattern), match => [match.index, match.index + match[0].length]))
    .sort((a, b) => a[0] - b[0])
}

function htmlUnits(content) {
  const $ = cheerio.load(content, { sourceCodeLocationInfo: true }, false)
  const root = { kind: 'text', ranges: [], format: 'html' }
  const units = [root]
  function walk(node, unit) {
    if (protectedHtmlTags.has(node.name) || (node.attribs && /\bnotranslate\b/.test(node.attribs.class || ''))) {
      return
    }
    if (htmlBlocks.has(node.name)) {
      unit = { kind: node.name, ranges: [], format: 'html' }
      units.push(unit)
    }
    const loc = node.sourceCodeLocation
    if (node.type === 'text' && loc) {
      const text = content.slice(loc.startOffset, loc.endOffset)
      unit.ranges.push(...textRanges(text, loc.startOffset, protectedRanges(text, [templatePattern])))
    }
    if (loc && loc.attrs) {
      for (const [name, span] of Object.entries(loc.attrs)) {
        if (!['alt', 'title', 'aria-label'].includes(name)) {
          continue
        }
        const attr = content.slice(span.startOffset, span.endOffset).match(/=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))$/u)
        if (attr) {
          const unquoted = typeof attr[3] === 'string'
          const value = attr[1] || attr[2] || attr[3] || ''
          const offset = span.endOffset - value.length - (unquoted ? 0 : 1)
          units.push({
            kind: name,
            format: unquoted ? 'html-unquoted' : 'html',
            ranges: textRanges(value, offset, protectedRanges(value, [templatePattern]))
          })
        }
      }
    }
    for (const child of node.children || []) {
      walk(child, unit)
    }
  }
  walk($.root()[0], root)
  return units
}

function lineOffsets(content) {
  const offsets = [0]
  for (let index = content.indexOf('\n'); index >= 0; index = content.indexOf('\n', index + 1)) {
    offsets.push(index + 1)
  }
  offsets.push(content.length)
  return offsets
}

function markdownLinkRanges(text) {
  const ranges = []
  for (const match of text.matchAll(/\]\(/gu)) {
    let depth = 1
    for (let index = match.index + 2; index < text.length; index++) {
      if (text[index] === '\\') {
        index++
      } else if (text[index] === '(') {
        depth++
      } else if (text[index] === ')' && --depth === 0) {
        ranges.push([match.index, index + 1])
        break
      }
    }
  }
  return ranges
}

function referenceEdits(text, offset, references) {
  const edits = []
  if (!references) {
    return edits
  }
  const state = new markdown.inline.State(text, markdown, {}, [])
  const protectedSpans = protectedRanges(text, [inlineCodePattern, templatePattern, /\\\[/gu])
    .concat(markdownLinkRanges(text))
  for (let start = text.indexOf('['); start >= 0; start = text.indexOf('[', start + 1)) {
    if (protectedSpans.some(([left, right]) => start >= left && start < right)) {
      continue
    }
    const end = markdown.helpers.parseLinkLabel(state, start)
    if (end < 0) {
      continue
    }
    const label = text.slice(start + 1, end)
    start = end
    if (text[end + 1] === '[' && text[end + 2] !== ']') {
      const referenceEnd = markdown.helpers.parseLinkLabel(state, end + 1)
      if (referenceEnd >= 0) {
        start = referenceEnd
      }
      continue
    }
    if (text[end + 1] === '(' || !references[markdown.utils.normalizeReference(label)]) {
      continue
    }
    const collapsed = text.slice(end + 1, end + 3) === '[]'
    const at = offset + end + (collapsed ? 2 : 1)
    edits.push({ start: at, end: at, text: collapsed ? label : '[' + label + ']' })
    if (collapsed) {
      start += 2
    }
  }
  return edits
}

function inlineRanges(text, offset, format) {
  const syntax = [
    templatePattern,
    inlineCodePattern,
    /\\[^\p{L}\s]|https?:\/\/[^\s<>\]]+|<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*?)?\/?>/giu
  ]
  const markup = format === 'markdown' ?
    [/\{[^{}\r\n]+\}|\[\^[^\]\r\n]+\]|\]\[[^\]\r\n]*\]|[*_~[\]\x60|]|!(?=\[)|^:[ \t]*/gmu] :
    [/\{[\w-]+\}|(?:link|xref|image|footnote|kbd|btn|menu):{1,2}[^\s[]*(?=\[)|\[\[[^\]\r\n]+\]\]|\[#.*?\]|<<[^,>\r\n]+(?:,|>>)|[*_#[\]\x60|]|>>/gu]
  const ranges = protectedRanges(text, syntax.concat(markup))
  if (format === 'markdown') {
    ranges.push(...markdownLinkRanges(text))
    ranges.sort((a, b) => a[0] - b[0])
  }
  return textRanges(text, offset, ranges)
}

function markdownUnits(content) {
  const offsets = lineOffsets(content)
  const consumed = new Map()
  const units = []
  const env = {}
  let previousType
  for (const token of markdown.parse(content, env)) {
    if (token.map && token.type === 'html_block') {
      const start = offsets[token.map[0]]
      for (const unit of htmlUnits(content.slice(start, offsets[token.map[1]]))) {
        units.push({ ...unit, ranges: unit.ranges.map(([left, right]) => [left + start, right + start]) })
      }
    }
    if (token.map && token.type === 'inline') {
      const ranges = []
      const edits = []
      let row = token.map[0]
      for (const value of token.content.split('\n')) {
        for (; row < token.map[1]; row++) {
          const start = offsets[row]
          const line = content.slice(start, offsets[row + 1])
          const cursor = consumed.get(row) || 0
          const escaped = value.replace(/\|/g, '\\|')
          const literalIndex = line.indexOf(value, cursor)
          const raw = literalIndex < 0 ? escaped : value
          const index = literalIndex < 0 ? line.indexOf(escaped, cursor) : literalIndex
          if (index >= 0) {
            ranges.push(...inlineRanges(raw, start + index, 'markdown'))
            edits.push(...referenceEdits(raw, start + index, env.references))
            consumed.set(row, index + raw.length)
            row++
            break
          }
        }
      }
      units.push({ kind: previousType, ranges, edits, format: 'markdown' })
    }
    previousType = token.type
  }
  return units
}

function asciidocUnits(content) {
  const offsets = lineOffsets(content)
  const units = []
  let verbatim = ''
  let literal = false
  let table = ''
  let paragraph = null
  for (let index = 0; index < offsets.length - 1; index++) {
    const offset = offsets[index]
    const line = content.slice(offset, offsets[index + 1]).trimEnd()
    const delimiter = line.trim()
    if (!delimiter) {
      paragraph = null
      literal = false
      continue
    }
    if (verbatim) {
      if (delimiter === verbatim) {
        verbatim = ''
      }
      continue
    }
    if (/^(?:-{4,}|\.{4,}|\/{4,}|\+{4,})$/.test(delimiter)) {
      verbatim = delimiter
      paragraph = null
      literal = false
      continue
    }
    if (/^[|!:,]={3,}$/.test(delimiter)) {
      table = table ? '' : delimiter[0]
      paragraph = null
      continue
    }
    if (!table && (/^\[(?:literal|listing|source)(?:,|\])/i.test(delimiter) || (!paragraph && /^\s/.test(line)))) {
      literal = true
    }
    if (literal || /^(?:[:/[]|[a-z]+::|(?:--|={4,}|\*{4,}|_{4,}))/.test(delimiter)) {
      paragraph = null
      continue
    }
    if (table) {
      const cells = Array.from(line.matchAll(/(?<!\\)[|!:,]/g)).filter(match => match[0] === table)
      for (let cell = 0; cell < cells.length; cell++) {
        const start = cells[cell].index + 1
        const end = cell + 1 < cells.length ? cells[cell + 1].index : line.length
        const value = line.slice(start, end)
        units.push({ kind: 'cell', format: 'asciidoc', ranges: inlineRanges(value, offset + start, 'asciidoc') })
      }
      continue
    }
    const prefix = /^(\s*(?:=+|\*+|-|\.+|\d+\.|>)\s+|\.)/.exec(line)
    const start = prefix ? prefix[0].length : 0
    if (prefix || !paragraph) {
      paragraph = { kind: prefix ? 'label' : 'paragraph', ranges: [], format: 'asciidoc' }
      units.push(paragraph)
    }
    paragraph.ranges.push(...inlineRanges(line.slice(start), offset + start, 'asciidoc'))
    if (prefix) {
      paragraph = null
    }
  }
  return units
}

function contentUnits(content, type) {
  switch (type) {
    case 'html': return htmlUnits(content)
    case 'markdown': return markdownUnits(content)
    case 'asciidoc': return asciidocUnits(content)
    default: throw new Error('Unsupported document format.')
  }
}

function trimSegmentRanges(text, ranges) {
  const groups = [[]]
  let length = 0
  for (const [start, end] of ranges) {
    for (let cursor = start; cursor < end;) {
      let next = Math.min(end, cursor + maxSegmentLength)
      if (next < end && /[\uD800-\uDBFF]/u.test(text[next - 1])) {
        next--
      }
      const value = text.slice(cursor, next)
      const nonSpaceStart = cursor + value.length - value.trimStart().length
      const nonSpaceEnd = cursor + value.trimEnd().length
      if (nonSpaceEnd > nonSpaceStart) {
        if (length + value.length > maxSegmentLength) {
          groups.push([])
          length = 0
        }
        groups[groups.length - 1].push([nonSpaceStart, nonSpaceEnd])
        length += value.length
      }
      cursor = next
    }
  }
  return groups.filter(group => group.length > 0)
}

function buildSegments(fields, type, edits) {
  const units = contentUnits(fields.content, type).map(unit => ({ ...unit, field: 'content' }))
  for (const unit of units) {
    if (unit.edits) {
      edits.push(...unit.edits)
    }
  }
  for (const field of ['title', 'description']) {
    units.unshift({
      field,
      kind: field,
      format: 'plain',
      ranges: textRanges(fields[field], 0, protectedRanges(fields[field], [templatePattern]))
    })
  }
  return units.flatMap(unit => {
    const value = fields[unit.field]
    return trimSegmentRanges(value, unit.ranges).map(ranges => {
      const isHtml = unit.format.startsWith('html')
      const parts = ranges.map(([start, end]) => isHtml ? he.decode(value.slice(start, end)) : value.slice(start, end))
      const text = parts.map((part, index) => index ? '⟪' + index + '⟫' + part : part).join('')
      return { ...unit, ranges, text, key: digest([unit.kind, unit.format, text]) }
    }).filter(segment => /\p{L}/u.test(segment.text))
  })
}

function translatedParts(text, count) {
  const placeholders = Array.from(text.matchAll(/⟪(\d+)⟫/gu), match => Number(match[1]))
  if (placeholders.length !== count - 1 || placeholders.some((id, index) => id !== index + 1)) {
    throw new Error('Gemini changed a formatting placeholder.')
  }
  const parts = text.split(/⟪\d+⟫/gu).map(part => part.replace(/\s*[\r\n]+\s*/g, ' ').trim())
  if (!parts.some(Boolean)) {
    throw new Error('Gemini returned an empty segment.')
  }
  return parts
}

function encode(text, format) {
  switch (format) {
    case 'html': return he.escape(text)
    case 'html-unquoted': return he.escape(text).replace(/[\s\x60=]/g, char => '&#' + char.charCodeAt(0) + ';')
    case 'markdown': return text.replace(/[\\[\]_*<>\x60~|{}]/g, '\\$&').replace(/^([#+>-]|[0-9]+[.)])(?=\s)/u, '\\$1')
    case 'asciidoc': return text.replace(/[&<>[\]_*#{}\x60|]/g, char => '&#' + char.charCodeAt(0) + ';')
    default: return text
  }
}

async function translatePage(page, previous, translate) {
  const fields = { title: page.title || '', description: page.description || '', content: page.content || '' }
  const old = new Map()
  for (const segment of previous) {
    const matches = old.get(segment.key) || []
    matches.push(segment.text)
    old.set(segment.key, matches)
  }
  const replacements = { title: [], description: [], content: [] }
  const segments = buildSegments(fields, page.contentType, replacements.content)
  let batch = []
  let batchLength = 0
  let batchNumber = 0
  async function flush() {
    if (batch.length === 0) {
      return
    }
    batchNumber++
    const result = await translate(batch)
    const translated = new Map()
    if (Array.isArray(result)) {
      for (const entry of result) {
        if (entry && typeof entry.text === 'string') {
          translated.set(entry.id, entry.text)
        }
      }
    }
    if (!Array.isArray(result) || result.length !== batch.length || translated.size !== batch.length || batch.some(item => !translated.has(item.id))) {
      throw new TranslationSegmentMismatch(batchNumber, batch, result)
    }
    for (const item of batch) {
      segments[item.id].translated = translated.get(item.id)
    }
    batch = []
    batchLength = 0
  }
  for (const [id, segment] of segments.entries()) {
    const matches = old.get(segment.key)
    if (matches && matches.length > 0) {
      segment.translated = matches.shift()
    } else {
      if (batchLength + segment.text.length > maxBatchLength || batch.length >= 80) {
        await flush()
      }
      batch.push({ id, text: segment.text })
      batchLength += segment.text.length
    }
  }
  await flush()
  for (const segment of segments) {
    const parts = translatedParts(segment.translated, segment.ranges.length)
    segment.ranges.forEach(([start, end], index) => {
      replacements[segment.field].push({ start, end, text: encode(parts[index], segment.format) })
    })
  }
  for (const [key, ranges] of Object.entries(replacements)) {
    let cursor = 0
    const output = []
    for (const range of ranges.sort((a, b) => a.start - b.start)) {
      output.push(fields[key].slice(cursor, range.start), range.text)
      cursor = range.end
    }
    fields[key] = output.join('') + fields[key].slice(cursor)
  }
  if (fields.title.length > 255 || fields.description.length > 255) {
    throw new Error('The translated title or description exceeds 255 characters.')
  }
  return { fields, segments: segments.map(segment => ({ key: segment.key, text: segment.translated })) }
}

module.exports = { contentTypes, digest, translatePage, TranslationSegmentMismatch }

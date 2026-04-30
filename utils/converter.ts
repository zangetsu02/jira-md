// Bidirectional converter between Jira wiki markup and (GitHub-flavored) Markdown.
// Best-effort — exotic Jira macros and edge cases are passed through unchanged.

const URL = '(?:https?:|mailto:)'

// Stash markers for content that must not be rewritten by inline rules
// (code blocks, inline code). Restored at the end of the pipeline.
const MASK_OPEN = `${String.fromCharCode(0x01) }M`
const MASK_CLOSE = String.fromCharCode(0x01)

// Distinct markers for bold/italic two-step swap. Using control chars
// keeps them safe against literal "B" or "/B" appearing in real text.
const STRONG_OPEN = String.fromCharCode(0x02), STRONG_CLOSE = String.fromCharCode(0x03)
const EM_OPEN = String.fromCharCode(0x04), EM_CLOSE = String.fromCharCode(0x05)

interface Masker {
  mask: (raw: string) => string
  restore: (s: string) => string
}

function makeMasker(): Masker {
  const stash: string[] = []
  const restoreRe = new RegExp(`${MASK_OPEN}(\\d+)${MASK_CLOSE}`, 'g')
  return {
    mask: raw => `${MASK_OPEN}${stash.push(raw) - 1}${MASK_CLOSE}`,
    restore: s => s.replace(restoreRe, (_, i) => stash[Number(i)] ?? ''),
  }
}

function trimSurroundingNewlines(s: string): string {
  return s.replace(/^\n/, '').replace(/\n$/, '')
}

function quoteBlock(body: string): string {
  return body.trim().split('\n').map(line => `> ${line}`).join('\n')
}

function splitCells(line: string, sep: '|' | '||'): string[] {
  let s = line.trim()
  if (s.startsWith(sep)) s = s.slice(sep.length)
  if (s.endsWith(sep)) s = s.slice(0, -sep.length)
  return s.split(sep).map(c => c.trim())
}

// ---------- Jira → Markdown ----------

export function jiraToMarkdown(input: string): string {
  if (!input) return ''
  const masker = makeMasker()
  const masked = maskJiraCodeBlocks(input.replace(/\r\n/g, '\n'), masker)
  const blocked = transformJiraBlocks(masked)
  const inlined = transformJiraInline(blocked)
  return masker.restore(inlined)
}

function maskJiraCodeBlocks(input: string, { mask }: Masker): string {
  return input
    .replace(/\{code(?::([^}]*))?\}([\s\S]*?)\{code\}/gi, (_, meta, body) => {
      const lang = String(meta ?? '').split('|')[0]?.trim() ?? ''
      return mask(`\`\`\`${lang}\n${trimSurroundingNewlines(body)}\n\`\`\``)
    })
    .replace(/\{noformat\}([\s\S]*?)\{noformat\}/gi,
      (_, body) => mask(`\`\`\`\n${trimSurroundingNewlines(body)}\n\`\`\``))
}

function transformJiraBlocks(input: string): string {
  const out: string[] = []
  for (const line of input.split('\n')) {
    const handled = handleJiraBlockLine(line)
    if (Array.isArray(handled)) out.push(...handled)
    else out.push(handled)
  }
  return out.join('\n')
}

function handleJiraBlockLine(line: string): string | string[] {
  const header = line.match(/^h([1-6])\.\s*(.*)$/)
  if (header) return `${'#'.repeat(Number(header[1]))} ${header[2]}`

  const quote = line.match(/^bq\.\s*(.*)$/)
  if (quote) return `> ${quote[1]}`

  const list = line.match(/^([*#]+)\s+(.*)$/)
  if (list) {
    const [, markers, content] = list
    const depth = markers.length - 1
    const bullet = markers.endsWith('#') ? '1.' : '-'
    return `${'  '.repeat(depth)}${bullet} ${content}`
  }

  if (/^\s*\|\|.*\|\|\s*$/.test(line)) {
    const cells = splitCells(line, '||')
    return [
      `| ${cells.join(' | ')} |`,
      `| ${cells.map(() => '---').join(' | ')} |`,
    ]
  }

  if (/^\s*\|[^|].*\|\s*$/.test(line) && !line.includes('||')) {
    const cells = splitCells(line, '|')
    return `| ${cells.join(' | ')} |`
  }

  return line
}

function transformJiraInline(input: string): string {
  const linkRe = new RegExp(`\\[((?:${URL})[^\\]\\n]+)\\]`, 'g')
  return input
    // Multi-line block macros
    .replace(/\{quote\}([\s\S]*?)\{quote\}/gi, (_, body) => quoteBlock(body))
    .replace(/\{panel(?::[^}]*)?\}([\s\S]*?)\{panel\}/gi, (_, body) => quoteBlock(body))
    .replace(/\{color:([^}]+)\}([\s\S]*?)\{color\}/gi,
      (_, color, body) => `<span style="color:${color.trim()}">${body}</span>`)

    // Strikethrough -text- (avoid hyphens inside well-known etc. via boundary checks)
    .replace(/(^|[\s({[])-(?!\s)([^\n-]+?)(?<!\s)-(?=$|[\s.,;:!?)}\]])/g, '$1~~$2~~')

    // Bold/italic through markers to prevent collision when emitting markdown
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)(?<!\s)\*(?=$|[^*\w])/g,
      (_, pre, content) => `${pre}${STRONG_OPEN}${content}${STRONG_CLOSE}`)
    .replace(/(^|[^_\w])_(?!\s)([^_\n]+?)(?<!\s)_(?=$|[^_\w])/g,
      (_, pre, content) => `${pre}${EM_OPEN}${content}${EM_CLOSE}`)
    .replace(new RegExp(`${STRONG_OPEN}([\\s\\S]*?)${STRONG_CLOSE}`, 'g'), '**$1**')
    .replace(new RegExp(`${EM_OPEN}([\\s\\S]*?)${EM_CLOSE}`, 'g'), '*$1*')

    // Underline +text+, citation ??text??, sup, sub
    .replace(/(^|[^+\w])\+(?!\s)([^+\n]+?)(?<!\s)\+(?=$|[^+\w])/g, '$1<u>$2</u>')
    .replace(/\?\?([\s\S]+?)\?\?/g, '<cite>$1</cite>')
    .replace(/\^(\S[^\n^]*?\S|\S)\^/g, '<sup>$1</sup>')
    .replace(/~(\S[^\n~]*?\S|\S)~/g, '<sub>$1</sub>')

    // Inline code, mentions
    .replace(/\{\{([^}]+)\}\}/g, '`$1`')
    .replace(/\[~(?:accountid:)?([^\]]+)\]/g, '@$1')

    // Links
    .replace(new RegExp(`\\[([^|\\]\\n]+)\\|((?:${URL})[^\\]\\n]+)\\]`, 'g'), '[$1]($2)')
    .replace(linkRe, '<$1>')
}

// ---------- Markdown → Jira ----------

export function markdownToJira(input: string): string {
  if (!input) return ''
  const masker = makeMasker()
  const masked = maskMdCode(input.replace(/\r\n/g, '\n'), masker)
  const blocked = transformMdBlocks(masked)
  const inlined = transformMdInline(blocked)
  return masker.restore(inlined)
}

function maskMdCode(input: string, { mask }: Masker): string {
  return input
    .replace(/```(\w[\w-]*)?\n?([\s\S]*?)\n?```/g, (_, lang, body) => {
      const head = lang ? `{code:${lang}}` : '{code}'
      return mask(`${head}\n${body}\n{code}`)
    })
    .replace(/`([^`\n]+)`/g, (_, body) => mask(`{{${body}}}`))
}

function transformMdBlocks(input: string): string {
  const lines = input.split('\n')
  const out: string[] = []
  let inJiraTable = false

  const exitTable = () => {
    inJiraTable = false 
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const next = lines[i + 1] ?? ''

    if (line.trim() && /^=+\s*$/.test(next)) {
      out.push(`h1. ${line.trim()}`)
      i++
      exitTable()
      continue
    }
    if (line.trim() && /^-{2,}\s*$/.test(next)) {
      out.push(`h2. ${line.trim()}`)
      i++
      exitTable()
      continue
    }

    const atx = line.match(/^(#{1,6})\s+(.*?)\s*#*\s*$/)
    if (atx) {
      out.push(`h${atx[1].length}. ${atx[2]}`)
      exitTable()
      continue
    }

    const bq = line.match(/^>\s?(.*)$/)
    if (bq) {
      out.push(`bq. ${bq[1]}`)
      exitTable()
      continue
    }

    if (/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)) {
      const last = out[out.length - 1]
      if (last && /^\|.*\|$/.test(last)) {
        out[out.length - 1] = `||${splitCells(last, '|').join('||')}||`
        inJiraTable = true
      }
      continue
    }

    if (inJiraTable && /^\s*\|.+\|\s*$/.test(line)) {
      out.push(`|${splitCells(line, '|').join('|')}|`)
      continue
    }

    const list = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/)
    if (list) {
      const [, indent, marker, content] = list
      const ordered = /^\d+\./.test(marker)
      const depth = Math.floor(indent.length / 2) + 1
      out.push(`${(ordered ? '#' : '*').repeat(depth)} ${content}`)
      exitTable()
      continue
    }

    if (line.trim() === '') exitTable()
    out.push(line)
  }
  return out.join('\n')
}

function transformMdInline(input: string): string {
  return input
    // Bold/italic via markers (same trick as the forward direction)
    .replace(/\*\*(?!\s)([^*\n]+?)(?<!\s)\*\*/g, (_, c) => `${STRONG_OPEN}${c}${STRONG_CLOSE}`)
    .replace(/__(?!\s)([^_\n]+?)(?<!\s)__/g, (_, c) => `${STRONG_OPEN}${c}${STRONG_CLOSE}`)
    .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)(?<!\s)\*(?=$|[^*\w])/g,
      (_, pre, c) => `${pre}${EM_OPEN}${c}${EM_CLOSE}`)
    .replace(/(^|[^_\w])_(?!\s)([^_\n]+?)(?<!\s)_(?=$|[^_\w])/g,
      (_, pre, c) => `${pre}${EM_OPEN}${c}${EM_CLOSE}`)
    .replace(new RegExp(`${STRONG_OPEN}([\\s\\S]*?)${STRONG_CLOSE}`, 'g'), '*$1*')
    .replace(new RegExp(`${EM_OPEN}([\\s\\S]*?)${EM_CLOSE}`, 'g'), '_$1_')

    .replace(/~~([^\n]+?)~~/g, '-$1-')

    // HTML tags emitted on the forward path
    .replace(/<u>([\s\S]*?)<\/u>/gi, '+$1+')
    .replace(/<ins>([\s\S]*?)<\/ins>/gi, '+$1+')
    .replace(/<cite>([\s\S]*?)<\/cite>/gi, '??$1??')
    .replace(/<sup>([\s\S]*?)<\/sup>/gi, '^$1^')
    .replace(/<sub>([\s\S]*?)<\/sub>/gi, '~$1~')
    .replace(/<del>([\s\S]*?)<\/del>/gi, '-$1-')

    // Links
    .replace(/\[([^\]\n]+)\]\(([^)\n]+)\)/g, '[$1|$2]')
    .replace(new RegExp(`<((?:${URL})[^>\\n]+)>`, 'g'), '[$1]')
}

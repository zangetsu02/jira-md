// Quick smoke test — run with `bun run utils/converter.test.ts`.
// Not wired into a CI test runner; just a fast sanity check during development.

import { jiraToMarkdown, markdownToJira } from './converter'

type Case = { name: string; jira: string; md: string }

const cases: Case[] = [
  { name: 'h1', jira: 'h1. Title', md: '# Title' },
  { name: 'h3', jira: 'h3. Sub', md: '### Sub' },
  { name: 'bold', jira: 'this is *bold* text', md: 'this is **bold** text' },
  { name: 'italic', jira: 'this is _italic_ text', md: 'this is *italic* text' },
  { name: 'inline code', jira: 'use {{foo()}}', md: 'use `foo()`' },
  { name: 'code block', jira: '{code:js}\nconst a = 1\n{code}', md: '```js\nconst a = 1\n```' },
  // {noformat}→fenced block round-trips as {code} (no lang) — Jira treats both equivalently
  { name: 'noformat→code', jira: '{code}\nplain\n{code}', md: '```\nplain\n```' },
  { name: 'link', jira: '[Google|https://google.com]', md: '[Google](https://google.com)' },
  { name: 'autolink', jira: '[https://x.com]', md: '<https://x.com>' },
  { name: 'bullet list', jira: '* one\n* two', md: '- one\n- two' },
  { name: 'nested list', jira: '* one\n** two', md: '- one\n  - two' },
  { name: 'numbered list', jira: '# one\n# two', md: '1. one\n1. two' },
  { name: 'quote line', jira: 'bq. quoted', md: '> quoted' },
  {
    name: 'table',
    jira: '||h1||h2||\n|a|b|',
    md: '| h1 | h2 |\n| --- | --- |\n| a | b |',
  },
  // Regression: literal "B" / "/B" in surrounding text used to collide with
  // the bold-swap markers and corrupt the output.
  { name: 'bold near literal B', jira: '*bold* B-mode', md: '**bold** B-mode' },
]

let passed = 0
let failed = 0

for (const c of cases) {
  const j2m = jiraToMarkdown(c.jira).trim()
  const m2j = markdownToJira(c.md).trim()
  const j2mOk = j2m === c.md.trim()
  const m2jOk = m2j === c.jira.trim()
  if (j2mOk && m2jOk) {
    passed++
    console.log(`OK   ${c.name}`)
  } else {
    failed++
    console.log(`FAIL ${c.name}`)
    if (!j2mOk) console.log(`  jira→md  expected: ${JSON.stringify(c.md)}\n            got:      ${JSON.stringify(j2m)}`)
    if (!m2jOk) console.log(`  md→jira  expected: ${JSON.stringify(c.jira)}\n            got:      ${JSON.stringify(m2j)}`)
  }
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed === 0 ? 0 : 1)

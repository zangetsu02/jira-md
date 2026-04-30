import type { Direction } from './types'

// Conservative paste auto-detector. Returns a direction only when the score
// difference is strong enough that a user would otherwise switch by hand.
const JIRA_MARKERS: RegExp[] = [
  /^h[1-6]\.\s/m,
  /\|\|.+\|\|/,
  /\{code(?::|\})/i,
  /\{noformat\}/i,
  /\{quote\}/i,
  /\{panel(?::|\})/i,
  /\{color:[^}]+\}/i,
  /^bq\.\s/m,
  /\?\?[^?\n]+\?\?/,
  /\{\{[^}\n]+\}\}/,
]

const MARKDOWN_MARKERS: RegExp[] = [
  /^#{1,6}\s/m,
  /\*\*[^*\n]+\*\*/,
  /^[-*+]\s/m,
  /^\d+\.\s/m,
  /```/,
  /\[[^\]\n]+\]\([^)\n]+\)/,
  /(?:^|[^*\w])~~[^~\n]+~~/,
]

const CONFIDENCE_THRESHOLD = 2

export function detectDirection(text: string): Direction | null {
  if (!text || text.length < 8) return null
  const jiraScore = countMatches(text, JIRA_MARKERS)
  const mdScore = countMatches(text, MARKDOWN_MARKERS)
  if (jiraScore - mdScore >= CONFIDENCE_THRESHOLD) return 'j2m'
  if (mdScore - jiraScore >= CONFIDENCE_THRESHOLD) return 'm2j'
  return null
}

function countMatches(text: string, patterns: RegExp[]): number {
  return patterns.reduce((acc, re) => acc + (re.test(text) ? 1 : 0), 0)
}

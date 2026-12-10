/**
 * Utils: Librus Message Threading
 * Splits and formats quoted reply history using Librus Synergia's standard separator (`-----`).
 */

export interface MessageReplyContext {
  messageId: number | string
  folder: 'inbox' | 'sent'
  sender: string
  date: string
  quotedBody: string
}

// WHY: Real Librus replies separate history with `---` (3+ dashes) + blank line(s) + `Użytkownik <Name>, <date>\n <time> napisał:` (no colon after `Użytkownik`), while teachers also use bare `-----` dividers before signatures. Match only real reply headers so signatures are never hidden.
const LIBRUS_QUOTE_HEADER_RE =
  /\n[ \t]*-{3,}[ \t]*\n+(?=[ \t]*(?:(?:Użytkownik|User)(?::|\s+\S)|(?:Nadawca|Od|From):|(?:Dnia|W dniu|On)\s+\d|[^\n]{1,120}(?:\n[^\n]{1,60})?(?:napisał(?:a)?|wrote):))/i

/**
 * Separates the newest message body from any appended Librus reply history.
 */
export function splitLibrusMessageThread(content: string): { latest: string; quoted: string | null } {
  if (!content) return { latest: '', quoted: null }
  const normalized = content.replace(/\r\n/g, '\n')
  const match = normalized.match(LIBRUS_QUOTE_HEADER_RE)
  if (!match || match.index === undefined) {
    return { latest: content, quoted: null }
  }
  const latest = normalized.slice(0, match.index).trimEnd()
  const quoted = normalized.slice(match.index + match[0].length).trim()
  if (!latest || !quoted) {
    return { latest: content, quoted: null }
  }
  return { latest, quoted }
}

/**
 * Formats a fallback reply quote matching Librus Synergia's native reply blockquote layout.
 */
export function formatLibrusReplyQuote(sender: string, date: string, body: string): string {
  const cleanBody = (body || '').trim()
  if (!cleanBody) return ''
  const headerParts = [sender, date].filter(Boolean).join(' ')
  return `\n\n\n-----\nUżytkownik: ${headerParts} napisał:\n${cleanBody}`
}

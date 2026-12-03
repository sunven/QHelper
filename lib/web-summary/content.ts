import type { WebSummaryPageContent } from '@/types/web-summary'

export function normalizePageText(text: string): string {
  return text
    .replace(/\u00a0/g, ' ')
    .replace(/\r/g, '')
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n')
    .trim()
}

export function extractPageContent(
  win: Window = window,
  doc: Document = document,
): WebSummaryPageContent {
  // Keep helpers inside this function so chrome.scripting can serialize it.
  const primarySelectors = [
    'article',
    'main',
    '[role="main"]',
    '.article',
    '.article-content',
    '.post-content',
    '.entry-content',
    '.markdown-body',
  ] as const

  const getElementText = (element: Element | null): string => {
    if (!element) {
      return ''
    }

    const htmlElement = element as HTMLElement
    return htmlElement.innerText ?? htmlElement.textContent ?? ''
  }

  const normalizeText = (text: string): string =>
    text
      .replace(/\u00a0/g, ' ')
      .replace(/\r/g, '')
      .split(/\n+/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('\n\n')
      .trim()

  const getSourcePriority = (element: Element): number => {
    const tagName = element.tagName.toLowerCase()
    if (tagName === 'article') {
      return 0
    }

    if (tagName === 'main' || element.getAttribute('role') === 'main') {
      return 1
    }

    return 2
  }

  const getSourceType = (
    element: Element | null,
  ): WebSummaryPageContent['source'] => {
    if (!element) {
      return 'body'
    }

    const tagName = element.tagName.toLowerCase()
    if (tagName === 'article') {
      return 'article'
    }

    if (tagName === 'main' || element.getAttribute('role') === 'main') {
      return 'main'
    }

    return 'body'
  }

  const candidates = Array.from(
    new Set(
      primarySelectors.flatMap((selector) =>
        Array.from(doc.querySelectorAll(selector)),
      ),
    ),
  )

  const rankedCandidates = candidates
    .map((element) => ({
      element,
      priority: getSourcePriority(element),
      source: getSourceType(element),
      text: normalizeText(getElementText(element)),
    }))
    .filter((candidate) => candidate.text.length > 0)
    .sort(
      (left, right) =>
        left.priority - right.priority || right.text.length - left.text.length,
    )

  const candidate = rankedCandidates.find(
    (rankedCandidate) => rankedCandidate.text.length >= 400,
  ) ?? {
    element: doc.body,
    source: 'body' as const,
    text: normalizeText(getElementText(doc.body)),
  }

  // Cap the snapshot so one click cannot fan out into unbounded model calls.
  const maxContentChars = 150_000
  let text = candidate.text
  let truncated = false
  if (text.length > maxContentChars) {
    let end = maxContentChars
    const code = text.charCodeAt(end - 1)
    if (code >= 0xd800 && code <= 0xdbff) {
      end -= 1
    }
    text = text.slice(0, end)
    truncated = true
  }

  return {
    title: doc.title || '未命名网页',
    url: win.location.href,
    content: text,
    source: candidate.source,
    truncated,
    charCount: text.length,
  }
}

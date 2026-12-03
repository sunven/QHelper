import { describe, expect, it } from 'vitest'
import { extractPageContent, normalizePageText } from './content'

describe('web-summary/content', () => {
  it('normalizes noisy page text into readable paragraphs', () => {
    expect(normalizePageText('  hello\n\n world\t\t  \nfoo   bar  ')).toBe(
      'hello\n\nworld\n\nfoo bar',
    )
  })

  it('prefers article-like content over the full page body', () => {
    document.body.innerHTML = `
      <header>${'导航 '.repeat(80)}</header>
      <article>${'正文 '.repeat(260)}</article>
      <footer>${'页脚 '.repeat(60)}</footer>
    `
    document.title = 'Article page'

    const result = extractPageContent(
      { location: { href: 'https://example.com/article' } } as Window,
      document,
    )

    expect(result.title).toBe('Article page')
    expect(result.url).toBe('https://example.com/article')
    expect(result.source).toBe('article')
    expect(result.content).toContain('正文')
    expect(result.content).not.toContain('导航')
  })

  it('prefers an article inside a larger main container', () => {
    document.body.innerHTML = `
      <main>
        <nav>${'导航 '.repeat(200)}</nav>
        <article>${'正文 '.repeat(150)}</article>
      </main>
    `

    const result = extractPageContent(window, document)

    expect(result.source).toBe('article')
    expect(result.content).toContain('正文')
    expect(result.content).not.toContain('导航')
  })

  it('falls back to body text when no better container exists', () => {
    document.body.innerHTML = `<div>${'普通正文 '.repeat(120)}</div>`

    const result = extractPageContent(window, document)

    expect(result.source).toBe('body')
    expect(result.content).toContain('普通正文')
  })

  it('keeps the complete body including facts beyond the old limit', () => {
    const longText = `${'a'.repeat(32000)}最后的独有事实`
    document.body.innerHTML = `<article>${longText}</article>`

    const result = extractPageContent(window, document)

    expect(result.truncated).toBe(false)
    expect(result.content).toBe(longText)
  })

  it('caps very long page text and marks it truncated', () => {
    document.body.innerHTML = `<article>${'长'.repeat(160_000)}</article>`

    const result = extractPageContent(window, document)

    expect(result.truncated).toBe(true)
    expect(result.content.length).toBe(150_000)
    expect(result.charCount).toBe(150_000)
  })
})

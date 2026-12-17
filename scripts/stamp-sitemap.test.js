const fs = require('node:fs')
const path = require('node:path')
const { sourcesOf, stampSitemap } = require('./stamp-sitemap')

const ROOT = path.join(__dirname, '..')
const BASE = 'https://pedrosatin.github.io/simulacoes/'
const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8')
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])

describe('sitemap: lastmod gerado no deploy', () => {
  it('should keep no hand-written lastmod in the source', () => {
    expect(sitemap).not.toContain('<lastmod>')
  })

  it('should add one lastmod after each loc', () => {
    const stamped = stampSitemap(sitemap, () => '2026-12-17')
    expect(
      stamped.match(/<\/loc>\n\s*<lastmod>2026-12-17<\/lastmod>/g),
    ).toHaveLength(urls.length)
  })

  it('should date each URL from files that exist', () => {
    for (const file of urls.flatMap(sourcesOf)) {
      expect(fs.existsSync(path.join(ROOT, file))).toBe(true)
    }
  })

  it('should fail when a page has no commit', () => {
    expect(() => stampSitemap(sitemap, () => '')).toThrow(BASE)
  })
})

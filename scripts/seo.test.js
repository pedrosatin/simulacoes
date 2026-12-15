const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const BASE = 'https://pedrosatin.github.io/simulacoes/'

const sitemapUrls = [
  ...fs
    .readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8')
    .matchAll(/<loc>([^<]+)<\/loc>/g),
].map((match) => match[1])

const fileOf = (url) => path.join(ROOT, url.slice(BASE.length), 'index.html')

const attr = (html, tag, key, value, read) => {
  const pattern = new RegExp(`<${tag}\\s[^>]*${key}="${value}"[^>]*>`, 's')
  const element = html.match(pattern)
  return element
    ? element[0].match(new RegExp(`${read}="([^"]*)"`, 's'))[1]
    : null
}

const jsonLdUrls = (html) =>
  [
    ...html.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ]
    .map((match) => JSON.parse(match[1]))
    .map((data) => data.url)
    .filter(Boolean)

describe('SEO: URLs do sitemap', () => {
  it('should list at least the home page and use only the site base', () => {
    expect(sitemapUrls).toContain(BASE)
    for (const url of sitemapUrls) expect(url.startsWith(BASE)).toBe(true)
  })

  it.each(sitemapUrls)('should serve %s from a local index.html', (url) => {
    expect(fs.existsSync(fileOf(url))).toBe(true)
  })

  it.each(sitemapUrls)('should make %s canonical to itself', (url) => {
    const html = fs.readFileSync(fileOf(url), 'utf8')
    expect(attr(html, 'link', 'rel', 'canonical', 'href')).toBe(url)
  })

  it.each(sitemapUrls)(
    'should point og:url, twitter:url and JSON-LD url of %s to itself',
    (url) => {
      const html = fs.readFileSync(fileOf(url), 'utf8')
      expect(attr(html, 'meta', 'property', 'og:url', 'content')).toBe(url)
      const twitter = attr(html, 'meta', 'property', 'twitter:url', 'content')
      if (twitter !== null) expect(twitter).toBe(url)
      for (const ldUrl of jsonLdUrls(html)) expect(ldUrl).toBe(url)
    },
  )

  it('should carry the Search Console verification tag on the home page', () => {
    const html = fs.readFileSync(fileOf(BASE), 'utf8')
    expect(
      attr(html, 'meta', 'name', 'google-site-verification', 'content'),
    ).toBe('uVQA_oJCmgSFKlTuhEOLAQLd1OmSRu86maVU3pwy5N0')
  })
})

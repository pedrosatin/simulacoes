const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const BASE = 'https://pedrosatin.github.io/simulacoes/'
const VERIFICATION = 'uVQA_oJCmgSFKlTuhEOLAQLd1OmSRu86maVU3pwy5N0'

const sitemapUrls = [
  ...fs
    .readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8')
    .matchAll(/<loc>([^<]+)<\/loc>/g),
].map((match) => match[1])

const fileOf = (url) => path.join(ROOT, url.slice(BASE.length), 'index.html')

const readPage = (url) => {
  const html = fs
    .readFileSync(fileOf(url), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
  const head = html.match(/<head>([\s\S]*?)<\/head>/)[1]
  const tags = [...head.matchAll(/<(meta|link)\s([^>]*?)\/?>/g)].map(
    ([, name, rest]) => ({
      name,
      attrs: Object.fromEntries(
        [...rest.matchAll(/([\w:-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]),
      ),
    }),
  )
  const jsonLd = [
    ...head.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ].map((match) => JSON.parse(match[1]))
  return { tags, jsonLd }
}

const find = (page, name, key, value) =>
  page.tags.filter((tag) => tag.name === name && tag.attrs[key] === value)

const nestedUrls = (node) => {
  if (Array.isArray(node)) return node.flatMap(nestedUrls)
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([key, value]) =>
      key === 'url' && typeof value === 'string' ? [value] : nestedUrls(value),
    )
  }
  return []
}

describe('SEO: URLs do sitemap', () => {
  it('should list the home page and use only the site base', () => {
    expect(sitemapUrls).toContain(BASE)
    for (const url of sitemapUrls) expect(url.startsWith(BASE)).toBe(true)
  })

  it.each(sitemapUrls)('should serve %s from a local index.html', (url) => {
    expect(fs.existsSync(fileOf(url))).toBe(true)
  })

  it.each(sitemapUrls)('should make %s canonical to itself, once', (url) => {
    const canonicals = find(readPage(url), 'link', 'rel', 'canonical')
    expect(canonicals.map((tag) => tag.attrs.href)).toEqual([url])
  })

  it.each(sitemapUrls)(
    'should point og:url and twitter:url of %s to itself',
    (url) => {
      const page = readPage(url)
      expect(
        find(page, 'meta', 'property', 'og:url').map(
          (tag) => tag.attrs.content,
        ),
      ).toEqual([url])
      for (const tag of find(page, 'meta', 'property', 'twitter:url')) {
        expect(tag.attrs.content).toBe(url)
      }
    },
  )

  it.each(sitemapUrls)(
    'should describe %s in JSON-LD with its own url',
    (url) => {
      const { jsonLd } = readPage(url)
      expect(jsonLd.map((data) => data.url)).toContain(url)
      for (const found of jsonLd.flatMap(nestedUrls)) {
        expect(sitemapUrls).toContain(found)
      }
    },
  )

  it('should carry the Search Console verification tag on the home page', () => {
    const tags = find(
      readPage(BASE),
      'meta',
      'name',
      'google-site-verification',
    )
    expect(tags.map((tag) => tag.attrs.content)).toEqual([VERIFICATION])
  })
})

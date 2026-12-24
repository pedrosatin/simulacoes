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
  const doc = new DOMParser().parseFromString(
    fs.readFileSync(fileOf(url), 'utf8'),
    'text/html',
  )
  const jsonLd = [
    ...doc.head.querySelectorAll('script[type="application/ld+json"]'),
  ].map((script) => JSON.parse(script.textContent))
  return { head: doc.head, jsonLd }
}

const attrs = (page, selector, key) =>
  [...page.head.querySelectorAll(selector)].map((el) => el.getAttribute(key))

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
    expect(attrs(readPage(url), 'link[rel~="canonical"]', 'href')).toEqual([
      url,
    ])
  })

  it.each(sitemapUrls)(
    'should point og:url and twitter:url of %s to itself',
    (url) => {
      const page = readPage(url)
      expect(attrs(page, 'meta[property="og:url"]', 'content')).toEqual([url])
      for (const content of attrs(
        page,
        'meta[property="twitter:url"]',
        'content',
      )) {
        expect(content).toBe(url)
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
    expect(
      attrs(readPage(BASE), 'meta[name="google-site-verification"]', 'content'),
    ).toEqual([VERIFICATION])
  })
})

describe('SEO: conteúdo estático', () => {
  const calculators = fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        fs.existsSync(path.join(ROOT, entry.name, 'index.html')),
    )
    .map((entry) => BASE + entry.name + '/')
  const bodyOf = (url) =>
    new DOMParser().parseFromString(
      fs.readFileSync(fileOf(url), 'utf8'),
      'text/html',
    )

  it.each(calculators)(
    'should link %s to 1 to 3 other calculators in the HTML',
    (url) => {
      const links = [
        ...bodyOf(url).querySelectorAll('#relatedTitle ~ p a[href]'),
      ].map((a) => new URL(a.getAttribute('href'), url).href)
      expect(links.length).toBeGreaterThanOrEqual(1)
      expect(links.length).toBeLessThanOrEqual(3)
      for (const link of links) {
        expect(calculators).toContain(link)
        expect(sitemapUrls).toContain(link)
        expect(link).not.toBe(url)
      }
    },
  )

  it.each(['salario-liquido', 'rescisao-trabalhista', 'juros-compostos'])(
    'should ship 5 FAQ questions in the HTML of %s',
    (dir) => {
      const questions = bodyOf(`${BASE}${dir}/`).querySelectorAll(
        '#faqTitle ~ h3',
      )
      expect(questions).toHaveLength(5)
    },
  )
})

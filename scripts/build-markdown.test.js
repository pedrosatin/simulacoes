/**
 * @jest-environment node
 */
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { JSDOM } = require('jsdom')
const {
  BASE,
  render,
  extract,
  injectAlternate,
  build,
} = require('./build-markdown')
const { inssTable, irrfTable } = require('../js/folha')

const ROOT = path.join(__dirname, '..')
const WITHOUT_MARKDOWN = 'regra-de-tres'
const SECTION = 'main section.section:not([id])'

const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8')
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((match) => match[1])
  .filter((url) => url !== BASE)
const dirs = urls.map((url) => url.slice(BASE.length).replace(/\/$/, ''))
const withMarkdown = dirs.filter((dir) => dir !== WITHOUT_MARKDOWN)

const squash = (text) => text.replace(/\s+/g, ' ').trim()

const plain = (markdown) =>
  squash(
    markdown
      .replace(/<\/?(sup|sub)>/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\*\*/g, '')
      .replace(/\\\|/g, '|'),
  )

const cellsOf = (line) =>
  line
    .slice(2, -2)
    .split(' | ')
    .map((cell) => plain(cell))

const tablesOf = (markdown) =>
  markdown
    .split('\n\n')
    .filter((block) => block.startsWith('| '))
    .map((block) =>
      block
        .split('\n')
        .filter((_, index) => index !== 1)
        .map(cellsOf),
    )

let site

beforeAll(async () => {
  site = fs.mkdtempSync(path.join(os.tmpdir(), 'build-markdown-'))
  const keep = (file) => !file.endsWith('.test.js')
  for (const file of ['index.html', 'sitemap.xml']) {
    fs.copyFileSync(path.join(ROOT, file), path.join(site, file))
  }
  for (const dir of ['assets', 'js', ...dirs]) {
    fs.cpSync(path.join(ROOT, dir), path.join(site, dir), {
      recursive: true,
      filter: keep,
    })
  }
  await build(site)
}, 60000)

afterAll(() => {
  fs.rmSync(site, { recursive: true, force: true })
})

const read = (...parts) => fs.readFileSync(path.join(site, ...parts), 'utf8')

const pageFacts = (dir) =>
  render(path.join(ROOT, dir, 'index.html'), dir, (doc) => {
    const sections = [...doc.querySelectorAll(SECTION)]
    const texts = (selector) =>
      sections.flatMap((section) =>
        [...section.querySelectorAll(selector)]
          .filter((el) => !el.closest('[hidden]'))
          .map((el) => squash(el.textContent))
          .filter(Boolean),
      )
    return {
      title: squash(doc.querySelector('h1').textContent),
      description: doc
        .querySelector('meta[name="description"]')
        .getAttribute('content'),
      canonical: doc.querySelector('link[rel="canonical"]').href,
      texts: ['h2', 'h3', 'p', 'li', 'caption'].flatMap(texts),
      tables: [...doc.querySelectorAll(`${SECTION} table`)].map((table) =>
        [...table.rows].map((row) =>
          [...row.cells].map((cell) => squash(cell.textContent)),
        ),
      ),
    }
  })

describe('index.md de cada calculadora', () => {
  it.each(withMarkdown)('%s: cabeçalho igual ao da página', async (dir) => {
    const facts = await pageFacts(dir)
    const lines = read(dir, 'index.md').split('\n')
    expect(lines[0]).toBe(`# ${facts.title}`)
    expect(lines[2]).toBe(`> ${facts.description}`)
    expect(lines[4]).toBe(`Calculadora interativa: ${facts.canonical}`)
  })

  it.each(withMarkdown)('%s: nenhum fato perdido', async (dir) => {
    const facts = await pageFacts(dir)
    const markdown = plain(read(dir, 'index.md'))
    expect(facts.texts.length).toBeGreaterThan(0)
    for (const text of facts.texts) {
      expect(markdown).toContain(text)
    }
  })

  it.each(withMarkdown)('%s: tabelas iguais às da página', async (dir) => {
    const facts = await pageFacts(dir)
    expect(tablesOf(read(dir, 'index.md'))).toEqual(facts.tables)
  })

  it('should not write markdown for regra-de-tres', () => {
    expect(fs.existsSync(path.join(site, WITHOUT_MARKDOWN, 'index.md'))).toBe(
      false,
    )
  })

  it('should carry the INSS and IRRF rates from the JS constants', () => {
    const markdown = read('salario-liquido', 'index.md').replace(/\s/g, ' ')
    const percent = (rate) =>
      `${(rate * 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
    const money = (value) =>
      `R$ ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`
    for (const { rate } of inssTable) {
      expect(markdown).toContain(`| ${percent(rate)} |`)
    }
    for (const { rate, deduction } of irrfTable.filter((row) => row.rate)) {
      expect(markdown).toContain(`| ${percent(rate)} | ${money(deduction)} |`)
    }
    expect(markdown).toContain(money(inssTable[inssTable.length - 1].max))
  })
})

describe('link alternate no HTML', () => {
  it.each(withMarkdown)('%s: só a inserção do link', (dir) => {
    const original = fs.readFileSync(path.join(ROOT, dir, 'index.html'), 'utf8')
    const published = read(dir, 'index.html')
    const link = `<link rel="alternate" type="text/markdown" href="${BASE}${dir}/index.md" />`
    expect(published).toContain(link)
    expect(published.replace(new RegExp(`^[ \\t]*${link}\\n`, 'm'), '')).toBe(
      original,
    )
  })

  it('should leave regra-de-tres and the home untouched', () => {
    for (const dir of [WITHOUT_MARKDOWN, '.']) {
      expect(read(dir, 'index.html')).toBe(
        fs.readFileSync(path.join(ROOT, dir, 'index.html'), 'utf8'),
      )
    }
  })

  it('should fail without </head>', () => {
    expect(() => injectAlternate('<html></html>', 'x')).toThrow('</head>')
  })
})

describe('llms.txt', () => {
  it('should list each calculator of the sitemap exactly once', () => {
    const llms = read('llms.txt')
    const hrefs = [...llms.matchAll(/^- \[[^\]]+\]\(([^)]+)\)/gm)].map(
      (match) => match[1],
    )
    const expected = dirs.map((dir) =>
      dir === WITHOUT_MARKDOWN ? `${BASE}${dir}/` : `${BASE}${dir}/index.md`,
    )
    expect(hrefs.toSorted()).toEqual(expected.toSorted())
  })

  it('should point only to files that exist', () => {
    for (const [, href] of read('llms.txt').matchAll(
      /^- \[[^\]]+\]\(([^)]+)\)/gm,
    )) {
      const file = href.slice(BASE.length)
      expect(
        fs.existsSync(
          path.join(site, file, file.endsWith('/') ? 'index.html' : ''),
        ),
      ).toBe(true)
    }
  })

  it('should mirror the home groups', () => {
    const home = new JSDOM(read('index.html')).window.document
    const groups = [...home.querySelectorAll('section.index-group h2')].map(
      (h2) => `## ${squash(h2.textContent)}`,
    )
    expect(read('llms.txt').match(/^## .*$/gm)).toEqual(groups)
  })
})

describe('erros do conversor', () => {
  const page = (inner) =>
    new JSDOM(`<!doctype html><head>
      <meta name="description" content="d">
      <link rel="canonical" href="${BASE}x/"></head>
      <body><h1>T</h1><main><section class="section">${inner}</section></main></body>`)
      .window.document

  it('should convert a plain section', () => {
    expect(extract(page('<h2>A</h2><p>b</p>'), 'x').markdown).toContain('## A')
  })

  it('should set the note tag apart from its text', () => {
    const html = '<p><span class="note__tag">Nota</span> <span>texto</span></p>'
    expect(extract(page(html), 'x').markdown).toContain('**Nota** texto')
  })

  it('should throw on an unknown tag, naming tag and page', () => {
    expect(() => extract(page('<p><em>x</em></p>'), 'pagina-x')).toThrow(
      '<em> sem conversão em pagina-x',
    )
  })

  it('should throw on a table without rows', () => {
    const html =
      '<table><thead><tr><th>a</th></tr></thead><tbody></tbody></table>'
    expect(() => extract(page(html), 'pagina-x')).toThrow('Tabela sem linhas')
  })

  it('should throw on a page without reference section', () => {
    const empty = new JSDOM(
      '<head><meta name="description" content="d"><link rel="canonical" href="https://a/"></head><body><h1>T</h1><main></main></body>',
    ).window.document
    expect(() => extract(empty, 'pagina-x')).toThrow('Sem seção de referência')
  })
})

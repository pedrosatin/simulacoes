const fs = require('node:fs')
const path = require('node:path')
const { JSDOM, VirtualConsole } = require('jsdom')

const BASE = 'https://pedrosatin.github.io/simulacoes/'
const WITHOUT_MARKDOWN = new Set(['regra-de-tres'])
const SECTION = 'main section.section:not([id])'
const INLINE_HTML = new Set(['sup', 'sub'])
const HEADINGS = { h2: '##', h3: '###' }

const squash = (text) => text.replace(/\s+/g, ' ').trim()

const dirOf = (url) => url.slice(BASE.length).replace(/\/$/, '')

const sitemapUrls = (xml) =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => match[1])
    .filter((url) => url !== BASE)

const unknownTag = (node, page) =>
  new Error(`Tag <${node.localName}> sem conversão em ${page}`)

const inline = (node, page, canonical) =>
  [...node.childNodes]
    .map((child) => {
      if (child.nodeType === 3) return child.textContent
      if (child.nodeType !== 1 || child.hidden) return ''
      const tag = child.localName
      const inner = () => inline(child, page, canonical)
      if (tag === 'strong' || child.matches('.note__tag'))
        return `**${squash(inner())}**`
      if (tag === 'a') {
        const href = new URL(child.getAttribute('href'), canonical).href
        return `[${squash(inner())}](${href})`
      }
      if (INLINE_HTML.has(tag)) return `<${tag}>${inner()}</${tag}>`
      if (tag === 'span') return inner()
      throw unknownTag(child, page)
    })
    .join('')

const cell = (node, page, canonical) =>
  squash(inline(node, page, canonical)).replace(/\|/g, '\\|')

const row = (cells) => `| ${cells.join(' | ')} |`

const table = (node, page, canonical) => {
  const cellsOf = (tr) =>
    [...tr.children].map((td) => {
      if (td.localName !== 'th' && td.localName !== 'td') {
        throw unknownTag(td, page)
      }
      return cell(td, page, canonical)
    })
  const head = [...node.querySelectorAll('thead tr')].map(cellsOf)
  const body = [...node.querySelectorAll('tbody tr')].map(cellsOf)
  const caption = node.querySelector('caption')
  if (!body.length || !head.length) {
    throw new Error(`Tabela sem linhas em ${page}`)
  }
  const header = head[head.length - 1]
  return [
    ...(caption ? [squash(caption.textContent), ''] : []),
    row(header),
    row(header.map(() => '---')),
    ...body.map(row),
  ].join('\n')
}

const list = (node, page, canonical, depth = 0) =>
  [...node.children]
    .map((item, index) => {
      if (item.localName !== 'li') throw unknownTag(item, page)
      const marker = node.localName === 'ol' ? `${index + 1}.` : '-'
      const indent = '  '.repeat(depth)
      const text = squash(
        inline(
          {
            childNodes: [...item.childNodes].filter(
              (child) => !['ul', 'ol'].includes(child.localName),
            ),
          },
          page,
          canonical,
        ),
      )
      const nested = [...item.children]
        .filter((child) => ['ul', 'ol'].includes(child.localName))
        .map((child) => list(child, page, canonical, depth + 1))
      return [`${indent}${marker} ${text}`, ...nested].join('\n')
    })
    .join('\n')

const blocks = (node, page, canonical) =>
  [...node.childNodes].flatMap((child) => {
    if (child.nodeType === 3) {
      if (squash(child.textContent)) {
        throw new Error(`Texto solto fora de parágrafo em ${page}`)
      }
      return []
    }
    if (child.nodeType !== 1 || child.hidden) return []
    const tag = child.localName
    if (HEADINGS[tag]) {
      return [`${HEADINGS[tag]} ${squash(inline(child, page, canonical))}`]
    }
    if (tag === 'p') {
      const text = squash(inline(child, page, canonical))
      return text ? [text] : []
    }
    if (tag === 'ul' || tag === 'ol') return [list(child, page, canonical)]
    if (tag === 'table') return [table(child, page, canonical)]
    if (tag === 'div') return blocks(child, page, canonical)
    throw unknownTag(child, page)
  })

const metaOf = (doc, name) =>
  doc.querySelector(`meta[name="${name}"]`).getAttribute('content')

const render = async (file, page, use = extract) => {
  const errors = []
  const virtualConsole = new VirtualConsole()
  virtualConsole.on('jsdomError', (error) => errors.push(error.message))
  const dom = await JSDOM.fromFile(file, {
    runScripts: 'dangerously',
    resources: 'usable',
    virtualConsole,
    beforeParse(window) {
      window.fetch = () => new Promise(() => {})
      window.matchMedia = () => ({
        matches: false,
        addEventListener() {},
        addListener() {},
      })
    },
  })
  try {
    await new Promise((resolve) => dom.window.addEventListener('load', resolve))
    if (errors.length) {
      throw new Error(`Erro de JS em ${page}: ${errors.join('; ')}`)
    }
    return use(dom.window.document, page)
  } finally {
    dom.window.close()
  }
}

const extract = (doc, page) => {
  const canonical = doc
    .querySelector('link[rel="canonical"]')
    .getAttribute('href')
  const sections = [...doc.querySelectorAll(SECTION)]
  if (!sections.length) throw new Error(`Sem seção de referência em ${page}`)
  const title = squash(doc.querySelector('h1').textContent)
  const description = metaOf(doc, 'description')
  const body = sections.flatMap((section) => blocks(section, page, canonical))
  const markdown = [
    `# ${title}`,
    `> ${description}`,
    `Calculadora interativa: ${canonical}`,
    ...body,
  ].join('\n\n')
  return { title, description, canonical, markdown: `${markdown}\n` }
}

const injectAlternate = (html, href) => {
  const match = /^([ \t]*)<\/head>/m.exec(html)
  if (!match) throw new Error('HTML sem </head>')
  const line = `${match[1]}  <link rel="alternate" type="text/markdown" href="${href}" />\n`
  return html.slice(0, match.index) + line + html.slice(match.index)
}

const buildLlms = (home, pages) => {
  const known = new Set(Object.keys(pages))
  const groups = [...home.querySelectorAll('section.index-group')].map(
    (group) => ({
      name: squash(group.querySelector('h2').textContent),
      items: [...group.querySelectorAll('a.index__link')].map((link) => ({
        dir: dirOf(new URL(link.getAttribute('href'), BASE).href),
        name: squash(link.querySelector('.index__title').textContent),
      })),
    }),
  )
  const listed = groups.flatMap((group) => group.items.map((i) => i.dir))
  const missing = [...known].filter((dir) => !listed.includes(dir))
  const extra = listed.filter((dir) => !known.has(dir))
  if (missing.length || extra.length || listed.length !== known.size) {
    throw new Error(
      `Home e sitemap divergem. Fora da home: ${missing.join(', ')}. Fora do sitemap: ${extra.join(', ')}`,
    )
  }
  const sections = groups.map((group) =>
    [
      `## ${group.name}`,
      ...group.items.map(({ dir, name }) => {
        const page = pages[dir]
        const href = page.markdown ? `${BASE}${dir}/index.md` : page.canonical
        return `- [${name}](${href}): ${page.description}`
      }),
    ].join('\n'),
  )
  return [
    '# Simulações Online',
    `> ${metaOf(home, 'description')}`,
    ...sections,
  ].join('\n\n')
}

const build = async (siteDir) => {
  const urls = sitemapUrls(
    fs.readFileSync(path.join(siteDir, 'sitemap.xml'), 'utf8'),
  )
  const entries = await Promise.all(
    urls.map(async (url) => {
      const dir = dirOf(url)
      const file = path.join(siteDir, dir, 'index.html')
      if (WITHOUT_MARKDOWN.has(dir)) {
        const doc = new JSDOM(fs.readFileSync(file, 'utf8')).window.document
        return [
          dir,
          { description: metaOf(doc, 'description'), canonical: url },
        ]
      }
      const page = await render(file, dir)
      fs.writeFileSync(path.join(siteDir, dir, 'index.md'), page.markdown)
      fs.writeFileSync(
        file,
        injectAlternate(fs.readFileSync(file, 'utf8'), `${url}index.md`),
      )
      return [dir, page]
    }),
  )
  const pages = Object.fromEntries(entries)
  const home = new JSDOM(
    fs.readFileSync(path.join(siteDir, 'index.html'), 'utf8'),
  ).window.document
  fs.writeFileSync(
    path.join(siteDir, 'llms.txt'),
    `${buildLlms(home, pages)}\n`,
  )
}

if (require.main === module) {
  build(process.argv[2]).catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}

module.exports = { BASE, render, extract, injectAlternate, buildLlms, build }

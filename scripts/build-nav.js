#!/usr/bin/env node
/**
 * Fonte única da navegação do site.
 *
 * O site é estático e não tem bundler, mas o `<nav>` era copiado literalmente
 * nas 5 páginas — adicionar uma calculadora ou reordenar o menu exigia editar
 * 5 arquivos e manter o link ativo sincronizado na mão.
 *
 * Este script gera o header (wordmark e links das calculadoras) a partir de
 * ROUTES e o costura entre os marcadores `nav:start` / `nav:end` da home e
 * de cada calculadora. O HTML publicado continua 100%
 * estático: a navegação não depende de JavaScript no browser, o que importa
 * para indexação e para quem navega sem JS.
 *
 *   node scripts/build-nav.js           # reescreve as páginas
 *   node scripts/build-nav.js --check   # falha se alguma estiver dessincronizada
 */
const fs = require('node:fs')
const path = require('node:path')

// Ordem do menu: a mesma do índice da home.
const ROUTES = [
  { dir: 'salario-liquido', label: 'Salário líquido' },
  { dir: 'rescisao-trabalhista', label: 'Rescisão' },
  { dir: 'juros-compostos', label: 'Juros compostos' },
  { dir: 'a-vista-vs-parcelado', label: 'À vista ou parcelado' },
  { dir: 'regra-de-tres', label: 'Regra de três' },
]

// A home fica na raiz: os links dela não sobem um nível.
const HOME = '.'
const PAGES = [HOME, ...ROUTES.map(({ dir }) => dir)]

const START = '<!-- nav:start (gerado por scripts/build-nav.js) -->'
const END = '<!-- nav:end -->'
const DEFAULT_INDENT = '    '

/**
 * Markup do `<header>` para a página de `currentDir`: wordmark em texto e um
 * link por calculadora, com `aria-current="page"` no link da página atual.
 */
function renderNav(currentDir, indent = DEFAULT_INDENT) {
  const base = currentDir === HOME ? './' : '../'
  const items = ROUTES.map(({ dir, label }) => {
    const current = dir === currentDir ? ' aria-current="page"' : ''
    return `<li><a href="${base}${dir}/" class="site-nav__link"${current}>${label}</a></li>`
  })

  return [
    '<header class="site-header">',
    '  <div class="container site-header__inner">',
    `    <a href="${base}" class="wordmark">Simulações</a>`,
    '    <nav class="site-nav" aria-label="Calculadoras">',
    '      <ul class="site-nav__list">',
    ...items.map((line) => `        ${line}`),
    '      </ul>',
    '    </nav>',
    '  </div>',
    '</header>',
  ]
    .map((line) => indent + line)
    .join('\n')
}

/**
 * Substitui o bloco entre os marcadores, mantendo a indentação do marcador
 * de abertura. Lança se a página não os tiver.
 */
function stitch(html, currentDir) {
  const start = html.indexOf(START)
  const end = html.indexOf(END)

  if (start === -1 || end === -1 || end < start) {
    throw new Error(
      `marcadores "nav:start"/"nav:end" ausentes ou fora de ordem em ${pageFile(currentDir)}`,
    )
  }

  const lineStart = html.lastIndexOf('\n', start) + 1
  const indent = /^[ \t]*$/.test(html.slice(lineStart, start))
    ? html.slice(lineStart, start)
    : DEFAULT_INDENT

  const before = html.slice(0, start)
  const after = html.slice(end + END.length)
  return `${before}${START}\n${renderNav(currentDir, indent)}\n${indent}${END}${after}`
}

function pageFile(dir) {
  return dir === HOME ? 'index.html' : `${dir}/index.html`
}

function main() {
  const check = process.argv.includes('--check')
  const root = path.join(__dirname, '..')
  const stale = []

  for (const dir of PAGES) {
    const file = path.join(root, pageFile(dir))
    const current = fs.readFileSync(file, 'utf8')
    const next = stitch(current, dir)

    if (current === next) continue

    if (check) {
      stale.push(pageFile(dir))
    } else {
      fs.writeFileSync(file, next)
      console.log(`atualizado: ${pageFile(dir)}`)
    }
  }

  if (stale.length > 0) {
    console.error(
      'Navegação dessincronizada em:\n' +
        stale.map((f) => `  - ${f}`).join('\n') +
        '\n\nRode `npm run build:nav` e commite o resultado.',
    )
    process.exit(1)
  }

  console.log(check ? 'Navegação sincronizada.' : 'Navegação gerada.')
}

if (require.main === module) {
  main()
}

module.exports = { ROUTES, HOME, PAGES, START, END, renderNav, stitch }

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

// Calculadoras agrupadas por assunto. A ordem dos grupos e das rotas é a
// do menu e a do índice da home, que numera as calculadoras em sequência.
const GROUPS = [
  {
    id: 'trabalho',
    label: 'Trabalho',
    routes: [
      { dir: 'salario-liquido', label: 'Salário líquido' },
      { dir: 'irpf', label: 'Imposto de renda' },
      { dir: 'ferias', label: 'Férias' },
      { dir: 'decimo-terceiro', label: '13º salário' },
      { dir: 'rescisao-trabalhista', label: 'Rescisão' },
      { dir: 'seguro-desemprego', label: 'Seguro-desemprego' },
      { dir: 'fgts', label: 'FGTS' },
      { dir: 'clt-ou-pj', label: 'CLT ou PJ' },
    ],
  },
  {
    id: 'dinheiro',
    label: 'Dinheiro',
    routes: [
      { dir: 'juros-compostos', label: 'Juros compostos' },
      { dir: 'a-vista-vs-parcelado', label: 'À vista ou parcelado' },
      { dir: 'comparar-parcelamentos', label: 'Comparar parcelamentos' },
      { dir: 'renda-fixa', label: 'Renda fixa' },
      { dir: 'financiamento', label: 'Financiamento' },
      { dir: 'entrada-ideal', label: 'Entrada ideal' },
      { dir: 'amortizar-ou-investir', label: 'Amortizar ou investir' },
      { dir: 'cet-emprestimo', label: 'CET de empréstimo' },
      { dir: 'correcao-inflacao', label: 'Correção pela inflação' },
      { dir: 'quitar-dividas', label: 'Quitar dívidas' },
      { dir: 'alcool-ou-gasolina', label: 'Álcool ou gasolina' },
    ],
  },
  {
    id: 'matematica',
    label: 'Matemática',
    routes: [{ dir: 'regra-de-tres', label: 'Regra de três' }],
  },
]

const ROUTES = GROUPS.flatMap(({ routes }) => routes)

// A home fica na raiz: os links dela não sobem um nível.
const HOME = '.'
const PAGES = [HOME, ...ROUTES.map(({ dir }) => dir)]

const START = '<!-- nav:start (gerado por scripts/build-nav.js) -->'
const END = '<!-- nav:end -->'
const DEFAULT_INDENT = '    '

function link(base, { dir, label }, currentDir, className) {
  const current = dir === currentDir ? ' aria-current="page"' : ''
  return `<li><a href="${base}${dir}/" class="${className}"${current}>${label}</a></li>`
}

/**
 * Markup do `<header>` para a página de `currentDir`: wordmark em texto e as
 * calculadoras por grupo, com `aria-current="page"` no link da página atual.
 *
 * Os links aparecem duas vezes e o CSS mostra uma delas: no menu
 * "Calculadoras", um `popover` nativo que abre e fecha pelo botão, pela tecla
 * Esc e pelo toque fora, sem JavaScript; e, só sem suporte a popover, em
 * linha no header.
 */
function renderNav(currentDir, indent = DEFAULT_INDENT) {
  const base = currentDir === HOME ? './' : '../'

  const inline = GROUPS.flatMap(({ label, routes }) => [
    `<ul class="site-nav__list" aria-label="${label}">`,
    ...routes.map(
      (route) => `  ${link(base, route, currentDir, 'site-nav__link')}`,
    ),
    '</ul>',
  ])

  const menu = GROUPS.flatMap(({ id, label, routes }) => [
    '<div class="site-menu__group">',
    `  <p id="site-menu-${id}" class="eyebrow site-menu__title">${label}</p>`,
    `  <ul class="site-menu__list" aria-labelledby="site-menu-${id}">`,
    ...routes.map(
      (route) => `    ${link(base, route, currentDir, 'site-menu__link')}`,
    ),
    '  </ul>',
    '</div>',
  ])

  return [
    ...(currentDir === 'salario-liquido'
      ? []
      : [
          '<a class="skip-link visually-hidden" href="#conteudo">Ir para o conteúdo</a>',
        ]),
    '<header class="site-header">',
    '  <div class="container site-header__inner">',
    `    <a href="${base}" class="wordmark">Simulações</a>`,
    '    <nav class="site-nav" aria-label="Calculadoras">',
    '      <div class="site-nav__inline">',
    ...inline.map((line) => `        ${line}`),
    '      </div>',
    '      <button type="button" class="site-menu__toggle" popovertarget="site-menu">',
    '        Calculadoras',
    '      </button>',
    '      <div id="site-menu" class="site-menu" popover>',
    ...menu.map((line) => `        ${line}`),
    '      </div>',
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

module.exports = { GROUPS, ROUTES, HOME, PAGES, START, END, renderNav, stitch }

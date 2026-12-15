/**
 * @jest-environment node
 */
const fs = require('node:fs')
const path = require('node:path')
const {
  GROUPS,
  ROUTES,
  HOME,
  PAGES,
  START,
  END,
  renderNav,
  stitch,
} = require('./build-nav.js')

// Trecho do header entre dois marcadores de classe.
const inlinePart = (nav) =>
  nav.slice(nav.indexOf('site-nav__inline'), nav.indexOf('site-menu__toggle'))
const menuPart = (nav) => nav.slice(nav.indexOf('id="site-menu"'))

describe('GROUPS', () => {
  it('should group every route once, in the menu order', () => {
    expect(GROUPS.map(({ label }) => label)).toEqual([
      'Trabalho',
      'Dinheiro',
      'Matemática',
    ])
    const dirs = ROUTES.map(({ dir }) => dir)
    expect(new Set(dirs).size).toBe(dirs.length)
    expect(ROUTES).toEqual(GROUPS.flatMap(({ routes }) => routes))
  })
})

describe('renderNav', () => {
  it('should render the wordmark and every route in the inline list and in the menu, in order', () => {
    const nav = renderNav('salario-liquido')

    expect(nav).toContain('<a href="../" class="wordmark">Simulações</a>')
    for (const part of [inlinePart(nav), menuPart(nav)]) {
      for (const { dir, label } of ROUTES) {
        expect(part).toContain(`href="../${dir}/"`)
        expect(part).toContain(`>${label}</a>`)
      }
      const order = ROUTES.map(({ dir }) => part.indexOf(`href="../${dir}/"`))
      expect(order).toEqual(order.toSorted((a, b) => a - b))
    }
  })

  it('should label each group in the inline list and in the menu', () => {
    const nav = renderNav('salario-liquido')

    for (const { id, label } of GROUPS) {
      expect(nav).toContain(`<ul class="site-nav__list" aria-label="${label}">`)
      expect(nav).toContain(
        `<p id="site-menu-${id}" class="eyebrow site-menu__title">${label}</p>`,
      )
      expect(nav).toContain(`aria-labelledby="site-menu-${id}"`)
    }
  })

  it('should open the menu with a native popover, without JavaScript', () => {
    const nav = renderNav('salario-liquido')

    expect(nav).toContain(
      '<button type="button" class="site-menu__toggle" popovertarget="site-menu">',
    )
    expect(nav).toContain('<div id="site-menu" class="site-menu" popover>')
    expect(nav).not.toContain('<script')
    expect(nav).not.toMatch(/\son[a-z]+=/)
  })

  it('should mark the current page once in each form of the nav', () => {
    for (const { dir } of ROUTES) {
      const nav = renderNav(dir)
      expect(nav.match(/aria-current="page"/g)).toHaveLength(2)
      expect(inlinePart(nav)).toContain(
        `href="../${dir}/" class="site-nav__link" aria-current="page"`,
      )
      expect(menuPart(nav)).toContain(
        `href="../${dir}/" class="site-menu__link" aria-current="page"`,
      )
    }
  })

  it('should link from the site root on the home page', () => {
    const nav = renderNav(HOME)

    expect(nav).toContain('<a href="./" class="wordmark">Simulações</a>')
    for (const { dir } of ROUTES) {
      expect(nav).toContain(`href="./${dir}/"`)
    }
    expect(nav).not.toContain('href="../')
    expect(nav).not.toContain('aria-current')
  })

  it('should mark nothing as current for an unknown page', () => {
    expect(renderNav('nao-existe')).not.toContain('aria-current')
  })

  it('should not contain emoji', () => {
    expect(renderNav('salario-liquido')).not.toMatch(
      /\p{Extended_Pictographic}/u,
    )
  })
})

describe('PAGES', () => {
  it('should cover the home and every calculator', () => {
    expect(PAGES).toEqual([HOME, ...ROUTES.map(({ dir }) => dir)])
  })
})

describe('home index', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8')

  it('should list the calculators by group, in the menu order', () => {
    const titles = [
      ...html.matchAll(/class="eyebrow index-group__title">([^<]+)</g),
    ].map((match) => match[1])
    expect(titles).toEqual(GROUPS.map(({ label }) => label))

    const links = [
      ...html.matchAll(/<a href="\.\/([^/]+)\/" class="index__link">/g),
    ].map((match) => match[1])
    expect(links).toEqual(ROUTES.map(({ dir }) => dir))
  })

  it('should number the calculators continuously across groups', () => {
    const numbers = [
      ...html.matchAll(/<span class="index__n" aria-hidden="true">(\d+)</g),
    ].map((match) => match[1])
    expect(numbers).toEqual(
      ROUTES.map((_, index) => String(index + 1).padStart(2, '0')),
    )

    let next = 1
    for (const { routes } of GROUPS) {
      expect(html).toContain(`<ol class="index" start="${next}">`)
      next += routes.length
    }
  })
})

describe('stitch', () => {
  const page = `<body>\n    ${START}\n    ${END}\n  </body>`

  it('should insert the header between the markers', () => {
    const result = stitch(page, 'regra-de-tres')

    expect(result).toContain('<header class="site-header">')
    expect(result).toContain(
      'href="../regra-de-tres/" class="site-nav__link" aria-current="page"',
    )
    expect(result.startsWith('<body>')).toBe(true)
    expect(result.endsWith('</body>')).toBe(true)
  })

  it('points each generated skip link to a focusable main landmark', () => {
    for (const dir of PAGES.filter(
      (routeDir) => routeDir !== 'salario-liquido',
    )) {
      const html = fs.readFileSync(
        path.join(__dirname, '..', dir, 'index.html'),
        'utf8',
      )
      expect(html).toMatch(
        /href="#conteudo">Ir para o conteúdo<\/a>\s+<header class="site-header">/,
      )
      expect(html).toMatch(/<main id="conteudo"[^>]* tabindex="-1">/)
    }
  })

  it('should keep the indentation of the start marker', () => {
    const deep = `<body>\n      ${START}\n      ${END}\n</body>`
    const result = stitch(deep, 'regra-de-tres')

    expect(result).toContain('\n      <header class="site-header">')
    expect(result).toContain(`\n      ${END}`)
  })

  it('should replace the previous header instead of stacking a second one', () => {
    const once = stitch(page, 'regra-de-tres')
    const twice = stitch(once, 'regra-de-tres')

    expect(twice).toBe(once)
    expect(twice.match(/<header class="site-header">/g)).toHaveLength(1)
  })

  it('should switch the current link when the page changes', () => {
    const result = stitch(stitch(page, 'regra-de-tres'), 'juros-compostos')

    expect(result).toContain(
      'href="../juros-compostos/" class="site-nav__link" aria-current="page"',
    )
    expect(result).toContain('href="../regra-de-tres/" class="site-nav__link">')
  })

  it('should refuse a page without the markers', () => {
    expect(() => stitch('<body></body>', 'regra-de-tres')).toThrow(/marcadores/)
  })

  it('should refuse markers that are out of order', () => {
    expect(() => stitch(`${END}\n${START}`, 'regra-de-tres')).toThrow(
      /fora de ordem/,
    )
  })
})

describe('CSS do menu sem suporte a popover', () => {
  const css = fs.readFileSync(
    path.join(__dirname, '..', 'assets', 'global.css'),
    'utf8',
  )

  // Corpo de um bloco @ a partir da chave de abertura, com chaves aninhadas.
  function blockAfter(source, marker) {
    const start = source.indexOf('{', source.indexOf(marker))
    let depth = 0
    for (let i = start; i < source.length; i++) {
      if (source[i] === '{') depth++
      if (source[i] === '}' && --depth === 0) return source.slice(start + 1, i)
    }
    throw new Error(`bloco não fechado: ${marker}`)
  }

  const supports = blockAfter(css, '@supports selector(:popover-open)')
  const outside = css.replace(supports, '')
  const rule = (source, selector) => {
    const match = source.match(
      new RegExp(`(^|\\n)\\s*${selector.replace(/[.]/g, '\\.')} \\{([^}]*)\\}`),
    )
    return match ? match[2] : ''
  }

  it('só posiciona o painel flutuante dentro de @supports', () => {
    expect(rule(supports, '.site-menu')).toMatch(/position: fixed/)
    expect(rule(outside, '.site-menu')).not.toMatch(/position: fixed/)
  })

  it('esconde botão e painel e mostra os links em linha sem suporte', () => {
    expect(rule(outside, '.site-menu')).toMatch(/display: none/)
    expect(rule(outside, '.site-menu__toggle')).toMatch(/display: none/)
    expect(rule(outside, '.site-nav__inline')).toMatch(/display: flex/)
    expect(rule(outside, '.site-nav__inline')).toMatch(/overflow-x: auto/)
  })

  it('troca os links em linha pelo botão quando há suporte', () => {
    expect(rule(supports, '.site-nav__inline')).toMatch(/display: none/)
    expect(rule(supports, '.site-menu__toggle')).toMatch(/display: inline-flex/)
  })

  it('usa o botão em todas as larguras: nenhuma @media desfaz a troca', () => {
    const medias = [...outside.matchAll(/@media[^{]*/g)]
      .map(([marker]) =>
        blockAfter(outside.slice(outside.indexOf(marker)), marker),
      )
      .join('\n')
    expect(medias).not.toMatch(/\.site-nav__inline|\.site-menu__toggle/)
  })
})

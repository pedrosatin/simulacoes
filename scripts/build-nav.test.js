/**
 * @jest-environment node
 */
const {
  ROUTES,
  HOME,
  PAGES,
  START,
  END,
  renderNav,
  stitch,
} = require('./build-nav.js')

describe('renderNav', () => {
  it('should render the wordmark and one link per route, in order', () => {
    const nav = renderNav('salario-liquido')

    expect(nav).toContain('<a href="../" class="wordmark">Simulações</a>')
    for (const { dir, label } of ROUTES) {
      expect(nav).toContain(`href="../${dir}/"`)
      expect(nav).toContain(`>${label}</a>`)
    }

    const order = ROUTES.map(({ dir }) => nav.indexOf(`href="../${dir}/"`))
    expect(order).toEqual([...order].sort((a, b) => a - b))
  })

  it('should mark exactly the current page with aria-current', () => {
    for (const { dir } of ROUTES) {
      const nav = renderNav(dir)
      expect(nav.match(/aria-current="page"/g)).toHaveLength(1)
      expect(nav).toContain(
        `href="../${dir}/" class="site-nav__link" aria-current="page"`,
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

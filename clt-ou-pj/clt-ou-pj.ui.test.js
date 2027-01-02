/**
 * @jest-environment jsdom
 *
 * Comportamento da página CLT ou PJ com o HTML real.
 */
const fs = require('fs')
const path = require('path')

const HTML = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8')
const MARKUP = HTML.slice(HTML.indexOf('<body>') + 6, HTML.indexOf('</body>'))

const { simularCLTPJ, linhasDoAnexo, linhasDaPLR } = require('./clt-ou-pj.js')

// O Intl separa "R$" do número com espaço não separável.
const plain = (cells) => cells.map((cell) => cell.replace(/\s/g, ' '))

const byId = (id) => document.getElementById(id)
const text = (id) => byId(id).textContent.replace(/\s+/g, ' ').trim()

function fill(values) {
  Object.entries(values).forEach(([id, value]) => {
    byId(id).value = value
    byId(id).dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const submit = () =>
  byId('cpForm').dispatchEvent(
    new Event('submit', { bubbles: true, cancelable: true }),
  )

describe('simularCLTPJ', () => {
  const base = { salario: '10.000,00', faturamento: '180.000,00' }

  it('recusa valores negativos antes da máscara', () => {
    expect(simularCLTPJ({ ...base, salario: '-10.000' }).erro).toEqual({
      campo: 'cltSalario',
      mensagem:
        'Confira o salário bruto mensal: o valor não pode ser negativo.',
    })
    expect(simularCLTPJ({ ...base, plr: '−500' }).erro.campo).toBe('cltPlr')
  })

  it('exige salário e faturamento', () => {
    expect(simularCLTPJ({ faturamento: '1' }).erro.campo).toBe('cltSalario')
    expect(simularCLTPJ({ salario: '1' }).erro.campo).toBe('pjFaturamento')
  })

  it('limita valores absurdos', () => {
    expect(simularCLTPJ({ ...base, salario: '1.000.000,01' }).erro.campo).toBe(
      'cltSalario',
    )
    const acima = simularCLTPJ({ ...base, faturamento: '4.800.000,01' })
    expect(acima.erro.campo).toBe('pjFaturamento')
    expect(acima.erro.mensagem).toMatch(/limite do Simples Nacional/)
  })

  it('recusa pró-labore abaixo do mínimo ou acima do faturamento', () => {
    expect(simularCLTPJ({ ...base, proLabore: '1.000,00' }).erro.campo).toBe(
      'pjProLabore',
    )
    expect(simularCLTPJ({ ...base, proLabore: '15.000,01' }).erro.campo).toBe(
      'pjProLabore',
    )
  })

  it('usa a sugestão de pró-labore com o campo vazio', () => {
    const r = simularCLTPJ({ ...base, contador: '300,00' })
    // 28% de 180.000, menos a CPP de 4.687,20 do DAS, ÷ 12 (js/clt-pj.test.js).
    expect(r.pj.proLabore).toBe(3809.4)
    expect(r.pj.liquido).toBe(160571.64)
    expect(r.diferenca).toBe(50737.62)
  })

  it('lista o que se perde como PJ', () => {
    // 13º e férias líquidos de js/clt-pj.test.js; multa: 40% de 10.666,67;
    // seguro-desemprego: teto de R$ 2.518,65.
    const r = simularCLTPJ({ ...base, contador: '300,00' })
    expect(r.perdas).toEqual({
      decimoTerceiro: 7442.36,
      ferias: 9859.03,
      fgts: 10666.67,
      multa: 4266.67,
      seguroDesemprego: 2518.65,
    })
  })

  it('avisa do Anexo V, da retenção e das altas rendas', () => {
    const anexoV = simularCLTPJ({ ...base, proLabore: '2.000,00' })
    expect(anexoV.avisos.join(' ')).toMatch(/Anexo V/)
    const alto = simularCLTPJ({ ...base, faturamento: '1.200.000,00' })
    expect(alto.avisos.join(' ')).toMatch(/retém 10%/)
    expect(alto.avisos.join(' ')).toMatch(/altas rendas/)
  })
})

describe('tabelas de referência', () => {
  it('monta o Anexo III com as faixas e a parcela a deduzir', () => {
    expect(plain(linhasDoAnexo('III')[0])).toEqual([
      'Até R$ 180.000,00',
      '6,00%',
      '—',
    ])
    expect(plain(linhasDoAnexo('III')[1])).toEqual([
      'De R$ 180.000,01 a R$ 360.000,00',
      '11,20%',
      'R$ 9.360,00',
    ])
  })

  it('monta a PLR com a isenção de 2026', () => {
    expect(plain(linhasDaPLR()[0])).toEqual(['Até R$ 8.214,40', 'isento', '—'])
    expect(plain(linhasDaPLR()[4])[0]).toBe('Acima de R$ 16.380,38')
  })
})

describe('CLT ou PJ UI', () => {
  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date(2026, 11, 4, 10, 30),
      doNotFake: [
        'setTimeout',
        'clearTimeout',
        'setInterval',
        'clearInterval',
        'setImmediate',
        'queueMicrotask',
        'nextTick',
      ],
    })
    document.body.innerHTML = MARKUP
    jest.isolateModules(() => {
      window.initSteppers = require('../js/ui.js').initSteppers
      require('./clt-ou-pj.js')
    })
    document.dispatchEvent(new Event('DOMContentLoaded'))
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('carrega o JS compartilhado na ordem certa', () => {
    const scripts = [...HTML.matchAll(/<script src="([^"]+)"/g)].map(
      (m) => m[1],
    )
    expect(scripts).toEqual([
      '../js/utils.js',
      '../js/ui.js',
      '../js/folha.js',
      '../js/fgts.js',
      '../js/seguro-desemprego.js',
      '../js/clt-pj.js',
      '../js/webmcp.js',
      'clt-ou-pj.js',
    ])
  })

  it('tem title, description, canonical e JSON-LD', () => {
    expect(HTML).toMatch(/<title>Calculadora CLT ou PJ 2026/)
    expect(HTML).toMatch(
      /rel="canonical"\s+href="https:\/\/pedrosatin\.github\.io\/simulacoes\/clt-ou-pj\/"/,
    )
    const ld = HTML.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
    )
    expect(JSON.parse(ld[1]).url).toBe(
      'https://pedrosatin.github.io/simulacoes/clt-ou-pj/',
    )
  })

  it('não usa emoji nem cor literal', () => {
    expect(HTML).not.toMatch(/\p{Extended_Pictographic}/u)
    const css = fs.readFileSync(path.join(__dirname, 'clt-ou-pj.css'), 'utf8')
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i)
  })

  it('preenche as tabelas e os meses de abertura do MEI', () => {
    expect(byId('cpAnexoIII').children).toHaveLength(6)
    expect(byId('cpAnexoV').children).toHaveLength(6)
    expect(byId('cpPlrTable').children).toHaveLength(5)
    expect(byId('pjAbertura').options).toHaveLength(13)
  })

  it('mostra a sugestão de pró-labore ao digitar o faturamento', () => {
    fill({ pjFaturamento: '18000000' })
    expect(byId('pjFaturamento').value).toBe('180.000,00')
    expect(byId('pjProLabore').placeholder).toBe('3.809,40')
  })

  it('compara CLT de R$ 10.000 e PJ de R$ 180.000', () => {
    fill({ cltSalario: '1000000', pjFaturamento: '18000000' })
    submit()
    expect(byId('cpResults').style.display).toBe('block')
    expect(text('cpTitle')).toBe('PJ rende a mais por ano')
    expect(text('cpFigure')).toBe('R$ 50.737,62')
    expect(text('cpContext')).toMatch(/R\$ 4\.228,14 por mês/)
    expect(byId('cpPjTag').hidden).toBe(false)
    expect(text('cpCltTotal')).toBe('R$ 109.834,02')
    expect(text('cpPjTotal')).toBe('R$ 160.571,64')
    expect(text('cpPjDas')).toBe('− R$ 10.800,00')
    // IRRF zerado pelo redutor: aplica-se ao PJ, então mostra R$ 0,00.
    expect(text('cpPjIrrf')).toBe('R$ 0,00')
    expect(text('cpDasNote')).toMatch(/Anexo III/)
    expect(text('cpEquilibrioAno')).toBe('R$ 124.370,62')
    expect(byId('cpMeiTable').hidden).toBe(true)
    expect(text('cpMeiExcesso')).toMatch(/acima de 20%/)
    expect(text('cpPerdaMulta')).toBe('R$ 4.266,67')
  })

  it('conta a CPP do DAS no fator R com pró-labore de R$ 4.000', () => {
    fill({
      cltSalario: '1000000',
      pjFaturamento: '18000000',
      pjProLabore: '400000',
    })
    submit()
    // (48.000 + 4.687,20) ÷ 180.000 = 29,27%: Anexo III, líquido 160.320.
    expect(text('cpPjTotal')).toBe('R$ 160.320,00')
    expect(text('cpPjFatorR')).toBe('29,27%')
    expect(text('cpPjFatorRNote')).toMatch(/CPP/)
    expect(text('cpDasNote')).toMatch(/Anexo III/)
  })

  it('mostra o MEI quando o faturamento cabe em 2026', () => {
    byId('pjAnoMei').value = '2026'
    fill({ cltSalario: '300000', pjFaturamento: '6000000' })
    submit()
    expect(byId('cpMeiTable').hidden).toBe(false)
    expect(text('cpMeiLiquido')).toBe('R$ 58.967,40')
    expect(text('cpMeiExcesso')).toBe('')
  })

  it('tira o FGTS da soma quando desmarcado', () => {
    fill({ cltSalario: '1000000', pjFaturamento: '18000000' })
    byId('cltFgts').checked = false
    submit()
    expect(text('cpCltTotal')).toBe('R$ 99.167,35')
    expect(text('cpFgtsNote')).toMatch(/fora da soma/)
  })

  it('mostra o erro no campo e esconde o resultado', () => {
    fill({ cltSalario: '-5', pjFaturamento: '18000000' })
    expect(byId('cltSalario').value).toBe('-5')
    submit()
    expect(byId('cpError').hidden).toBe(false)
    expect(byId('cltSalario').getAttribute('aria-invalid')).toBe('true')
    expect(byId('cpResults').style.display).toBe('none')
  })

  it('aplica o limite do MEI de 2027 e atualiza o ano de abertura', () => {
    byId('pjAnoMei').value = '2027'
    byId('pjAnoMei').dispatchEvent(new Event('change', { bubbles: true }))
    expect(byId('pjAbertura').options[0].textContent).toBe('Antes de 2027')
    expect(byId('pjAbertura').options[12].textContent).toBe(
      'Em dezembro de 2027',
    )
    expect(byId('pjInicioCustos').options[1].textContent).toBe(
      'A partir de janeiro de 2027',
    )

    fill({ cltSalario: '500000', pjFaturamento: '9000000' })
    submit()
    expect(byId('cpMeiTable').hidden).toBe(false)
    expect(text('cpMeiCaption')).toBe('Como MEI (limite de 2027)')
    expect(text('cpMeiDasNote')).toBe('12 × R$ 93,15')
    expect(text('cpMeiExcesso')).toBe('')

    byId('pjAbertura').value = '12'
    fill({ pjFaturamento: '916668' })
    submit()
    expect(byId('cpMeiTable').hidden).toBe(true)
    expect(text('cpMeiExcesso')).toMatch(/limite do MEI de 2027, R\$ 9\.166,67/)
  })

  it('no Limpar, atualiza o ano nas opções de início dos custos pessoais', () => {
    byId('pjAnoMei').value = '2027'
    byId('pjAnoMei').dispatchEvent(new Event('change', { bubbles: true }))
    expect(byId('pjInicioCustos').options[12].textContent).toBe(
      'A partir de dezembro de 2027',
    )

    byId('cpForm').reset()
    // O listener de reset usa setTimeout(0) para rodar depois do reset nativo.
    return new Promise((resolve) => {
      setTimeout(() => {
        expect(byId('pjAnoMei').value).toBe('2026')
        expect(byId('pjInicioCustos').options[0].textContent).toBe('O ano todo')
        expect(byId('pjInicioCustos').options[1].textContent).toBe(
          'A partir de janeiro de 2026',
        )
        expect(byId('pjInicioCustos').options[12].textContent).toBe(
          'A partir de dezembro de 2026',
        )
        resolve()
      }, 0)
    })
  })

  it('envia o mês de início dos custos pessoais no formulário', () => {
    fill({
      cltSalario: '300000',
      pjFaturamento: '6000000',
      pjPlano: '50000',
    })
    byId('pjInicioCustos').value = '7'
    submit()
    expect(byId('cpMeiTable').hidden).toBe(false)
    expect(text('cpMeiLiquido')).toBe('R$ 55.967,40')
  })

  it('mantém o comparativo em contêiner rolável no limite do Simples Nacional', () => {
    const table = byId('cpResults').querySelector(
      '.ledger-scroll > table.ledger.comparison',
    )
    expect(table).not.toBeNull()

    fill({
      cltSalario: '8500000',
      pjFaturamento: '480000000',
    })
    submit()

    expect(byId('cpResults').style.display).toBe('block')
    expect(text('cpPjTotal')).toMatch(/^R\$ /)
  })
})

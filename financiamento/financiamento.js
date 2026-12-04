// Financiamento: SAC × Price

// As tabelas de amortização e o custo efetivo total vêm de js/financeiro.js;
// moeda e parse, de js/utils.js. Os dois são carregados antes deste arquivo.

const PRAZO_MAXIMO = 420
const TAXA_MENSAL_MAXIMA = 0.15 // 15% ao mês: acima disso é erro de digitação
const PRAZO_COM_RESUMO_ANUAL = 24 // acima deste prazo há o resumo por ano
const TR_MENSAL_MAXIMA = 0.02 // 2% ao mês: acima disso é a TR anual ou engano
// A TR pode ser zero (e foi, por anos), mas nunca negativa.
const FAIXA_TR = { min: -1e-9, max: 5 }

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
const SINAL_NEGATIVO = /[-\u2212\u2013\u2014]/

const SISTEMAS = { sac: 'SAC', price: 'Price' }

/**
 * Lê uma taxa digitada em pt-BR ("10,99") ou com ponto decimal ("10.99").
 * parseLocaleNumber trata o ponto como milhar e leria 10.99 como 1099.
 * Devolve NaN para texto vazio ou que não é um número.
 */
function lerTaxa(texto) {
  let limpo = String(texto ?? '').replace(/[%\s]/g, '')
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.')
  return /^\d+(\.\d*)?$|^\.\d+$/.test(limpo) ? Number(limpo) : NaN
}

/** Valor em reais digitado, preservando o sinal para a validação. */
function lerValor(texto) {
  const valor = parseLocaleNumber(texto)
  return SINAL_NEGATIVO.test(texto) ? -Math.abs(valor) : valor
}

/** TR presumida em % ao mês: vazio é zero e o sinal é preservado. */
function lerTR(texto) {
  const limpo = String(texto ?? '').trim()
  if (limpo === '') return 0
  if (!SINAL_NEGATIVO.test(limpo)) return lerTaxa(limpo)
  return -lerTaxa(limpo.replace(SINAL_NEGATIVO, ''))
}

/**
 * Taxa em % para fração mensal. Ao ano, a taxa efetiva vira mensal por
 * capitalização composta e a nominal, dividida por 12.
 */
function taxaMensalInformada(percentual, periodo, convencao = 'efetiva') {
  const fracao = percentual / 100
  if (periodo === 'mes') return fracao
  return convencao === 'nominal' ? fracao / 12 : taxaMensalDeAnual(fracao)
}

/** Primeiro problema da entrada, como { campo, mensagem }, ou null. */
function validarEntrada({
  valorBem,
  entrada = 0,
  taxa,
  periodo,
  convencao,
  prazo,
  seguros = 0,
  administracao = 0,
  tr = 0,
}) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
  const negativo = [
    ['assetValue', valorBem, 'O valor do bem não pode ser negativo.'],
    ['downPayment', entrada, 'A entrada não pode ser negativa.'],
    ['term', prazo, 'O prazo não pode ser negativo.'],
    ['insurance', seguros, 'Os seguros não podem ser negativos.'],
    [
      'adminFee',
      administracao,
      'A taxa de administração não pode ser negativa.',
    ],
    ['trRate', tr, 'A TR presumida não pode ser negativa.'],
  ].find(([, valor]) => valor < 0)
  if (negativo) return erro(negativo[0], negativo[2])
  if (!(valorBem > 0)) return erro('assetValue', 'Informe o valor do bem.')
  if (entrada >= valorBem) {
    return erro(
      'downPayment',
      'A entrada precisa ser menor que o valor do bem.',
    )
  }
  if (!(taxa >= 0)) {
    return erro('rate', 'Informe a taxa de juros (use 0 se não houver).')
  }
  if (taxaMensalInformada(taxa, periodo, convencao) > TAXA_MENSAL_MAXIMA) {
    return erro(
      'rate',
      'Taxa acima de 15% ao mês. Confira o número e se ela é ao mês ou ao ano.',
    )
  }
  if (!(Number.isInteger(prazo) && prazo >= 1 && prazo <= PRAZO_MAXIMO)) {
    return erro('term', `Informe o prazo em meses, de 1 a ${PRAZO_MAXIMO}.`)
  }
  if (!(tr / 100 <= TR_MENSAL_MAXIMA)) {
    return erro('trRate', 'Informe a TR presumida ao mês, de 0 a 2%.')
  }
  return null
}

/** Calcula os dois sistemas para a mesma entrada já validada. */
function compararSistemas({
  valorBem,
  entrada = 0,
  taxa,
  periodo,
  convencao,
  prazo,
  seguros = 0,
  administracao = 0,
  tr = 0,
}) {
  const financiado = Math.round((valorBem - entrada) * 100) / 100
  const taxaMensal = taxaMensalInformada(taxa, periodo, convencao)
  const custoMensal = seguros + administracao
  const trMensal = tr / 100

  const montar = (tabela) => {
    const resultado = tabela(financiado, taxaMensal, prazo, {
      custoMensal,
      trMensal,
    })
    return {
      ...resultado,
      primeira: resultado.parcelas[0].parcela,
      ultima: resultado.parcelas[prazo - 1].parcela,
      cet: custoEfetivoTotal(financiado, resultado.parcelas),
    }
  }

  return {
    financiado,
    taxaMensal,
    taxaAnual: taxaAnualDeMensal(taxaMensal),
    prazo,
    custoMensal,
    trMensal,
    sac: montar(tabelaSAC),
    price: montar(tabelaPrice),
  }
}

/** A frase de destaque e a explicação sobre a primeira parcela. */
function resumirComparacao({ sac, price }) {
  const juros = Math.round((price.totalJuros - sac.totalJuros) * 100) / 100
  const primeira = Math.round((sac.primeira - price.primeira) * 100) / 100

  let manchete = 'SAC e Price pagam os mesmos juros'
  if (juros > 0) {
    manchete = `Price paga ${formatCurrency(juros)} a mais de juros que o SAC`
  } else if (juros < 0) {
    manchete = `SAC paga ${formatCurrency(-juros)} a mais de juros que a Price`
  }

  let parcelas = 'A primeira parcela é igual nos dois.'
  if (primeira > 0) {
    parcelas = `Em troca, a primeira parcela da Price é ${formatCurrency(primeira)} menor.`
  } else if (primeira < 0) {
    parcelas = `A primeira parcela do SAC é ${formatCurrency(-primeira)} menor.`
  }

  return { diferencaJuros: juros, manchete, parcelas }
}

/**
 * Totais por ano de contrato (meses 1 a 12, 13 a 24...):
 * [{ ano, pago, juros, amortizacao, saldo }], com o saldo no fim do ano e,
 * se as parcelas tiverem TR, a `correcao` do ano.
 */
function resumirPorAno(parcelas) {
  const anos = []
  for (let inicio = 0; inicio < parcelas.length; inicio += 12) {
    const meses = parcelas.slice(inicio, inicio + 12)
    const somar = (campo) =>
      meses.reduce((soma, p) => soma + Math.round(p[campo] * 100), 0) / 100
    anos.push({
      ano: inicio / 12 + 1,
      pago: somar('parcela'),
      juros: somar('juros'),
      amortizacao: somar('amortizacao'),
      saldo: meses[meses.length - 1].saldo,
      ...(meses[0].correcao !== undefined && { correcao: somar('correcao') }),
    })
  }
  return anos
}

/** "0,9489% a.m." e "12,00% a.a." */
function formatarTaxaMensal(fracao) {
  return `${formatPercent(fracao * 100, 4)} a.m.`
}

function formatarTaxaAnual(fracao) {
  return `${formatPercent(fracao * 100, 2)} a.a.`
}

/** A frase da nota sobre a TR, conforme ela entre ou não na conta. */
function notaTR(trMensal) {
  return trMensal > 0
    ? `Esta conta presume TR de ${formatPercent(trMensal * 100, 4)} em todos os meses. A TR real muda a cada período, então as parcelas e o total do contrato serão outros.`
    : 'A conta só inclui a TR se você informar uma TR presumida junto dos custos mensais. Sem ela, em um contrato com TR positiva as parcelas e o total ficam maiores que os daqui.'
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('loanForm')
    if (!form) return

    const result = byId('loanResults')
    const empty = byId('loanEmpty')
    const errorBox = byId('loanError')
    const amortization = byId('amortizationSection')
    const tabs = Array.from(amortization.querySelectorAll('[data-system]'))
    const FIELDS = [
      'assetValue',
      'downPayment',
      'rate',
      'term',
      'insurance',
      'adminFee',
      'trRate',
    ]

    let comparison = null
    let system = 'sac'

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    for (const id of ['assetValue', 'downPayment', 'insurance', 'adminFee']) {
      byId(id).addEventListener('input', () => {
        // Com sinal negativo o texto fica como está, para a validação ver.
        if (SINAL_NEGATIVO.test(byId(id).value)) return
        applyMoneyMask(byId(id), { symbol: false })
      })
    }

    /** Convenção só vale para taxa anual; a prévia mostra as duas taxas. */
    function renderRate() {
      const periodo = byId('ratePeriod').value
      byId('conventionField').hidden = periodo !== 'ano'
      const taxa = lerTaxa(byId('rate').value)
      const mensal = taxaMensalInformada(
        taxa,
        periodo,
        byId('rateConvention').value,
      )
      const valid = mensal >= 0 && mensal <= TAXA_MENSAL_MAXIMA
      byId('ratePreview').hidden = !valid
      setText(
        'ratePreview',
        valid
          ? `Taxa do mês: ${formatPercent(mensal * 100, 4)}. Equivalente efetiva: ${formatarTaxaAnual(taxaAnualDeMensal(mensal))}`
          : '',
      )
    }

    byId('rate').addEventListener('input', renderRate)
    byId('ratePeriod').addEventListener('change', renderRate)
    byId('rateConvention').addEventListener('change', renderRate)

    // A última TR publicada é só referência: o campo continua em zero.
    fetchSerieBCB(SERIES_BCB.TR, { faixa: FAIXA_TR }).then((tr) => {
      if (tr.fallback) return
      setText(
        'trLast',
        `Última TR: ${formatPercent(tr.valor, 4)} em ${tr.data} (Banco Central).`,
      )
      byId('trLast').hidden = false
    })

    function showError(error) {
      errorBox.textContent = error ? error.mensagem : ''
      errorBox.hidden = !error
      FIELDS.forEach((id) => {
        const invalid = error?.campo === id
        byId(id).classList.toggle('error', invalid)
        byId(id).setAttribute('aria-invalid', String(invalid))
      })
      if (!error) return
      const field = byId(error.campo)
      const details = field.closest('details')
      if (details) details.open = true
      field.focus()
    }

    function hideResults() {
      comparison = null
      result.style.display = 'none'
      amortization.hidden = true
      empty.hidden = false
    }

    /** Linhas de uma tabela: a primeira célula é o cabeçalho da linha. */
    function fillRows(tbody, rows) {
      const fragment = document.createDocumentFragment()
      for (const [head, ...cells] of rows) {
        const tr = document.createElement('tr')
        const th = document.createElement('th')
        th.scope = 'row'
        th.textContent = head
        tr.appendChild(th)
        for (const cell of cells) {
          const td = document.createElement('td')
          td.textContent = cell
          tr.appendChild(td)
        }
        fragment.appendChild(tr)
      }
      tbody.replaceChildren(fragment)
    }

    function renderTable() {
      const table = comparison[system]
      const withCosts = comparison.custoMensal > 0
      const withTR = comparison.trMensal > 0
      const money = (value) => formatNumber(value, 2)

      tabs.forEach((tab) => {
        const active = tab.dataset.system === system
        tab.classList.toggle('active', active)
        tab.setAttribute('aria-selected', String(active))
      })
      byId('amortizationPanel').setAttribute(
        'aria-labelledby',
        system === 'sac' ? 'tabSAC' : 'tabPrice',
      )

      const long = comparison.prazo > PRAZO_COM_RESUMO_ANUAL
      byId('yearlyBlock').hidden = !long
      setText('yearlyTitle', `Resumo por ano, ${SISTEMAS[system]}`)
      byId('yearlyTrHeader').hidden = !withTR
      fillRows(
        byId('yearlyBody'),
        long
          ? resumirPorAno(table.parcelas).map((a) => [
              `${a.ano}º`,
              money(a.pago),
              money(a.juros),
              money(a.amortizacao),
              ...(withTR ? [money(a.correcao)] : []),
              money(a.saldo),
            ])
          : [],
      )

      setText('monthlyTitle', `Mês a mês, ${SISTEMAS[system]}`)
      byId('costsHeader').hidden = !withCosts
      byId('trHeader').hidden = !withTR
      fillRows(
        byId('monthlyBody'),
        table.parcelas.map((p) => [
          String(p.mes),
          money(p.parcela),
          money(p.juros),
          money(p.amortizacao),
          ...(withCosts ? [money(p.custo)] : []),
          ...(withTR ? [money(p.correcao)] : []),
          money(p.saldo),
        ]),
      )
      byId('monthlyScroll').scrollTop = 0
    }

    function displayResults() {
      const { sac, price } = comparison
      const summary = resumirComparacao(comparison)

      setText('headline', summary.manchete)
      setText('financedValue', formatCurrency(comparison.financiado))
      setText('termValue', pluralize(comparison.prazo, 'mês', 'meses'))
      setText(
        'rateValue',
        `${formatarTaxaMensal(comparison.taxaMensal)} (${formatarTaxaAnual(comparison.taxaAnual)} efetivos)`,
      )
      setText('trNote', notaTR(comparison.trMensal))
      setText('headlineNote', summary.parcelas)

      for (const [key, table] of [
        ['sac', sac],
        ['price', price],
      ]) {
        setText(`${key}First`, formatCurrency(table.primeira))
        setText(`${key}Last`, formatCurrency(table.ultima))
        setText(`${key}Costs`, formatCurrency(table.totalCustos))
        setText(`${key}TR`, formatCurrency(table.totalCorrecao ?? 0))
        setText(`${key}Total`, formatCurrency(table.totalPago))
        setText(`${key}Interest`, formatCurrency(table.totalJuros))
        setText(`${key}CetYear`, formatPercent(table.cet.anual * 100, 2))
        setText(`${key}CetMonth`, formatPercent(table.cet.mensal * 100, 4))
      }
      byId('costsRow').hidden = !(comparison.custoMensal > 0)
      byId('trRow').hidden = !(comparison.trMensal > 0)

      empty.hidden = true
      result.style.display = 'block'
      amortization.hidden = false
      renderTable()

      // Em uma coluna o resultado fica abaixo do botão: rola até ele.
      const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
      if (singleColumn !== false) {
        const reduce = window.matchMedia?.(
          '(prefers-reduced-motion: reduce)',
        ).matches
        result.scrollIntoView({
          behavior: reduce ? 'auto' : 'smooth',
          block: 'start',
        })
      }
    }

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        system = tab.dataset.system
        if (comparison) renderTable()
      })
    })

    form.addEventListener('reset', () => {
      showError(null)
      hideResults()
      // O evento vem antes de os campos voltarem ao padrão (taxa anual).
      byId('conventionField').hidden = false
      byId('ratePreview').hidden = true
      setText('ratePreview', '')
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = {
        valorBem: lerValor(byId('assetValue').value),
        entrada: lerValor(byId('downPayment').value),
        taxa: lerTaxa(byId('rate').value),
        periodo: byId('ratePeriod').value,
        convencao: byId('rateConvention').value,
        prazo: Number(byId('term').value || NaN),
        seguros: lerValor(byId('insurance').value),
        administracao: lerValor(byId('adminFee').value),
        tr: lerTR(byId('trRate').value),
      }

      const error = validarEntrada(data)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      comparison = compararSistemas(data)
      displayResults()
    })
  })
}

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PRAZO_MAXIMO,
    PRAZO_COM_RESUMO_ANUAL,
    lerTaxa,
    lerValor,
    lerTR,
    taxaMensalInformada,
    validarEntrada,
    compararSistemas,
    resumirComparacao,
    resumirPorAno,
  }
}

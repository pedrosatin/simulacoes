// Financiamento: SAC × Price

// As tabelas de amortização e o custo efetivo total vêm de js/financeiro.js;
// moeda e parse, de js/utils.js. Os dois são carregados antes deste arquivo.

const PRAZO_MAXIMO = 420
const TAXA_MENSAL_MAXIMA = 0.15 // 15% ao mês: acima disso é erro de digitação
const PRAZO_COM_RESUMO_ANUAL = 24 // acima deste prazo há o resumo por ano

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

/** Taxa em % ao mês ou ao ano para fração mensal (conversão composta). */
function taxaMensalInformada(percentual, periodo) {
  const fracao = percentual / 100
  return periodo === 'mes' ? fracao : taxaMensalDeAnual(fracao)
}

/** Primeiro problema da entrada, como { campo, mensagem }, ou null. */
function validarEntrada({ valorBem, entrada, taxa, periodo, prazo }) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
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
  if (taxaMensalInformada(taxa, periodo) > TAXA_MENSAL_MAXIMA) {
    return erro(
      'rate',
      'Taxa acima de 15% ao mês. Confira o número e se ela é ao mês ou ao ano.',
    )
  }
  if (!(Number.isInteger(prazo) && prazo >= 1 && prazo <= PRAZO_MAXIMO)) {
    return erro('term', `Informe o prazo em meses, de 1 a ${PRAZO_MAXIMO}.`)
  }
  return null
}

/** Calcula os dois sistemas para a mesma entrada já validada. */
function compararSistemas({
  valorBem,
  entrada = 0,
  taxa,
  periodo,
  prazo,
  seguros = 0,
  administracao = 0,
}) {
  const financiado = Math.round((valorBem - entrada) * 100) / 100
  const taxaMensal = taxaMensalInformada(taxa, periodo)
  const custoMensal = seguros + administracao

  const montar = (tabela) => {
    const resultado = tabela(financiado, taxaMensal, prazo, { custoMensal })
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
 * [{ ano, pago, juros, amortizacao, saldo }], com o saldo no fim do ano.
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
    const FIELDS = ['assetValue', 'downPayment', 'rate', 'term']

    let comparison = null
    let system = 'sac'

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    for (const id of ['assetValue', 'downPayment', 'insurance', 'adminFee']) {
      byId(id).addEventListener('input', () =>
        applyMoneyMask(byId(id), { symbol: false }),
      )
    }

    function showError(error) {
      errorBox.textContent = error ? error.mensagem : ''
      errorBox.hidden = !error
      FIELDS.forEach((id) => {
        const invalid = error?.campo === id
        byId(id).classList.toggle('error', invalid)
        byId(id).setAttribute('aria-invalid', String(invalid))
      })
      if (error) byId(error.campo).focus()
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
      fillRows(
        byId('yearlyBody'),
        long
          ? resumirPorAno(table.parcelas).map((a) => [
              `${a.ano}º`,
              money(a.pago),
              money(a.juros),
              money(a.amortizacao),
              money(a.saldo),
            ])
          : [],
      )

      setText('monthlyTitle', `Mês a mês, ${SISTEMAS[system]}`)
      byId('costsHeader').hidden = !withCosts
      fillRows(
        byId('monthlyBody'),
        table.parcelas.map((p) => [
          String(p.mes),
          money(p.parcela),
          money(p.juros),
          money(p.amortizacao),
          ...(withCosts ? [money(p.custo)] : []),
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
        `${formatarTaxaMensal(comparison.taxaMensal)} (${formatarTaxaAnual(comparison.taxaAnual)})`,
      )
      setText('headlineNote', summary.parcelas)

      for (const [key, table] of [
        ['sac', sac],
        ['price', price],
      ]) {
        setText(`${key}First`, formatCurrency(table.primeira))
        setText(`${key}Last`, formatCurrency(table.ultima))
        setText(`${key}Costs`, formatCurrency(table.totalCustos))
        setText(`${key}Total`, formatCurrency(table.totalPago))
        setText(`${key}Interest`, formatCurrency(table.totalJuros))
        setText(`${key}CetYear`, formatPercent(table.cet.anual * 100, 2))
        setText(`${key}CetMonth`, formatPercent(table.cet.mensal * 100, 4))
      }
      byId('costsRow').hidden = !(comparison.custoMensal > 0)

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
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = {
        valorBem: parseLocaleNumber(byId('assetValue').value),
        entrada: parseLocaleNumber(byId('downPayment').value),
        taxa: lerTaxa(byId('rate').value),
        periodo: byId('ratePeriod').value,
        prazo: Number(byId('term').value || NaN),
        seguros: parseLocaleNumber(byId('insurance').value),
        administracao: parseLocaleNumber(byId('adminFee').value),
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
    taxaMensalInformada,
    validarEntrada,
    compararSistemas,
    resumirComparacao,
    resumirPorAno,
  }
}

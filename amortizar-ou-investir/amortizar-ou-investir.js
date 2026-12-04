// Amortizar o financiamento ou investir?

// As tabelas com amortização extra, o CDI e o IR vêm de js/financeiro.js; a
// comparação dos três caminhos, de js/amortizar.js; moeda e parse, de
// js/utils.js. Os três são carregados antes deste arquivo.

const PRAZO_MAXIMO = 420
const TAXA_MENSAL_MAXIMA = 0.15 // 15% ao mês: acima disso é erro de digitação
const TR_MENSAL_MAXIMA = 0.02 // 2% ao mês: acima disso é a TR anual ou engano
const VALOR_MAXIMO = 100_000_000 // R$ 100 milhões: acima disso é engano
const CDI_MAXIMO = 100 // % ao ano, a mesma faixa do SGS
const PERCENTUAL_CDI_MAXIMO = 300
const CDI_REFERENCIA = 13.65 // % a.a., se o Banco Central não responder

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
const SINAL_NEGATIVO = /[-−–—]/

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

/** Taxa digitada que pode vir com sinal: vazio é `vazio`, o sinal fica. */
function lerTaxaComSinal(texto, vazio = NaN) {
  const limpo = String(texto ?? '').trim()
  if (limpo === '') return vazio
  if (!SINAL_NEGATIVO.test(limpo)) return lerTaxa(limpo)
  return -lerTaxa(limpo.replace(SINAL_NEGATIVO, ''))
}

/** Valor em reais digitado, preservando o sinal; vazio é zero. */
function lerValor(texto) {
  if (String(texto ?? '').trim() === '') return 0
  const valor = parseLocaleNumber(texto)
  return SINAL_NEGATIVO.test(texto) ? -Math.abs(valor) : valor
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
  saldo,
  taxa,
  periodo,
  convencao,
  prazo,
  extraUnico = 0,
  mesExtra = 1,
  extraMensal = 0,
  percentualCDI,
  cdi,
  tr = 0,
}) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
  const negativo = [
    ['balance', saldo, 'O saldo devedor não pode ser negativo.'],
    ['rate', taxa, 'A taxa de juros não pode ser negativa.'],
    ['term', prazo, 'O prazo não pode ser negativo.'],
    ['oneOff', extraUnico, 'O valor único não pode ser negativo.'],
    ['oneOffMonth', mesExtra, 'O mês do valor único não pode ser negativo.'],
    ['monthly', extraMensal, 'O valor por mês não pode ser negativo.'],
    ['cdiPercent', percentualCDI, 'A rentabilidade não pode ser negativa.'],
    ['cdi', cdi, 'O CDI não pode ser negativo.'],
    ['trRate', tr, 'A TR presumida não pode ser negativa.'],
  ].find(([, valor]) => valor < 0)
  if (negativo) return erro(negativo[0], negativo[2])

  if (!(saldo > 0)) return erro('balance', 'Informe o saldo devedor.')
  if (saldo > VALOR_MAXIMO) {
    return erro('balance', 'Saldo acima de R$ 100 milhões. Confira o número.')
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
    return erro(
      'term',
      `Informe o prazo restante em meses, de 1 a ${PRAZO_MAXIMO}.`,
    )
  }
  for (const [campo, valor] of [
    ['oneOff', extraUnico],
    ['monthly', extraMensal],
  ]) {
    if (!Number.isFinite(valor)) return erro(campo, 'Confira o valor.')
    if (valor > VALOR_MAXIMO) {
      return erro(campo, 'Valor acima de R$ 100 milhões. Confira o número.')
    }
  }
  if (!(extraUnico > 0 || extraMensal > 0)) {
    return erro('oneOff', 'Informe o valor único, o valor por mês ou os dois.')
  }
  if (
    extraUnico > 0 &&
    !(Number.isInteger(mesExtra) && mesExtra >= 1 && mesExtra <= prazo)
  ) {
    return erro('oneOffMonth', `Informe o mês do valor único, de 1 a ${prazo}.`)
  }
  if (!(percentualCDI > 0 && percentualCDI <= PERCENTUAL_CDI_MAXIMO)) {
    return erro(
      'cdiPercent',
      `Informe a rentabilidade, acima de 0 e até ${PERCENTUAL_CDI_MAXIMO}% do CDI.`,
    )
  }
  if (!(cdi > 0 && cdi <= CDI_MAXIMO)) {
    return erro('cdi', `Informe o CDI ao ano, acima de 0 e até ${CDI_MAXIMO}%.`)
  }
  if (!(tr / 100 <= TR_MENSAL_MAXIMA)) {
    return erro('trRate', 'Informe a TR presumida ao mês, de 0 a 2%.')
  }
  return null
}

/** Os três caminhos para uma entrada já validada. */
function calcular(dados, dataBase = new Date()) {
  const taxaMensal = taxaMensalInformada(
    dados.taxa,
    dados.periodo,
    dados.convencao,
  )
  return {
    taxaMensal,
    ...compararAmortizarOuInvestir({
      saldo: dados.saldo,
      taxaMensal,
      prazo: dados.prazo,
      sistema: dados.sistema,
      trMensal: (dados.tr ?? 0) / 100,
      extraUnico:
        dados.extraUnico > 0
          ? { valor: dados.extraUnico, mes: dados.mesExtra }
          : undefined,
      extraMensal: dados.extraMensal ?? 0,
      cdiAnual: dados.cdi / 100,
      percentualCDI: dados.percentualCDI / 100,
      isento: Boolean(dados.isento),
      dataBase,
    }),
  }
}

/** Nome do caminho começando em minúscula, para o meio da frase. */
function minuscula(texto) {
  return texto.charAt(0).toLowerCase() + texto.slice(1)
}

/** A manchete: quem vence e por quanto, contra o segundo colocado. */
function manchete({ ranking, diferenca }) {
  const [primeiro, segundo, terceiro] = ranking
  if (!(diferenca > 0) && terceiro.patrimonio === primeiro.patrimonio) {
    return 'Os três caminhos empatam'
  }
  if (!(diferenca > 0)) {
    return `${primeiro.nome} e ${minuscula(segundo.nome)} empatam`
  }
  return `${primeiro.nome} deixa ${formatCurrency(diferenca)} a mais que ${minuscula(segundo.nome)}`
}

/** "mês 9" e, se acabar antes do horizonte, "3 meses antes". */
function descreverPrazo(prazoFinal, horizonte) {
  const antes = horizonte - prazoFinal
  return {
    mes: `mês ${prazoFinal}`,
    antes: antes > 0 ? `${pluralize(antes, 'mês', 'meses')} antes` : '',
  }
}

/** "0,9489% a.m." */
function formatarTaxaMensal(fracao) {
  return `${formatPercent(fracao * 100, 4)} a.m.`
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('payoffForm')
    if (!form) return

    const result = byId('payoffResults')
    const empty = byId('payoffEmpty')
    const errorBox = byId('payoffError')
    const FIELDS = [
      'balance',
      'rate',
      'term',
      'oneOff',
      'oneOffMonth',
      'monthly',
      'cdiPercent',
      'cdi',
      'trRate',
    ]
    let cdiEditado = false

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    for (const id of ['balance', 'oneOff', 'monthly']) {
      byId(id).addEventListener('input', () => {
        // Com sinal negativo o texto fica como está, para a validação ver.
        if (SINAL_NEGATIVO.test(byId(id).value)) return
        applyMoneyMask(byId(id), { symbol: false })
      })
    }

    /** Convenção só vale para taxa anual; a prévia mostra a taxa do mês. */
    function renderRate() {
      const periodo = byId('ratePeriod').value
      byId('conventionField').hidden = periodo !== 'ano'
      const mensal = taxaMensalInformada(
        lerTaxa(byId('rate').value),
        periodo,
        byId('rateConvention').value,
      )
      const valid = mensal >= 0 && mensal <= TAXA_MENSAL_MAXIMA
      byId('ratePreview').hidden = !valid
      setText(
        'ratePreview',
        valid
          ? `Taxa do mês: ${formatPercent(mensal * 100, 4)}. Equivalente efetiva: ${formatPercent(taxaAnualDeMensal(mensal) * 100, 2)} a.a.`
          : '',
      )
    }

    byId('rate').addEventListener('input', renderRate)
    byId('ratePeriod').addEventListener('change', renderRate)
    byId('rateConvention').addEventListener('change', renderRate)
    byId('cdi').addEventListener('input', () => {
      cdiEditado = true
    })

    // O último CDI preenche o campo, se a pessoa ainda não mexeu nele.
    fetchSerieBCB(SERIES_BCB.CDI, { fallback: CDI_REFERENCIA }).then((cdi) => {
      setText('cdiLast', `${formatPercent(cdi.valor, 2)} a.a.`)
      setText(
        'cdiLastDate',
        cdi.fallback
          ? 'referência, sem resposta do Banco Central'
          : `em ${cdi.data}, Banco Central`,
      )
      // "Limpar" volta a este CDI, e não ao valor de referência do HTML.
      byId('cdi').defaultValue = formatNumber(cdi.valor, 2)
      if (!cdiEditado) byId('cdi').value = formatNumber(cdi.valor, 2)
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
      result.style.display = 'none'
      empty.hidden = false
    }

    function displayResults(r, dados) {
      const money = (valor) => formatCurrency(valor)
      // Na tabela de três colunas os valores vão sem o R$ (a legenda avisa).
      const cell = (valor) => formatNumber(valor, 2)
      setText('headline', manchete(r))

      const extras = [
        dados.extraUnico > 0 &&
          `${money(dados.extraUnico)} no mês ${dados.mesExtra}`,
        dados.extraMensal > 0 && `${money(dados.extraMensal)} por mês`,
      ].filter(Boolean)
      const comTR = dados.tr > 0
      const tr = comTR
        ? ` O saldo é corrigido pela TR presumida de ${formatPercent(dados.tr, 4)} ao mês.`
        : ''
      setText(
        'context',
        `${money(dados.saldo)} a ${formatarTaxaMensal(r.taxaMensal)} em ${pluralize(r.horizonte, 'mês', 'meses')}, ${dados.sistema === 'price' ? 'Price' : 'SAC'}, com ${extras.join(' e ')}.${tr} A aplicação rende ${formatarTaxaMensal(r.taxaInvestimento)} ${dados.isento ? '(isenta de IR)' : 'antes do IR'}.`,
      )
      byId('trSavedRow').hidden = !comTR
      setText('horizonNote', `no mês ${r.horizonte}`)
      setText('savedNote', 'contra manter o contrato')

      const comExtraAntesDoFim = r.ranking.some((c) => c.parcelaDepois !== null)
      byId('afterRow').hidden = !comExtraAntesDoFim

      for (const caminho of CAMINHOS) {
        const c = r.caminhos[caminho]
        const prazo = descreverPrazo(c.prazoFinal, r.horizonte)
        setText(`${caminho}Term`, prazo.mes)
        setText(`${caminho}TermNote`, prazo.antes)
        setText(
          `${caminho}After`,
          c.parcelaDepois === null ? 'quitado' : cell(c.parcelaDepois),
        )
        setText(`${caminho}Last`, cell(c.ultimaParcela))
        setText(`${caminho}Interest`, cell(c.jurosPagos))
        setText(`${caminho}Saved`, cell(c.jurosEconomizados))
        setText(`${caminho}TrSaved`, cell(c.correcaoEconomizada))
        setText(`${caminho}Invested`, cell(c.aplicacao.aportado))
        setText(`${caminho}Tax`, cell(c.aplicacao.ir + c.aplicacao.iof))
        setText(`${caminho}Wealth`, cell(c.patrimonio))
      }
      result.querySelectorAll('[data-path]').forEach((cell) => {
        cell.classList.toggle(
          'is-best',
          r.diferenca > 0 && cell.dataset.path === r.vencedor,
        )
      })

      empty.hidden = true
      result.style.display = 'block'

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

    form.addEventListener('reset', () => {
      showError(null)
      hideResults()
      // O evento vem antes de os campos voltarem ao padrão (taxa anual).
      byId('conventionField').hidden = false
      byId('ratePreview').hidden = true
      setText('ratePreview', '')
      cdiEditado = false
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const dados = {
        saldo: lerValor(byId('balance').value) || NaN,
        taxa: lerTaxaComSinal(byId('rate').value),
        periodo: byId('ratePeriod').value,
        convencao: byId('rateConvention').value,
        prazo: Number(byId('term').value || NaN),
        sistema: byId('system').value,
        extraUnico: lerValor(byId('oneOff').value),
        mesExtra: Number(byId('oneOffMonth').value || NaN),
        extraMensal: lerValor(byId('monthly').value),
        percentualCDI: lerTaxaComSinal(byId('cdiPercent').value),
        cdi: lerTaxaComSinal(byId('cdi').value),
        isento: byId('exempt').checked,
        tr: lerTaxaComSinal(byId('trRate').value, 0),
      }

      const error = validarEntrada(dados)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      displayResults(calcular(dados), dados)
    })
  })
}

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PRAZO_MAXIMO,
    VALOR_MAXIMO,
    lerTaxa,
    lerTaxaComSinal,
    lerValor,
    taxaMensalInformada,
    validarEntrada,
    calcular,
    manchete,
    descreverPrazo,
  }
}

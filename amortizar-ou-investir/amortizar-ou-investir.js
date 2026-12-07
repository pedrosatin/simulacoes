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

function contextoComparacao(r, dados) {
  const extras = [
    dados.extraUnico > 0 &&
      `${formatCurrency(dados.extraUnico)} no mês ${dados.mesExtra}`,
    dados.extraMensal > 0 && `${formatCurrency(dados.extraMensal)} por mês`,
  ].filter(Boolean)
  const comTR = dados.tr > 0
  const tr = comTR
    ? ` O saldo é corrigido pela TR presumida de ${formatPercent(dados.tr, 4)} ao mês.`
    : ''
  return `${formatCurrency(dados.saldo)} a ${formatarTaxaMensal(r.taxaMensal)} em ${pluralize(r.horizonte, 'mês', 'meses')}, ${dados.sistema === 'price' ? 'Price' : 'SAC'}, com ${extras.join(' e ')}.${tr} A aplicação rende ${formatarTaxaMensal(r.taxaInvestimento)} ${dados.isento ? '(isenta de IR)' : 'antes do IR'}.`
}

function buscarCDIAmortizacao() {
  return fetchSerieBCB(SERIES_BCB.CDI, { fallback: CDI_REFERENCIA })
}

function amortizarWebMCPTools({
  buscarCDI = buscarCDIAmortizacao,
  buscarTR = buscarTRFinanciamento,
  hoje = () => new Date(),
} = {}) {
  const numero = { type: 'number' }
  const texto = { type: 'string' }
  const reais = { ...numero, minimum: 0, maximum: VALOR_MAXIMO }
  const mes = { type: 'integer', minimum: 1, maximum: PRAZO_MAXIMO }
  const caminho = toolObjectSchema(
    {
      mes_quitacao: mes,
      parcela_apos_extra: {
        ...numero,
        description:
          'Parcela após o primeiro extra, omitida quando não há parcela depois dele.',
      },
      ultima_parcela: numero,
      juros_pagos: numero,
      juros_economizados: numero,
      correcao_economizada: numero,
      aportado: numero,
      impostos: numero,
      patrimonio: numero,
    },
    [
      'mes_quitacao',
      'ultima_parcela',
      'juros_pagos',
      'juros_economizados',
      'correcao_economizada',
      'aportado',
      'impostos',
      'patrimonio',
    ],
  )

  return [
    defineWebMCPTool({
      name: 'calcular_amortizar_ou_investir',
      title: 'Comparar amortização e investimento',
      description:
        'Compara o patrimônio líquido em reais ao reduzir prazo, reduzir parcela ou investir o extra, com as regras de IR e IOF vigentes em 2026.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          saldo_devedor: { ...reais, exclusiveMinimum: 0 },
          juros: toolJurosFinanciamentoSchema(TAXA_MENSAL_MAXIMA),
          prazo_meses: mes,
          sistema: { type: 'string', enum: ['sac', 'price'], default: 'sac' },
          extra_unico: {
            ...reais,
            default: 0,
            description:
              'Valor único em reais. Pelo menos um dos extras deve ser positivo.',
          },
          mes_extra: {
            ...mes,
            default: 1,
            description:
              'Mês do extra único. Se houver extra único, deve estar dentro do prazo restante.',
          },
          extra_mensal: {
            ...reais,
            default: 0,
            description:
              'Valor mensal em reais. Pelo menos um dos extras deve ser positivo.',
          },
          percentual_cdi: {
            ...numero,
            exclusiveMinimum: 0,
            maximum: PERCENTUAL_CDI_MAXIMO,
            default: 100,
            description:
              'Rentabilidade em percentual do CDI (100 = 100% do CDI).',
          },
          cdi_anual_pct: {
            ...numero,
            exclusiveMinimum: 0,
            maximum: CDI_MAXIMO,
            description:
              'CDI em % ao ano. Se omitido, consulta a série 4389 do Banco Central.',
          },
          isento: {
            type: 'boolean',
            default: false,
            description: 'Aplicação isenta de IR e IOF.',
          },
          tr_mensal_pct: {
            ...numero,
            minimum: 0,
            maximum: TR_MENSAL_MAXIMA * 100,
            description:
              'TR presumida em % ao mês. Se omitida, consulta a série 7811 do Banco Central.',
          },
        },
        ['saldo_devedor', 'juros', 'prazo_meses'],
      ),
      outputSchema: toolObjectSchema(
        {
          aviso: texto,
          manchete: texto,
          contexto: texto,
          avisos: { type: 'array', items: texto },
          horizonte_meses: mes,
          taxa_mensal_pct: numero,
          taxa_investimento_mensal_pct: numero,
          cdi: toolSerieSchema(),
          tr: toolSerieSchema(),
          vencedor: { type: 'string', enum: CAMINHOS },
          diferenca_patrimonio: numero,
          caminhos: toolObjectSchema({
            prazo: caminho,
            parcela: caminho,
            investir: caminho,
          }),
        },
        [],
      ),
      async execute({
        saldo_devedor,
        juros,
        prazo_meses,
        sistema = 'sac',
        extra_unico = 0,
        mes_extra = 1,
        extra_mensal = 0,
        percentual_cdi = 100,
        cdi_anual_pct,
        isento = false,
        tr_mensal_pct,
      }) {
        const dados = {
          saldo: saldo_devedor,
          ...toolJurosFinanciamento(juros),
          prazo: prazo_meses,
          sistema,
          extraUnico: extra_unico,
          mesExtra: mes_extra,
          extraMensal: extra_mensal,
          percentualCDI: percentual_cdi,
          cdi: cdi_anual_pct ?? CDI_REFERENCIA,
          isento,
          tr: tr_mensal_pct,
        }
        const erro = validarEntrada(dados)
        if (erro) return { aviso: erro.mensagem }

        const [cdi, tr] = await Promise.all([
          resolverToolSerie(cdi_anual_pct, buscarCDI, 2),
          resolverToolSerie(dados.tr, buscarTR, 4),
        ])
        dados.cdi = cdi.valor_pct
        dados.tr = tr.valor_pct
        const erroSeries = validarEntrada(dados)
        if (erroSeries) return { aviso: erroSeries.mensagem, cdi, tr }

        const r = calcular(dados, hoje())
        const caminhos = Object.fromEntries(
          CAMINHOS.map((chave) => {
            const c = r.caminhos[chave]
            return [
              chave,
              {
                mes_quitacao: c.prazoFinal,
                ...(c.parcelaDepois !== null && {
                  parcela_apos_extra: asShown(c.parcelaDepois),
                }),
                ultima_parcela: asShown(c.ultimaParcela),
                juros_pagos: asShown(c.jurosPagos),
                juros_economizados: asShown(c.jurosEconomizados),
                correcao_economizada: asShown(c.correcaoEconomizada),
                aportado: asShown(c.aplicacao.aportado),
                impostos: asShown(c.aplicacao.ir + c.aplicacao.iof),
                patrimonio: asShown(c.patrimonio),
              },
            ]
          }),
        )
        return {
          manchete: manchete(r),
          contexto: contextoComparacao(r, dados),
          avisos: [
            ...(cdi.fonte === 'fallback'
              ? ['CDI de referência, sem resposta do Banco Central.']
              : []),
            ...(tr.fonte === 'fallback'
              ? ['Banco Central indisponível. A conta usa TR zero.']
              : []),
          ],
          horizonte_meses: r.horizonte,
          taxa_mensal_pct: asShown(r.taxaMensal * 100, 4),
          taxa_investimento_mensal_pct: asShown(r.taxaInvestimento * 100, 4),
          cdi,
          tr,
          ...(r.diferenca > 0 && { vencedor: r.vencedor }),
          diferenca_patrimonio: asShown(r.diferenca),
          caminhos,
        }
      },
    }),
  ]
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
    const consultaCDI = buscarCDIAmortizacao()
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(
        amortizarWebMCPTools({ buscarCDI: () => consultaCDI }),
      )
    }
    consultaCDI.then((cdi) => {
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
      // Na tabela de três colunas os valores vão sem o R$ (a legenda avisa).
      const cell = (valor) => formatNumber(valor, 2)
      setText('headline', manchete(r))

      const comTR = dados.tr > 0
      setText('context', contextoComparacao(r, dados))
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
    amortizarWebMCPTools,
  }
}

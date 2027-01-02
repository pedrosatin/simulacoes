// Amortizar o financiamento ou investir?

const PRAZO_MAXIMO = 420
const TAXA_MENSAL_MAXIMA = 0.15
const TR_MENSAL_MAXIMA = 0.02
const VALOR_MAXIMO = 100_000_000
const CDI_MAXIMO = 100
const PERCENTUAL_CDI_MAXIMO = 300
const CDI_REFERENCIA = 13.65

/**
 * Primeiro problema da entrada, como `{ campo, mensagem }`, ou `null`.
 * @returns {ValidationError | null}
 */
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
  return primeiraFalha([
    [saldo < 0, 'balance', 'O saldo devedor não pode ser negativo.'],
    [taxa < 0, 'rate', 'A taxa de juros não pode ser negativa.'],
    [prazo < 0, 'term', 'O prazo não pode ser negativo.'],
    [extraUnico < 0, 'oneOff', 'O valor único não pode ser negativo.'],
    [
      mesExtra < 0,
      'oneOffMonth',
      'O mês do valor único não pode ser negativo.',
    ],
    [extraMensal < 0, 'monthly', 'O valor por mês não pode ser negativo.'],
    [percentualCDI < 0, 'cdiPercent', 'A rentabilidade não pode ser negativa.'],
    [cdi < 0, 'cdi', 'O CDI não pode ser negativo.'],
    [tr < 0, 'trRate', 'A TR presumida não pode ser negativa.'],
    [!(saldo > 0), 'balance', 'Informe o saldo devedor.'],
    [
      saldo > VALOR_MAXIMO,
      'balance',
      'Saldo acima de R$ 100 milhões. Confira o número.',
    ],
    [!(taxa >= 0), 'rate', 'Informe a taxa de juros (use 0 se não houver).'],
    [
      taxaMensalInformada(taxa, periodo, convencao) > TAXA_MENSAL_MAXIMA,
      'rate',
      'Taxa acima de 15% ao mês. Confira o número e se ela é ao mês ou ao ano.',
    ],
    [
      !(Number.isInteger(prazo) && prazo >= 1 && prazo <= PRAZO_MAXIMO),
      'term',
      `Informe o prazo restante em meses, de 1 a ${PRAZO_MAXIMO}.`,
    ],
    [!Number.isFinite(extraUnico), 'oneOff', 'Confira o valor.'],
    [
      extraUnico > VALOR_MAXIMO,
      'oneOff',
      'Valor acima de R$ 100 milhões. Confira o número.',
    ],
    [!Number.isFinite(extraMensal), 'monthly', 'Confira o valor.'],
    [
      extraMensal > VALOR_MAXIMO,
      'monthly',
      'Valor acima de R$ 100 milhões. Confira o número.',
    ],
    [
      !(extraUnico > 0 || extraMensal > 0),
      'oneOff',
      'Informe o valor único, o valor por mês ou os dois.',
    ],
    [
      extraUnico > 0 &&
        !(Number.isInteger(mesExtra) && mesExtra >= 1 && mesExtra <= prazo),
      'oneOffMonth',
      `Informe o mês do valor único, de 1 a ${prazo}.`,
    ],
    [
      !(percentualCDI > 0 && percentualCDI <= PERCENTUAL_CDI_MAXIMO),
      'cdiPercent',
      `Informe a rentabilidade, acima de 0 e até ${PERCENTUAL_CDI_MAXIMO}% do CDI.`,
    ],
    [
      !(cdi > 0 && cdi <= CDI_MAXIMO),
      'cdi',
      `Informe o CDI ao ano, acima de 0 e até ${CDI_MAXIMO}%.`,
    ],
    [
      !(tr / 100 <= TR_MENSAL_MAXIMA),
      'trRate',
      'Informe a TR presumida ao mês, de 0 a 2%.',
    ],
  ])
}

/** Os três caminhos para uma entrada já validada. */
function calcular(dados, dataBase = new Date(), cdiPorMes) {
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
      cdiPorMes,
      isento: Boolean(dados.isento),
      dataBase,
    }),
  }
}

const minuscula = (texto) => texto.charAt(0).toLowerCase() + texto.slice(1)

/** A manchete: quem vence e por quanto, contra o segundo colocado. */
function manchete({ ranking, diferenca }) {
  const [primeiro, segundo, terceiro] = ranking
  if (!(diferenca > 0)) {
    return terceiro.patrimonio === primeiro.patrimonio
      ? 'Os três caminhos empatam'
      : `${primeiro.nome} e ${minuscula(segundo.nome)} empatam`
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

const formatarTaxaMensal = (fracao) => `${formatPercent(fracao * 100, 4)} a.m.`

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
  document.addEventListener('DOMContentLoaded', () => {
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
    let focus = null
    let focusPendente = true
    let focusVisivel = false
    let exibido = null
    const setText = (id, text) => {
      byId(id).textContent = text
    }

    bindMoneyMask(['balance', 'oneOff', 'monthly'], { allowNegative: true })

    function renderRate() {
      const periodo = byId('ratePeriod').value
      byId('conventionField').hidden = periodo !== 'ano'
      const mensal = taxaMensalInformada(
        parseRate(byId('rate').value),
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
      byId('cdi').defaultValue = formatNumber(cdi.valor, 2)
      if (!cdiEditado) byId('cdi').value = formatNumber(cdi.valor, 2)
    })

    const showError = (error) => renderFormError(errorBox, FIELDS, error)
    const hideResults = () => {
      exibido = null
      focusVisivel = false
      result.hidden = true
      empty.hidden = false
    }

    function exibirFocus() {
      const { r, dados, dataBase } = exibido
      if (!focus && (focusPendente || focusVisivel)) {
        focusVisivel = true
        byId('focusRow').hidden = false
        byId('focusNote').hidden = false
        for (const caminho of CAMINHOS) {
          setText(`${caminho}Focus`, focusPendente ? '…' : '—')
          byId(`${caminho}Focus`).classList.remove('is-best')
        }
        setText(
          'focusText',
          focusPendente
            ? 'Consultando o Boletim Focus no Banco Central…'
            : 'Boletim Focus indisponível no momento.',
        )
        return
      }
      byId('focusRow').hidden = !focus
      byId('focusNote').hidden = !focus
      if (!focus) return
      const { cdi } = cenarioFocus(focus, dataBase, r.horizonte)
      const comFocus = calcular(dados, dataBase, cdi)
      for (const caminho of CAMINHOS) {
        setText(
          `${caminho}Focus`,
          formatNumber(comFocus.caminhos[caminho].patrimonio, 2),
        )
        byId(`${caminho}Focus`).classList.toggle(
          'is-best',
          comFocus.diferenca > 0 && caminho === comFocus.vencedor,
        )
      }
      setText(
        'focusText',
        `Se o CDI seguir a expectativa do mercado (Boletim Focus de ${focus.data}): ${manchete(comFocus)}. Depois de ${focus.ultimoAnoSelic}, vale a última expectativa.`,
      )
    }

    buscarFocus().then((resposta) => {
      focus = resposta
      focusPendente = false
      if (exibido) exibirFocus()
    })

    function displayResults(r, dados) {
      // Na tabela de três colunas os valores vão sem o R$ (a legenda avisa).
      const fmtCell = (valor) => formatNumber(valor, 2)
      setFitText(byId('headline'), manchete(r))

      const comTR = dados.tr > 0
      setText('context', contextoComparacao(r, dados))
      byId('trSavedRow').hidden = !comTR
      setText('horizonNote', `no mês ${r.horizonte}`)
      setText('savedNote', 'contra manter o contrato')
      byId('afterRow').hidden = !r.ranking.some((c) => c.parcelaDepois !== null)

      for (const caminho of CAMINHOS) {
        const c = r.caminhos[caminho]
        const prazo = descreverPrazo(c.prazoFinal, r.horizonte)
        setText(`${caminho}Term`, prazo.mes)
        setText(`${caminho}TermNote`, prazo.antes)
        setText(
          `${caminho}After`,
          c.parcelaDepois === null ? 'quitado' : fmtCell(c.parcelaDepois),
        )
        setText(`${caminho}Last`, fmtCell(c.ultimaParcela))
        setText(`${caminho}Interest`, fmtCell(c.jurosPagos))
        setText(`${caminho}Saved`, fmtCell(c.jurosEconomizados))
        setText(`${caminho}TrSaved`, fmtCell(c.correcaoEconomizada))
        setText(`${caminho}Invested`, fmtCell(c.aplicacao.aportado))
        setText(`${caminho}Tax`, fmtCell(c.aplicacao.ir + c.aplicacao.iof))
        setText(`${caminho}Wealth`, fmtCell(c.patrimonio))
      }
      result.querySelectorAll('[data-path]').forEach((el) => {
        el.classList.toggle(
          'is-best',
          r.diferenca > 0 && el.dataset.path === r.vencedor,
        )
      })

      empty.hidden = true
      result.hidden = false

      // Em uma coluna o resultado fica abaixo do botão: rola até ele.
      scrollToResult(result)
    }

    form.addEventListener('reset', () => {
      showError(null)
      hideResults()
      byId('conventionField').hidden = false
      byId('ratePreview').hidden = true
      setText('ratePreview', '')
      cdiEditado = false
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const dados = {
        saldo: parseSignedMoney(byId('balance').value) || NaN,
        taxa: parseSignedRate(byId('rate').value),
        periodo: byId('ratePeriod').value,
        convencao: byId('rateConvention').value,
        prazo: Number(byId('term').value || NaN),
        sistema: byId('system').value,
        extraUnico: parseSignedMoney(byId('oneOff').value),
        mesExtra: Number(byId('oneOffMonth').value || NaN),
        extraMensal: parseSignedMoney(byId('monthly').value),
        percentualCDI: parseSignedRate(byId('cdiPercent').value),
        cdi: parseSignedRate(byId('cdi').value),
        isento: byId('exempt').checked,
        tr: parseSignedRate(byId('trRate').value, 0),
      }
      const error = validarEntrada(dados)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      const dataBase = new Date()
      const r = calcular(dados, dataBase)
      exibido = { r, dados, dataBase }
      exibirFocus()
      displayResults(r, dados)
    })
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PRAZO_MAXIMO,
    VALOR_MAXIMO,
    lerTaxa: parseRate,
    lerTaxaComSinal: parseSignedRate,
    lerValor: parseSignedMoney,
    taxaMensalInformada,
    validarEntrada,
    calcular,
    manchete,
    descreverPrazo,
    amortizarWebMCPTools,
  }
}

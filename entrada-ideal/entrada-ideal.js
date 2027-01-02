const PRAZO_MAXIMO = 420
const TAXA_MENSAL_MAXIMA = 0.15
const VALOR_MAXIMO = 100_000_000
const CDI_MAXIMO = 100
const PERCENTUAL_CDI_MAXIMO = 300
const CDI_REFERENCIA = 13.65

function validarDegrau(degrauPct, degrauTaxa, taxa, periodo, convencao) {
  const temPct = Number.isFinite(degrauPct)
  const temTaxa = Number.isFinite(degrauTaxa)
  return primeiraFalha([
    [
      temPct !== temTaxa,
      temPct ? 'tierRate' : 'tierPct',
      'Preencha tanto o percentual quanto a taxa da faixa com desconto.',
    ],
    [
      temPct && (degrauPct <= 0 || degrauPct >= 100),
      'tierPct',
      'O percentual da faixa deve ficar entre 1% e 99%.',
    ],
    [
      temTaxa && degrauTaxa < 0,
      'tierRate',
      'A taxa da faixa não pode ser negativa.',
    ],
    [
      temTaxa &&
        taxaMensalInformada(degrauTaxa, periodo, convencao) >
          TAXA_MENSAL_MAXIMA,
      'tierRate',
      'Taxa da faixa acima de 15% ao mês.',
    ],
    [
      temTaxa && degrauTaxa > taxa,
      'tierRate',
      'A taxa com entrada maior precisa ser menor ou igual à taxa principal.',
    ],
  ])
}

function validarTaxasERendimento({
  taxa,
  periodo,
  convencao,
  prazo,
  entradaMinimaPct,
  tarifas,
  descontoAVista,
  percentualCDI,
  cdi,
}) {
  return primeiraFalha([
    [!(taxa >= 0), 'rate', 'Informe a taxa de juros (use 0 se não houver).'],
    [
      taxaMensalInformada(taxa, periodo, convencao) > TAXA_MENSAL_MAXIMA,
      'rate',
      'Taxa acima de 15% ao mês. Confira o número e se ela é ao mês ou ao ano.',
    ],
    [
      !(Number.isInteger(prazo) && prazo >= 1 && prazo <= PRAZO_MAXIMO),
      'term',
      `Informe o prazo em meses, de 1 a ${PRAZO_MAXIMO}.`,
    ],
    [
      !Number.isFinite(entradaMinimaPct) || entradaMinimaPct >= 100,
      'minDownPct',
      'A entrada mínima deve ficar entre 0% e 99%.',
    ],
    [!Number.isFinite(tarifas), 'fees', 'Confira o valor das tarifas.'],
    [
      tarifas > VALOR_MAXIMO,
      'fees',
      'Tarifas acima de R$ 100 milhões. Confira o número.',
    ],
    [
      !Number.isFinite(descontoAVista) || descontoAVista >= 100,
      'cashDiscount',
      'O desconto à vista deve ficar entre 0% e 99%.',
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
  ])
}

function validarEntrada({
  preco,
  disponivel,
  reserva = 0,
  parcelaMaxima = 0,
  taxa,
  periodo = 'mes',
  convencao = 'efetiva',
  prazo,
  entradaMinimaPct = 0,
  tarifas = 0,
  descontoAVista = 0,
  degrauPct = NaN,
  degrauTaxa = NaN,
  percentualCDI,
  cdi,
}) {
  const erroBase = primeiraFalha([
    [preco < 0, 'price', 'O preço não pode ser negativo.'],
    [
      disponivel < 0,
      'available',
      'O dinheiro disponível não pode ser negativo.',
    ],
    [reserva < 0, 'reserve', 'A reserva não pode ser negativa.'],
    [
      parcelaMaxima < 0,
      'maxInstallment',
      'A parcela máxima não pode ser negativa.',
    ],
    [taxa < 0, 'rate', 'A taxa de juros não pode ser negativa.'],
    [prazo < 0, 'term', 'O prazo não pode ser negativo.'],
    [
      entradaMinimaPct < 0,
      'minDownPct',
      'A entrada mínima não pode ser negativa.',
    ],
    [tarifas < 0, 'fees', 'As tarifas não podem ser negativas.'],
    [
      descontoAVista < 0,
      'cashDiscount',
      'O desconto à vista não pode ser negativo.',
    ],
    [percentualCDI < 0, 'cdiPercent', 'A rentabilidade não pode ser negativa.'],
    [cdi < 0, 'cdi', 'O CDI não pode ser negativo.'],
    [!(preco > 0), 'price', 'Informe o preço do carro.'],
    [
      preco > VALOR_MAXIMO,
      'price',
      'Preço acima de R$ 100 milhões. Confira o número.',
    ],
    [
      !Number.isFinite(disponivel),
      'available',
      'Informe o dinheiro disponível.',
    ],
    [
      disponivel > VALOR_MAXIMO,
      'available',
      'Valor disponível acima de R$ 100 milhões. Confira o número.',
    ],
    [!Number.isFinite(reserva), 'reserve', 'Confira o valor da reserva.'],
    [
      reserva > VALOR_MAXIMO,
      'reserve',
      'Reserva acima de R$ 100 milhões. Confira o número.',
    ],
    [
      disponivel < reserva,
      'reserve',
      'O dinheiro disponível é menor que a reserva que você quer manter.',
    ],
    [
      !Number.isFinite(parcelaMaxima),
      'maxInstallment',
      'Confira o valor da parcela máxima.',
    ],
  ])
  if (erroBase) return erroBase
  return (
    validarTaxasERendimento({
      taxa,
      periodo,
      convencao,
      prazo,
      entradaMinimaPct,
      tarifas,
      descontoAVista,
      percentualCDI,
      cdi,
    }) ?? validarDegrau(degrauPct, degrauTaxa, taxa, periodo, convencao)
  )
}

function calcular(dados, dataCompra = new Date(), cdiPorMes) {
  const taxaMensal = taxaMensalInformada(
    dados.taxa,
    dados.periodo,
    dados.convencao,
  )
  const temDegrau =
    Number.isFinite(dados.degrauPct) && Number.isFinite(dados.degrauTaxa)
  const degrau = temDegrau
    ? {
        aPartirDePct: dados.degrauPct / 100,
        taxaMensal: taxaMensalInformada(
          dados.degrauTaxa,
          dados.periodo,
          dados.convencao,
        ),
      }
    : null

  const resultado = simularEntrada({
    preco: dados.preco,
    disponivel: dados.disponivel,
    reserva: dados.reserva ?? 0,
    parcelaMaxima: dados.parcelaMaxima > 0 ? dados.parcelaMaxima : undefined,
    entradaMinimaPct: (dados.entradaMinimaPct ?? 0) / 100,
    taxaMensal,
    prazo: dados.prazo,
    degrau,
    tarifas: dados.tarifas ?? 0,
    descontoAVista: (dados.descontoAVista ?? 0) / 100,
    cdiAnual: dados.cdi / 100,
    percentualCDI: dados.percentualCDI / 100,
    cdiPorMes,
    isento: Boolean(dados.isento),
    dataCompra,
  })

  const taxaAplicacaoMensal = taxaMensalDoCDI(
    dados.cdi / 100,
    dados.percentualCDI / 100,
  )
  const rendimentoAnualLiquido = calcularRendimentoAnualLiquido(
    dados.prazo,
    taxaAplicacaoMensal,
    Boolean(dados.isento),
    dataCompra,
  )

  return {
    taxaMensal,
    degrau,
    rendimentoAnualLiquido,
    ...resultado,
  }
}

function calcularRendimentoAnualLiquido(prazo, taxaMensal, isento, dataCompra) {
  const fator = Math.pow(1 + taxaMensal, prazo) - 1
  if (isento) return taxaAnualDeMensal(taxaMensal)
  const dias = prazoDaAplicacao({ meses: prazo }, dataCompra).diasCorridos
  const ir = aliquotaIRRegressivo(dias)
  const liquidoNoPrazo = fator * (1 - ir)
  return Math.pow(1 + liquidoNoPrazo, 12 / prazo) - 1
}

function arredondarCentavos(valor) {
  return Math.round(valor * 100) / 100
}

function formatarPctCurto(fracao) {
  const pct = fracao * 100
  const inteiro = Math.abs(pct - Math.round(pct)) < 0.05
  return formatPercent(pct, inteiro ? 0 : 1)
}

function manchete(r) {
  if (!r.viavel) return r.motivo
  if (r.recomendada.aVista) {
    return `Pague à vista (${formatCurrency(r.recomendada.entrada)})`
  }
  return `Dê ${formatCurrency(r.recomendada.entrada)} de entrada (${formatarPctCurto(r.recomendada.entradaPct)})`
}

function explicarMotivo(r, dados) {
  if (!r.viavel) return ''
  const rec = r.recomendada
  const taxaFinAnual = formatPercent(
    taxaAnualDeMensal(r.taxaReferenciaMensal) * 100,
    1,
  )
  const taxaInvAnual = formatPercent(r.rendimentoAnualLiquido * 100, 1)

  if (rec.aVista) {
    if ((dados.descontoAVista ?? 0) > 0) {
      return `O desconto à vista de ${formatPercent(dados.descontoAVista, 1)} e a economia de juros e IOF superam o rendimento líquido de ${taxaInvAnual} ao ano.`
    }
    return `O financiamento custa ${taxaFinAnual} ao ano (além do IOF) e o dinheiro aplicado rende ${taxaInvAnual} ao ano líquido: pagar à vista custa menos.`
  }

  if (
    r.degrau &&
    rec.taxaMensal < r.taxaMensal &&
    rec.entrada < r.limites.maximo
  ) {
    return `A partir de ${formatarPctCurto(r.degrau.aPartirDePct)} de entrada, a taxa cai para ${formatPercent(r.degrau.taxaMensal * 100, 2)} ao mês: vale subir até destravar o desconto e manter o restante aplicado.`
  }

  if (r.economiaPorMil > 0) {
    return `O financiamento custa ${taxaFinAnual} ao ano (mais IOF) e o dinheiro aplicado rende ${taxaInvAnual} ao ano líquido: cada R$ 1.000 a mais de entrada economiza ${formatCurrency(r.economiaPorMil)}.`
  }

  return `O dinheiro aplicado rende ${taxaInvAnual} ao ano líquido, acima dos ${taxaFinAnual} ao ano do financiamento: cada R$ 1.000 financiado economiza ${formatCurrency(Math.abs(r.economiaPorMil))} hoje.`
}

function descreverLimite(r, dados) {
  if (!r.viavel || r.recomendada.aVista) return ''
  const { limites, recomendada } = r
  const noMaximo = Math.abs(recomendada.entrada - limites.maximo) < 0.01
  const noMinimo = Math.abs(recomendada.entrada - limites.minimo) < 0.01

  if (noMaximo && limites.maximoPor === 'reserva') {
    return `Entrada limitada pela reserva de ${formatCurrency(dados.reserva)}.`
  }
  if (noMaximo && limites.maximoPor === 'disponivel') {
    return 'Entrada limitada pelo dinheiro disponível.'
  }
  if (noMaximo && limites.maximoPor === 'preco') {
    return `Entrada limitada a ${formatCurrency(limites.maximo)}: o financiamento mínimo considerado é de R$ 1.000,00. Acima disso, só pagando à vista.`
  }
  if (noMinimo && limites.minimoPor === 'parcela') {
    return `Entrada mínima definida para a parcela caber em ${formatCurrency(dados.parcelaMaxima)}.`
  }
  if (noMinimo && limites.minimoPor === 'banco') {
    return `Entrada limitada pelo mínimo exigido de ${formatPercent(dados.entradaMinimaPct, 1)}.`
  }
  return ''
}

function buscarCDIEntrada() {
  return fetchSerieBCB(SERIES_BCB.CDI, { fallback: CDI_REFERENCIA })
}

function mapearOpcaoTool(o) {
  return {
    entrada: asShown(o.entrada),
    entrada_pct: asShown(o.entradaPct * 100, 2),
    financiado: asShown(o.financiado),
    iof: asShown(o.iof),
    principal: asShown(o.principal),
    parcela: asShown(o.parcela),
    total_pago: asShown(o.totalPago),
    juros: asShown(o.juros),
    custo_hoje: asShown(o.custoHoje),
    sobra_investida: asShown(o.sobraInvestida),
    taxa_mensal_pct: asShown(o.taxaMensal * 100, 4),
    cet_anual_pct: asShown(o.cetAnual * 100, 2),
    a_vista: o.aVista,
  }
}

function normalizarEntradaTool(params) {
  const principal = toolJurosFinanciamento(params.juros)
  const taxaMensalPct =
    taxaMensalInformada(
      principal.taxa,
      principal.periodo,
      principal.convencao,
    ) * 100
  const degrauJuros = params.degrau
    ? toolJurosFinanciamento(params.degrau.juros)
    : null
  const degrauTaxaPct = degrauJuros
    ? taxaMensalInformada(
        degrauJuros.taxa,
        degrauJuros.periodo,
        degrauJuros.convencao,
      ) * 100
    : NaN

  return {
    preco: params.preco,
    disponivel: params.disponivel,
    reserva: params.reserva ?? 0,
    parcelaMaxima: params.parcela_maxima ?? 0,
    entradaMinimaPct: params.entrada_minima_pct ?? 0,
    taxa: taxaMensalPct,
    periodo: 'mes',
    convencao: 'efetiva',
    prazo: params.prazo_meses,
    tarifas: params.tarifas ?? 0,
    descontoAVista: params.desconto_a_vista_pct ?? 0,
    degrauPct: params.degrau ? params.degrau.a_partir_de_pct : NaN,
    degrauTaxa: degrauTaxaPct,
    percentualCDI: params.percentual_cdi ?? 100,
    cdi: params.cdi_anual_pct ?? CDI_REFERENCIA,
    isento: params.isento ?? false,
  }
}

function entradaWebMCPTools({
  buscarCDI = buscarCDIEntrada,
  hoje = () => new Date(),
} = {}) {
  const numero = { type: 'number' }
  const texto = { type: 'string' }
  const reais = { ...numero, minimum: 0, maximum: VALOR_MAXIMO }
  const opcaoSchema = toolObjectSchema({
    entrada: numero,
    entrada_pct: numero,
    financiado: numero,
    iof: numero,
    principal: numero,
    parcela: numero,
    total_pago: numero,
    juros: numero,
    custo_hoje: numero,
    sobra_investida: numero,
    taxa_mensal_pct: numero,
    cet_anual_pct: numero,
    a_vista: { type: 'boolean' },
  })

  return [
    defineWebMCPTool({
      name: 'calcular_entrada_ideal',
      title: 'Calcular entrada ideal no financiamento',
      description:
        'Encontra a entrada que gera o menor custo hoje em um financiamento Price com IOF e tarifas financiados, comparando com o rendimento líquido no CDI.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          preco: { ...reais, exclusiveMinimum: 0 },
          disponivel: reais,
          reserva: { ...reais, default: 0 },
          parcela_maxima: { ...reais, exclusiveMinimum: 0 },
          entrada_minima_pct: {
            ...numero,
            minimum: 0,
            maximum: 99,
            default: 0,
          },
          juros: toolJurosFinanciamentoSchema(TAXA_MENSAL_MAXIMA),
          prazo_meses: { type: 'integer', minimum: 1, maximum: PRAZO_MAXIMO },
          tarifas: { ...reais, default: 0 },
          desconto_a_vista_pct: {
            ...numero,
            minimum: 0,
            maximum: 99,
            default: 0,
          },
          degrau: toolObjectSchema({
            a_partir_de_pct: { ...numero, exclusiveMinimum: 0, maximum: 99 },
            juros: toolJurosFinanciamentoSchema(TAXA_MENSAL_MAXIMA),
          }),
          percentual_cdi: {
            ...numero,
            exclusiveMinimum: 0,
            maximum: PERCENTUAL_CDI_MAXIMO,
            default: 100,
          },
          cdi_anual_pct: {
            ...numero,
            exclusiveMinimum: 0,
            maximum: CDI_MAXIMO,
          },
          isento: { type: 'boolean', default: false },
        },
        ['preco', 'disponivel', 'juros', 'prazo_meses'],
      ),
      outputSchema: toolObjectSchema(
        {
          aviso: texto,
          viavel: { type: 'boolean' },
          motivo: texto,
          manchete: texto,
          explicacao: texto,
          limite: texto,
          cdi: toolSerieSchema(),
          economia_por_mil: numero,
          taxa_equilibrio_mensal_pct: numero,
          recomendada: opcaoSchema,
          pontos: { type: 'array', items: opcaoSchema },
        },
        [],
      ),
      async execute(params) {
        const dados = normalizarEntradaTool(params)
        const erro = validarEntrada(dados)
        if (erro) return { aviso: erro.mensagem }

        const cdi = await resolverToolSerie(params.cdi_anual_pct, buscarCDI, 2)
        const dadosFinais = { ...dados, cdi: cdi.valor_pct }
        const r = calcular(dadosFinais, hoje())
        if (!r.viavel) {
          return {
            viavel: false,
            motivo: r.motivo,
            manchete: manchete(r),
            cdi,
          }
        }

        return {
          viavel: true,
          manchete: manchete(r),
          explicacao: explicarMotivo(r, dadosFinais),
          limite: descreverLimite(r, dadosFinais),
          cdi,
          economia_por_mil: asShown(r.economiaPorMil),
          taxa_equilibrio_mensal_pct:
            r.taxaEquilibrioMensal === null
              ? null
              : asShown(r.taxaEquilibrioMensal * 100, 4),
          recomendada: mapearOpcaoTool(r.recomendada),
          pontos: r.pontos.map(mapearOpcaoTool),
        }
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    const byId = (id) => document.getElementById(id)
    const form = byId('downPaymentForm')
    if (!form) return

    const resultCard = byId('resultCard')
    const resultEmpty = byId('resultEmpty')
    const errorBox = byId('formError')
    const FIELDS = [
      'price',
      'available',
      'reserve',
      'maxInstallment',
      'rate',
      'term',
      'minDownPct',
      'fees',
      'cashDiscount',
      'tierPct',
      'tierRate',
      'cdiPercent',
      'cdi',
    ]
    let cdiEditado = false
    let focus = null
    let focusPendente = true
    let focusVisivel = false
    let exibido = null

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    bindMoneyMask(['price', 'available', 'reserve', 'maxInstallment', 'fees'], {
      allowNegative: true,
    })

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

    const consultaCDI = buscarCDIEntrada()
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(entradaWebMCPTools({ buscarCDI: () => consultaCDI }))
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
      resultCard.hidden = true
      resultEmpty.hidden = false
    }

    function exibirFocus() {
      const { dados, dataCompra } = exibido
      if (!focus && (focusPendente || focusVisivel)) {
        focusVisivel = true
        byId('focusNote').hidden = false
        setText(
          'focusText',
          focusPendente
            ? 'Consultando o Boletim Focus no Banco Central…'
            : 'Boletim Focus indisponível no momento.',
        )
        return
      }
      byId('focusNote').hidden = !focus
      if (!focus) return
      const { cdi } = cenarioFocus(focus, dataCompra, dados.prazo)
      const comFocus = calcular(dados, dataCompra, cdi)
      if (!comFocus.viavel) {
        byId('focusNote').hidden = true
        return
      }
      setText(
        'focusText',
        `Se o CDI seguir a expectativa do mercado (Boletim Focus de ${focus.data}): ${manchete(comFocus)} (custo hoje de ${formatCurrency(comFocus.recomendada.custoHoje)}). Depois de ${focus.ultimoAnoSelic}, vale a última expectativa.`,
      )
    }

    buscarFocus().then((resposta) => {
      focus = resposta
      focusPendente = false
      if (exibido) exibirFocus()
    })

    function renderTabela(r) {
      const tbody = byId('scenariosBody')
      tbody.innerHTML = ''
      const melhorCusto = r.recomendada.custoHoje

      for (const ponto of r.pontos) {
        const ehMelhor =
          ponto.aVista === r.recomendada.aVista &&
          Math.abs(ponto.entrada - r.recomendada.entrada) < 0.01
        const tr = document.createElement('tr')
        if (ehMelhor) tr.classList.add('is-best')

        const th = document.createElement('th')
        th.scope = 'row'
        const rotulo = ponto.aVista
          ? `À vista (${formatNumber(ponto.entrada, 2)})`
          : `${formatNumber(ponto.entrada, 2)}`
        th.textContent = rotulo
        const nota = document.createElement('span')
        nota.className = 'ledger__note'
        if (ponto.aVista) {
          nota.textContent = ehMelhor ? 'melhor opção' : '100%'
        } else {
          nota.textContent = `${formatarPctCurto(ponto.entradaPct)}${ehMelhor ? ' · melhor' : ''}`
        }
        th.appendChild(nota)
        tr.appendChild(th)

        const diferenca = arredondarCentavos(ponto.custoHoje - melhorCusto)
        const sinal = diferenca < 0 ? '−' : '+'
        const colunas = [
          ['Parcela', ponto.aVista ? '—' : formatNumber(ponto.parcela, 2)],
          ['Juros', formatNumber(ponto.juros, 2)],
          ['Custo hoje', formatNumber(ponto.custoHoje, 2)],
          [
            'Diferença',
            ehMelhor ? '—' : `${sinal}${formatNumber(Math.abs(diferenca), 2)}`,
          ],
        ]

        for (const [label, valor] of colunas) {
          const td = document.createElement('td')
          td.className = 'num'
          td.dataset.label = label
          td.textContent = valor
          tr.appendChild(td)
        }
        tbody.appendChild(tr)
      }
    }

    function displayResults(r, dados) {
      setFitText(byId('headline'), manchete(r))
      setText('reason', explicarMotivo(r, dados))

      const empate = r.pontos.some(
        (p) => p.custoHoje < r.recomendada.custoHoje - 0.005,
      )
      const limite = [
        descreverLimite(r, dados),
        empate
          ? 'Diferenças abaixo de R$ 1,00 contam como empate: fica a menor entrada, que deixa mais dinheiro livre.'
          : '',
      ]
        .filter(Boolean)
        .join(' ')
      byId('limitNote').hidden = !limite
      setText('limitNote', limite)

      const rec = r.recomendada
      setText(
        'summaryInstallment',
        rec.aVista
          ? 'Sem parcela (à vista)'
          : `${formatCurrency(rec.parcela)} × ${dados.prazo}`,
      )
      setText('summaryLeftover', formatCurrency(rec.sobraInvestida))
      setText('summaryCostToday', formatCurrency(rec.custoHoje))

      const economiaMinima = Math.max(0, r.minima.custoHoje - rec.custoHoje)
      setText('summarySavings', formatCurrency(economiaMinima))
      setText(
        'summaryBreakEven',
        r.taxaEquilibrioMensal === null
          ? 'Nenhuma: mesmo a 0%, o IOF faz financiar custar mais'
          : `${formatPercent(r.taxaEquilibrioMensal * 100, 2)} a.m.`,
      )

      renderTabela(r)

      resultEmpty.hidden = true
      resultCard.hidden = false
      scrollToResult(resultCard)
    }

    form.addEventListener('reset', () => {
      showError(null)
      hideResults()
      byId('conventionField').hidden = true
      byId('ratePreview').hidden = true
      setText('ratePreview', '')
      cdiEditado = false
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const dados = {
        preco: parseSignedMoney(byId('price').value) || NaN,
        disponivel: byId('available').value.trim()
          ? parseSignedMoney(byId('available').value)
          : NaN,
        reserva: parseSignedMoney(byId('reserve').value),
        parcelaMaxima: parseSignedMoney(byId('maxInstallment').value),
        taxa: parseSignedRate(byId('rate').value),
        periodo: byId('ratePeriod').value,
        convencao: byId('rateConvention').value,
        prazo: Number(byId('term').value || NaN),
        entradaMinimaPct: parseSignedRate(byId('minDownPct').value, 0),
        tarifas: parseSignedMoney(byId('fees').value),
        descontoAVista: parseSignedRate(byId('cashDiscount').value, 0),
        degrauPct: parseSignedRate(byId('tierPct').value),
        degrauTaxa: parseSignedRate(byId('tierRate').value),
        percentualCDI: parseSignedRate(byId('cdiPercent').value),
        cdi: parseSignedRate(byId('cdi').value),
        isento: byId('exempt').checked,
      }
      const error = validarEntrada(dados)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      const dataCompra = new Date()
      const r = calcular(dados, dataCompra)
      if (!r.viavel) {
        showError({ campo: 'available', mensagem: r.motivo })
        hideResults()
        return
      }
      exibido = { r, dados, dataCompra }
      exibirFocus()
      displayResults(r, dados)
    })
  })
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    PRAZO_MAXIMO,
    VALOR_MAXIMO,
    validarEntrada,
    calcular,
    manchete,
    explicarMotivo,
    descreverLimite,
    entradaWebMCPTools,
  }
}

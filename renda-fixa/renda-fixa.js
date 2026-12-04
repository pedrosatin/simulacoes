// Renda fixa líquida: compara, no mesmo valor e prazo, quanto sobra de cada
// aplicação depois de IOF, IR e custódia.
// IR, IOF, CDI, poupança e séries do Banco Central vêm de js/financeiro.js;
// moeda, percentual e máscara, de js/utils.js.

/**
 * Taxas de referência (% a.a., TR em % a.m.) quando a API do Banco Central
 * falha. A página avisa na linha de meta quando usa alguma delas.
 */
const REFERENCIA = {
  cdi: 13.65,
  selicMeta: 13.75,
  selicOver: 13.65,
  tr: 0.14,
  ipca: 4.5,
}

/** Taxa de custódia da B3 no Tesouro Direto, ao ano, sobre o saldo. */
const CUSTODIA_TESOURO = 0.002

/** No Tesouro Selic, a custódia só incide no que passar disto, por CPF. */
const CUSTODIA_ISENCAO_SELIC = 10000

/**
 * Prazo mínimo de LCI e LCA sem correção por índice de preços: seis meses
 * (Res. CMN 4.410/2015, art. 4º, e 5.006/2022, art. 2º, com a redação da
 * Res. CMN 5.215/2025). Em dias, 6 × 30.
 */
const PRAZO_MINIMO_LCI = 180

/** Maior prazo aceito: 30 anos. */
const PRAZO_MAXIMO_DIAS = 30 * 365

const VALOR_MAXIMO = 1e9

/**
 * Converte o prazo do formulário em dias corridos. Um mês conta 30 dias,
 * como na tabela do IR: 6 meses são 180 dias (22,5%) e 7, 210 (20%).
 */
function prazoEmDias(quantidade, unidade) {
  const n = Math.floor(Number(quantidade) || 0)
  return unidade === 'meses' ? n * 30 : n
}

/**
 * Compara as seis aplicações. Taxas em fração (0,1365 é 13,65% a.a.; a TR,
 * 0,001388 é 0,1388% a.m.; percentuais do CDI, 1 é 100%):
 *   { valor, dias, cdi, selicMeta, selicOver, tr, ipca,
 *     cdbPct, prefixado, ipcaReal, lciPct }
 *
 * - CDB pós e LCI: o percentual incide sobre o CDI diário, por
 *   diasUteisDeCorridos(dias) dias úteis.
 * - Prefixado, IPCA+ e Tesouro Selic: taxa anual base 252 pelos mesmos
 *   dias úteis. IPCA+ compõe a taxa real com o IPCA projetado.
 * - Poupança: rende só nos aniversários, um a cada 30 dias completos.
 * - IOF antes do IR, sobre o rendimento; IR sobre o que sobra.
 * - Custódia do Tesouro: 0,20% a.a. sobre o saldo médio acima de R$ 10 mil,
 *   proporcional aos dias corridos.
 *
 * Devolve { dias, diasUteis, produtos, melhor, equivalencia }. Cada produto
 * traz bruto, iof, ir, custodia, liquido, montante, rentabilidadeAA e
 * disponivel (LCI abaixo do prazo mínimo não pode ser emitida).
 */
function simularRendaFixa(entrada) {
  const { valor, dias } = entrada
  const diasUteis = diasUteisDeCorridos(dias)
  const anos252 = diasUteis / 252
  const mesesPoupanca = Math.floor(dias / 30)

  const definicoes = [
    {
      id: 'cdb',
      nome: 'CDB, RDB ou LC',
      detalhe: `${formatPercent(entrada.cdbPct * 100, 0)} do CDI`,
      fator: fatorDoCDI(entrada.cdi, entrada.cdbPct, diasUteis),
      tributado: true,
    },
    {
      id: 'prefixado',
      nome: 'CDB prefixado',
      detalhe: `${formatPercent(entrada.prefixado * 100)} a.a.`,
      fator: Math.pow(1 + entrada.prefixado, anos252),
      tributado: true,
    },
    {
      id: 'ipca',
      nome: 'CDB IPCA+',
      detalhe: `IPCA + ${formatPercent(entrada.ipcaReal * 100)} a.a.`,
      fator: Math.pow((1 + entrada.ipcaReal) * (1 + entrada.ipca), anos252),
      tributado: true,
    },
    {
      id: 'lci',
      nome: 'LCI ou LCA',
      detalhe: `${formatPercent(entrada.lciPct * 100, 0)} do CDI, isenta`,
      fator: fatorDoCDI(entrada.cdi, entrada.lciPct, diasUteis),
      tributado: false,
      prazoMinimo: PRAZO_MINIMO_LCI,
    },
    {
      id: 'tesouro',
      nome: 'Tesouro Selic',
      detalhe: `Selic over ${formatPercent(entrada.selicOver * 100)} a.a.`,
      fator: Math.pow(1 + entrada.selicOver, anos252),
      tributado: true,
      custodia: true,
    },
    {
      id: 'poupanca',
      nome: 'Poupança',
      detalhe: `${pluralize(mesesPoupanca, 'aniversário', 'aniversários')}, isenta`,
      fator: Math.pow(
        1 + taxaMensalPoupanca(entrada.selicMeta, entrada.tr),
        mesesPoupanca,
      ),
      tributado: false,
    },
  ]

  const aliquotaIOF = aliquotaIOFRegressivo(dias)
  const aliquotaIR = aliquotaIRRegressivo(dias)

  const produtos = definicoes.map((p) => {
    const bruto = valor * (p.fator - 1)
    const iof = p.tributado ? Math.max(0, bruto) * aliquotaIOF : 0
    const ir = p.tributado ? Math.max(0, bruto - iof) * aliquotaIR : 0
    const saldoMedio = valor + bruto / 2
    const custodia = p.custodia
      ? CUSTODIA_TESOURO *
        (dias / 365) *
        Math.max(0, saldoMedio - CUSTODIA_ISENCAO_SELIC)
      : 0
    const liquido = bruto - iof - ir - custodia
    const montante = valor + liquido
    return {
      id: p.id,
      nome: p.nome,
      detalhe: p.detalhe,
      bruto,
      iof,
      ir,
      custodia,
      liquido,
      montante,
      rentabilidadeAA: Math.pow(montante / valor, 365 / dias) - 1,
      disponivel: !(p.prazoMinimo && dias < p.prazoMinimo),
    }
  })

  const melhor = produtos
    .filter((p) => p.disponivel)
    .reduce((a, b) => (b.liquido > a.liquido ? b : a))

  return {
    dias,
    diasUteis,
    aliquotaIOF,
    aliquotaIR,
    produtos,
    melhor,
    equivalencia: {
      lciPct: entrada.lciPct,
      cdbPct: taxaBrutaEquivalente(entrada.lciPct, dias),
    },
  }
}

/**
 * Primeira mensagem de erro dos dados do formulário, ou '' se estiverem
 * válidos. Taxas em % como digitadas.
 */
function validarEntrada({
  valor,
  dias,
  cdbPct,
  prefixado,
  ipcaReal,
  ipca,
  lciPct,
}) {
  if (!(valor > 0)) return 'Informe o valor a aplicar.'
  if (valor > VALOR_MAXIMO) return 'Use um valor de até R$ 1 bilhão.'
  if (!(dias >= 1)) return 'Informe o prazo, de pelo menos 1 dia.'
  if (dias > PRAZO_MAXIMO_DIAS) return 'Use um prazo de até 30 anos.'
  if (!(cdbPct > 0 && cdbPct <= 300))
    return 'O CDB precisa render entre 0% e 300% do CDI.'
  if (!(lciPct > 0 && lciPct <= 300))
    return 'A LCI precisa render entre 0% e 300% do CDI.'
  if (!(prefixado >= 0 && prefixado <= 100))
    return 'Use uma taxa prefixada entre 0% e 100% ao ano.'
  if (!(ipcaReal >= -10 && ipcaReal <= 50))
    return 'Use uma taxa real entre −10% e 50% ao ano.'
  if (!(ipca >= -20 && ipca <= 100))
    return 'Use um IPCA projetado entre −20% e 100% ao ano.'
  return ''
}

/**
 * Taxas do Banco Central em %, com a data de cada uma e o aviso de
 * fallback. A Selic over vem diária e sai anualizada na base 252. A TR pode ser zero e o IPCA, negativo: as faixas aceitam isso.
 */
async function buscarTaxas() {
  const [cdi, selicMeta, selicDiaria, tr, ipca] = await Promise.all([
    fetchSerieBCB(SERIES_BCB.CDI, { fallback: REFERENCIA.cdi }),
    fetchSerieBCB(SERIES_BCB.SELIC_META, { fallback: REFERENCIA.selicMeta }),
    // A série 1178, já anualizada, responde HTTP 304 sem corpo na consulta
    // do último valor; a série 11, diária, responde normalmente.
    fetchSerieBCB(SERIES_BCB.SELIC_DIARIA, {
      fallback: null,
      faixa: { min: 0, max: 1 },
    }),
    fetchSerieBCB(SERIES_BCB.TR, {
      fallback: REFERENCIA.tr,
      faixa: { min: -0.001, max: 5 },
    }),
    fetchSerieBCB(SERIES_BCB.IPCA_12M, {
      fallback: REFERENCIA.ipca,
      faixa: { min: -20, max: 100 },
    }),
  ])
  const selicOver = selicDiaria.fallback
    ? { ...selicDiaria, valor: REFERENCIA.selicOver }
    : {
        valor: taxaAnualDeDiaria(selicDiaria.valor / 100) * 100,
        data: selicDiaria.data,
      }
  return { cdi, selicMeta, selicOver, tr, ipca }
}

/** Texto do bloco de equivalência LCI × CDB. */
function textoEquivalencia(resultado, cdbPctInformado) {
  const { lciPct, cdbPct } = resultado.equivalencia
  const lci = formatPercent(lciPct * 100, 0)
  const cdb = formatPercent(cdbPct * 100, 2)
  const prazo = pluralize(resultado.dias, 'dia', 'dias')
  const base = `LCI ou LCA de ${lci} do CDI rende o mesmo, em ${prazo}, que um CDB de ${cdb} do CDI.`
  const diferenca = cdbPctInformado - cdbPct
  if (Math.abs(diferenca) < 0.00005) return `${base} O seu CDB empata.`
  return diferenca > 0
    ? `${base} O seu CDB, de ${formatPercent(cdbPctInformado * 100, 0)}, paga mais.`
    : `${base} O seu CDB, de ${formatPercent(cdbPctInformado * 100, 0)}, paga menos.`
}

// --- Página --------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
  const byId = (id) => document.getElementById(id)
  const form = byId('rendaFixaForm')
  if (!form) return

  const resultsSection = byId('rfResults')
  const emptyState = byId('rfEmpty')
  const errorBox = byId('rfError')
  const unidadeButtons = form.querySelectorAll('[data-unidade]')

  let unidade = 'meses'
  const taxas = {
    cdi: REFERENCIA.cdi,
    selicMeta: REFERENCIA.selicMeta,
    selicOver: REFERENCIA.selicOver,
    tr: REFERENCIA.tr,
  }

  const setText = (id, text) => {
    const element = byId(id)
    if (element) element.textContent = text
  }

  // Máscara de moeda no valor
  const valorInput = byId('rfValor')
  valorInput.addEventListener('input', () =>
    applyMoneyMask(valorInput, { symbol: false }),
  )

  unidadeButtons.forEach((button) =>
    button.addEventListener('click', () => {
      unidade = button.dataset.unidade
      unidadeButtons.forEach((other) =>
        other.setAttribute('aria-pressed', String(other === button)),
      )
      setText('rfPrazoAffix', unidade)
      if (resultsSection.style.display === 'block') calcular({ scroll: false })
    }),
  )

  function lerFormulario() {
    return {
      valor: parseLocaleNumber(valorInput.value),
      dias: prazoEmDias(byId('rfPrazo').value, unidade),
      cdbPct: parseLocaleNumber(byId('rfCdbPct').value),
      prefixado: parseLocaleNumber(byId('rfPrefixado').value),
      ipcaReal: parseLocaleNumber(byId('rfIpcaReal').value),
      ipca: parseLocaleNumber(byId('rfIpca').value),
      lciPct: parseLocaleNumber(byId('rfLciPct').value),
    }
  }

  function mostrarErro(mensagem) {
    errorBox.textContent = mensagem
    errorBox.hidden = !mensagem
  }

  function exibir(resultado, dados) {
    const { melhor, produtos } = resultado

    setFitText(byId('rfMelhorValor'), formatCurrency(melhor.liquido))
    setText('rfMelhorNome', melhor.nome)
    setText(
      'rfMelhorTaxa',
      `${formatPercent(melhor.rentabilidadeAA * 100)} a.a.`,
    )
    setText(
      'rfPrazoResumo',
      `${pluralize(resultado.dias, 'dia corrido', 'dias corridos')}, cerca de ${pluralize(resultado.diasUteis, 'dia útil', 'dias úteis')}`,
    )
    setText(
      'rfAliquotas',
      `IR de ${formatPercent(resultado.aliquotaIR * 100, 1)} no prazo` +
        (resultado.aliquotaIOF > 0
          ? ` e IOF de ${formatPercent(resultado.aliquotaIOF * 100, 0)} do rendimento.`
          : ', sem IOF.'),
    )

    // Resumo: produtos por líquido, do maior para o menor
    const ordenados = [...produtos].sort((a, b) => {
      if (a.disponivel !== b.disponivel) return a.disponivel ? -1 : 1
      return b.liquido - a.liquido
    })
    const resumo = byId('rfResumo')
    resumo.replaceChildren(
      ...ordenados.map((p) => {
        const tr = document.createElement('tr')
        if (!p.disponivel) tr.className = 'is-zero'
        const th = document.createElement('th')
        th.scope = 'row'
        th.textContent = p.nome
        const nota = document.createElement('span')
        nota.className = 'ledger__note'
        nota.textContent = p.disponivel ? p.detalhe : 'Prazo mínimo de 6 meses'
        th.append(nota)
        const taxa = document.createElement('td')
        taxa.className = 'ledger__rate'
        taxa.textContent = `${formatPercent(p.rentabilidadeAA * 100)}`
        const liquido = document.createElement('td')
        liquido.textContent = formatCurrency(p.liquido)
        tr.append(th, taxa, liquido)
        return tr
      }),
    )

    // Detalhamento: bruto, IOF, IR, custódia e líquido
    const detalhe = byId('rfDetalhe')
    detalhe.replaceChildren(
      ...produtos.map((p) => {
        const tr = document.createElement('tr')
        const th = document.createElement('th')
        th.scope = 'row'
        th.textContent = p.disponivel ? p.nome : `${p.nome} (prazo mínimo)`
        // Descontos com o sinal de menos tipográfico; zero vira travessão.
        const desconto = (v) => (v > 0 ? `− ${formatCurrency(v)}` : '—')
        const celulas = [
          formatCurrency(p.bruto),
          desconto(p.iof),
          desconto(p.ir),
          desconto(p.custodia),
          formatCurrency(p.liquido),
          formatCurrency(p.montante),
        ].map((texto) => {
          const td = document.createElement('td')
          td.textContent = texto
          return td
        })
        const aa = document.createElement('td')
        aa.textContent = formatPercent(p.rentabilidadeAA * 100)
        tr.append(th, ...celulas, aa)
        return tr
      }),
    )
    byId('rfDetalheSection').hidden = false

    setText('rfEquivalencia', textoEquivalencia(resultado, dados.cdbPct))

    if (emptyState) emptyState.hidden = true
    resultsSection.style.display = 'block'
  }

  function calcular({ scroll = true } = {}) {
    const dados = lerFormulario()
    const erro = validarEntrada(dados)
    mostrarErro(erro)
    if (erro) return

    const resultado = simularRendaFixa({
      valor: dados.valor,
      dias: dados.dias,
      cdi: taxas.cdi / 100,
      selicMeta: taxas.selicMeta / 100,
      selicOver: taxas.selicOver / 100,
      tr: taxas.tr / 100,
      ipca: dados.ipca / 100,
      cdbPct: dados.cdbPct / 100,
      prefixado: dados.prefixado / 100,
      ipcaReal: dados.ipcaReal / 100,
      lciPct: dados.lciPct / 100,
    })
    exibir(resultado, { ...dados, cdbPct: dados.cdbPct / 100 })

    // Em uma coluna o resultado fica abaixo do botão: rola até ele.
    const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
    if (scroll && singleColumn !== false) {
      const reduce = window.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      ).matches
      resultsSection.scrollIntoView({
        behavior: reduce ? 'auto' : 'smooth',
        block: 'start',
      })
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    calcular()
  })

  form.addEventListener('reset', () => {
    mostrarErro('')
    resultsSection.style.display = 'none'
    byId('rfDetalheSection').hidden = true
    if (emptyState) emptyState.hidden = false
    unidade = 'meses'
    unidadeButtons.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.unidade === unidade)),
    )
    setText('rfPrazoAffix', unidade)
  })

  // Taxas do Banco Central na linha de meta. O IPCA projetado só é trocado
  // se a pessoa ainda não mexeu no campo.
  const ipcaInput = byId('rfIpca')
  let ipcaEditado = false
  ipcaInput.addEventListener('input', () => {
    ipcaEditado = true
  })

  const mostrarTaxa = (id, { valor, data, fallback }, sufixo, casas = 2) => {
    setText(id, `${formatPercent(valor, casas)} ${sufixo}`)
    setText(`${id}Data`, fallback ? 'referência' : data)
  }

  buscarTaxas().then((resposta) => {
    taxas.cdi = resposta.cdi.valor
    taxas.selicMeta = resposta.selicMeta.valor
    taxas.selicOver = resposta.selicOver.valor
    taxas.tr = resposta.tr.valor

    mostrarTaxa('rfCdi', resposta.cdi, 'a.a.')
    mostrarTaxa('rfSelic', resposta.selicMeta, 'a.a.')
    mostrarTaxa('rfTr', resposta.tr, 'a.m.', 4)
    const algumFallback = Object.values(resposta).some((t) => t.fallback)
    setText(
      'rfFonte',
      algumFallback
        ? 'API do Banco Central indisponível: há taxas de referência'
        : 'Banco Central (SGS)',
    )

    if (!ipcaEditado) {
      ipcaInput.value = formatNumber(resposta.ipca.valor, 2)
      setText(
        'rfIpcaFonte',
        resposta.ipca.fallback
          ? 'Valor de referência.'
          : `IPCA de 12 meses até ${resposta.ipca.data.slice(3)}, do Banco Central.`,
      )
    }

    if (resultsSection.style.display === 'block') calcular({ scroll: false })
  })
})

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    REFERENCIA,
    CUSTODIA_TESOURO,
    CUSTODIA_ISENCAO_SELIC,
    PRAZO_MINIMO_LCI,
    prazoEmDias,
    simularRendaFixa,
    validarEntrada,
    buscarTaxas,
    textoEquivalencia,
  }
}

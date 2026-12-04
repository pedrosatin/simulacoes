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
 * Prazo mínimo de LCI e LCA sem correção por índice de preços, em meses de
 * calendário: seis (Res. CMN 4.410/2015, art. 4º, e 5.006/2022, art. 2º, com
 * a redação da Res. CMN 5.215/2025). Aplicada em 04/12/2026, vence a partir
 * de 04/06/2027, 182 dias depois.
 */
const PRAZO_MINIMO_LCI_MESES = 6

/** Maior prazo aceito: 30 anos. */
const PRAZO_MAXIMO_MESES = 30 * 12
const PRAZO_MAXIMO_DIAS = 30 * 365

const VALOR_MAXIMO = 1e9

/**
 * Prazo do formulário no formato de prazoDaAplicacao: { meses: n } ou
 * { dias: n }, com n inteiro (vazio vira 0).
 */
function prazoDoFormulario(quantidade, unidade) {
  const n = Math.floor(Number(quantidade) || 0)
  return unidade === 'meses' ? { meses: n } : { dias: n }
}

/**
 * Compara as seis aplicações. Taxas em fração (0,1365 é 13,65% a.a.; a TR,
 * 0,001388 é 0,1388% a.m.; percentuais do CDI, 1 é 100%):
 *   { valor, prazo, dataAplicacao, cdi, selicMeta, selicOver, tr, ipca,
 *     cdbPct, prefixado, ipcaReal, lciPct }
 * com `prazo` em { meses } ou { dias } e `dataAplicacao` uma Date.
 *
 * - Prazo: prazoDaAplicacao. Em meses, 21 dias úteis por mês; em dias,
 *   round(dias × 252/365). IR, IOF e carência pelos dias corridos reais.
 * - CDB pós e LCI: o percentual incide sobre o CDI diário, pelos dias úteis.
 * - Prefixado, IPCA+ e Tesouro Selic: taxa anual base 252 pelos mesmos
 *   dias úteis. IPCA+ compõe a taxa real com o IPCA projetado.
 * - Poupança: rende só nos aniversários completos (aniversariosPoupanca).
 * - IOF antes do IR, sobre o rendimento; IR sobre o que sobra.
 * - Custódia do Tesouro: 0,20% a.a. sobre o saldo acima de R$ 10 mil, dia a
 *   dia (custodiaSobreExcedente).
 * - LCI e LCA: só disponíveis com 6 meses de calendário até o vencimento.
 *
 * Devolve { dias, diasUteis, aplicacao, vencimento, aniversarios, produtos,
 * melhor, equivalencia }. Cada produto traz bruto, iof, ir, custodia,
 * liquido, montante, rentabilidadeAA e disponivel.
 */
function simularRendaFixa(entrada) {
  const { valor } = entrada
  const { aplicacao, vencimento, diasCorridos, diasUteis } = prazoDaAplicacao(
    entrada.prazo,
    entrada.dataAplicacao,
  )
  const dias = diasCorridos
  const anos252 = diasUteis / 252
  const mesesPoupanca = aniversariosPoupanca(aplicacao, vencimento)
  const lciDisponivel = cumprePrazoMinimo(
    aplicacao,
    vencimento,
    PRAZO_MINIMO_LCI_MESES,
  )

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
      disponivel: lciDisponivel,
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
    const custodia = p.custodia
      ? custodiaSobreExcedente({
          valor,
          fator: p.fator,
          diasCorridos: dias,
          taxaAnual: CUSTODIA_TESOURO,
          isencao: CUSTODIA_ISENCAO_SELIC,
        })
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
      disponivel: p.disponivel !== false,
    }
  })

  const melhor = produtos
    .filter((p) => p.disponivel)
    .reduce((a, b) => (b.liquido > a.liquido ? b : a))

  return {
    dias,
    diasUteis,
    aplicacao,
    vencimento,
    aniversarios: mesesPoupanca,
    aliquotaIOF,
    aliquotaIR,
    produtos,
    melhor,
    equivalencia: {
      lciPct: entrada.lciPct,
      cdbPct: percentualCDIEquivalente({
        cdiAnual: entrada.cdi,
        percentualIsento: entrada.lciPct,
        diasUteis,
        diasCorridos: dias,
      }),
    },
  }
}

/**
 * Primeiro erro dos dados do formulário, { campo, mensagem } com o id do
 * campo, ou null se estiverem válidos. Taxas em % como digitadas; `prazo`
 * em { meses } ou { dias }.
 */
function validarEntrada({
  valor,
  prazo,
  cdbPct,
  prefixado,
  ipcaReal,
  ipca,
  lciPct,
}) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
  if (valor < 0) return erro('rfValor', 'O valor não pode ser negativo.')
  if (!(valor > 0)) return erro('rfValor', 'Informe o valor a aplicar.')
  if (valor > VALOR_MAXIMO)
    return erro('rfValor', 'Use um valor de até R$ 1 bilhão.')
  const emMeses = prazo.meses !== undefined
  const n = emMeses ? prazo.meses : prazo.dias
  if (!(n >= 1))
    return erro(
      'rfPrazo',
      `Informe o prazo, de pelo menos 1 ${emMeses ? 'mês' : 'dia'}.`,
    )
  if (n > (emMeses ? PRAZO_MAXIMO_MESES : PRAZO_MAXIMO_DIAS))
    return erro('rfPrazo', 'Use um prazo de até 30 anos.')
  if (!(cdbPct > 0 && cdbPct <= 300))
    return erro('rfCdbPct', 'O CDB precisa render entre 0% e 300% do CDI.')
  if (!(lciPct > 0 && lciPct <= 300))
    return erro('rfLciPct', 'A LCI precisa render entre 0% e 300% do CDI.')
  if (!(prefixado >= 0 && prefixado <= 100))
    return erro('rfPrefixado', 'Use uma taxa prefixada entre 0% e 100% ao ano.')
  if (!(ipcaReal >= -10 && ipcaReal <= 50))
    return erro('rfIpcaReal', 'Use uma taxa real entre −10% e 50% ao ano.')
  if (!(ipca >= -20 && ipca <= 100))
    return erro('rfIpca', 'Use um IPCA projetado entre −20% e 100% ao ano.')
  return null
}

/** Data em dd/mm/aaaa, pelo calendário local. */
function dataBR(data) {
  return formatDateISOLocal(data).split('-').reverse().join('/')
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
    fetchSerieBCB(SERIES_BCB.TR_DIARIA, {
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
  const base = `LCI ou LCA de ${lci} do CDI deixa o mesmo líquido, em ${prazo}, que um CDB de ${cdb} do CDI.`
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

  // Máscara de moeda no valor. A máscara só lê dígitos e transformaria
  // "-50.000,00" em 50.000: o sinal de menos é recusado antes dela.
  const valorInput = byId('rfValor')
  valorInput.addEventListener('input', () => {
    if (/[-−]/.test(valorInput.value)) {
      mostrarErro({
        campo: 'rfValor',
        mensagem: 'O valor não pode ser negativo.',
      })
      return
    }
    if (campoComErro === valorInput) mostrarErro(null)
    applyMoneyMask(valorInput, { symbol: false })
  })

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
      valor: /[-−]/.test(valorInput.value)
        ? -Math.abs(parseLocaleNumber(valorInput.value.replace('−', '-')))
        : parseLocaleNumber(valorInput.value),
      prazo: prazoDoFormulario(byId('rfPrazo').value, unidade),
      cdbPct: parseLocaleNumber(byId('rfCdbPct').value),
      prefixado: parseLocaleNumber(byId('rfPrefixado').value),
      ipcaReal: parseLocaleNumber(byId('rfIpcaReal').value),
      ipca: parseLocaleNumber(byId('rfIpca').value),
      lciPct: parseLocaleNumber(byId('rfLciPct').value),
    }
  }

  let campoComErro = null

  /** Mostra `erro` ({ campo, mensagem }) e marca o campo; null limpa. */
  function mostrarErro(erro) {
    if (campoComErro) {
      campoComErro.classList.remove('error')
      campoComErro.removeAttribute('aria-invalid')
      campoComErro = null
    }
    errorBox.textContent = erro ? erro.mensagem : ''
    errorBox.hidden = !erro
    if (!erro) return
    campoComErro = byId(erro.campo)
    if (campoComErro) {
      campoComErro.classList.add('error')
      campoComErro.setAttribute('aria-invalid', 'true')
    }
  }

  function exibir(resultado, dados) {
    const { melhor, produtos } = resultado

    setFitText(byId('rfMelhorValor'), formatCurrency(melhor.liquido))
    setText('rfMelhorNome', melhor.nome)
    setText(
      'rfMelhorTaxa',
      `${formatPercent(melhor.rentabilidadeAA * 100)} a.a.`,
    )
    const uteis = pluralize(resultado.diasUteis, 'dia útil', 'dias úteis')
    setText(
      'rfPrazoResumo',
      `${pluralize(resultado.dias, 'dia corrido', 'dias corridos')}, de ${dataBR(resultado.aplicacao)} a ${dataBR(resultado.vencimento)}, e ${dados.prazo.meses !== undefined ? uteis : `cerca de ${uteis}`}`,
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
    if (erro) {
      byId(erro.campo)?.focus()
      return
    }

    const resultado = simularRendaFixa({
      valor: dados.valor,
      prazo: dados.prazo,
      dataAplicacao: new Date(),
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
    mostrarErro(null)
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
    PRAZO_MINIMO_LCI_MESES,
    prazoDoFormulario,
    simularRendaFixa,
    validarEntrada,
    buscarTaxas,
    textoEquivalencia,
  }
}

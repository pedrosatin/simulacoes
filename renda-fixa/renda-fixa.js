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

  const { cenario } = entrada
  const doMes = (lista, m) => lista[Math.min(m, lista.length - 1)]
  const porMes = (fatorDoMes) => {
    let fator = 1
    for (let m = 0; m * 21 < diasUteis; m++) {
      fator *= fatorDoMes(m, Math.min(21, diasUteis - m * 21))
    }
    return fator
  }
  const fatorCDI = (percentual) =>
    cenario
      ? porMes((m, du) => fatorDoCDI(doMes(cenario.cdi, m), percentual, du))
      : fatorDoCDI(entrada.cdi, percentual, diasUteis)
  const fatorIPCA = () => {
    const comIPCA = (ipca) => (1 + entrada.ipcaReal) * (1 + ipca)
    return cenario
      ? porMes((m, du) => Math.pow(comIPCA(doMes(cenario.ipca, m)), du / 252))
      : Math.pow(comIPCA(entrada.ipca), anos252)
  }
  const fatorSelicOver = () =>
    cenario
      ? porMes((m, du) => Math.pow(1 + doMes(cenario.cdi, m), du / 252))
      : Math.pow(1 + entrada.selicOver, anos252)
  const fatorPoupanca = () => {
    if (!cenario) {
      return Math.pow(
        1 + taxaMensalPoupanca(entrada.selicMeta, entrada.tr),
        mesesPoupanca,
      )
    }
    let fator = 1
    for (let m = 0; m < mesesPoupanca; m++) {
      fator *= 1 + taxaMensalPoupanca(doMes(cenario.selic, m), entrada.tr)
    }
    return fator
  }

  const definicoes = [
    {
      id: 'cdb',
      nome: 'CDB, RDB ou LC',
      detalhe: `${formatPercent(entrada.cdbPct * 100, 0)} do CDI`,
      fator: fatorCDI(entrada.cdbPct),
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
      fator: fatorIPCA(),
      tributado: true,
    },
    {
      id: 'lci',
      nome: 'LCI ou LCA',
      detalhe: `${formatPercent(entrada.lciPct * 100, 0)} do CDI, isenta`,
      fator: fatorCDI(entrada.lciPct),
      tributado: false,
      disponivel: lciDisponivel,
    },
    {
      id: 'tesouro',
      nome: 'Tesouro Selic',
      detalhe: `Selic over ${formatPercent(entrada.selicOver * 100)} a.a.`,
      fator: fatorSelicOver(),
      tributado: true,
      custodia: true,
    },
    {
      id: 'poupanca',
      nome: 'Poupança',
      detalhe: `${pluralize(mesesPoupanca, 'aniversário', 'aniversários')}, isenta`,
      fator: fatorPoupanca(),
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
  const emMeses = prazo.meses !== undefined
  const n = emMeses ? prazo.meses : prazo.dias
  return primeiraFalha([
    [valor < 0, 'rfValor', 'O valor não pode ser negativo.'],
    [!(valor > 0), 'rfValor', 'Informe o valor a aplicar.'],
    [valor > VALOR_MAXIMO, 'rfValor', 'Use um valor de até R$ 1 bilhão.'],
    [
      !(n >= 1),
      'rfPrazo',
      `Informe o prazo, de pelo menos 1 ${emMeses ? 'mês' : 'dia'}.`,
    ],
    [
      n > (emMeses ? PRAZO_MAXIMO_MESES : PRAZO_MAXIMO_DIAS),
      'rfPrazo',
      'Use um prazo de até 30 anos.',
    ],
    [
      !(cdbPct > 0 && cdbPct <= 300),
      'rfCdbPct',
      'O CDB precisa render entre 0% e 300% do CDI.',
    ],
    [
      !(lciPct > 0 && lciPct <= 300),
      'rfLciPct',
      'A LCI precisa render entre 0% e 300% do CDI.',
    ],
    [
      !(prefixado >= 0 && prefixado <= 100),
      'rfPrefixado',
      'Use uma taxa prefixada entre 0% e 100% ao ano.',
    ],
    [
      !(ipcaReal >= -10 && ipcaReal <= 50),
      'rfIpcaReal',
      'Use uma taxa real entre −10% e 50% ao ano.',
    ],
    [
      !(ipca >= -20 && ipca <= 100),
      'rfIpca',
      'Use um IPCA projetado entre −20% e 100% ao ano.',
    ],
  ])
}

/** Data em dd/mm/aaaa, pelo calendário local. */
function dataBR(data) {
  return formatDateISOLocal(data).split('-').toReversed().join('/')
}

// A Selic over usa a série 11 (diária). A série 1178, anualizada,
// pode responder HTTP 304 sem corpo.
const TAXAS_BCB_RENDA_FIXA = {
  cdi: { serie: 'CDI', max: 100 },
  selicMeta: { serie: 'SELIC_META', max: 100 },
  selicOver: { serie: 'SELIC_DIARIA', max: 1 },
  tr: { serie: 'TR_DIARIA', min: -0.001, max: 5 },
  ipca: { serie: 'IPCA_12M', min: -20, max: 100 },
}

const buscarTaxaRendaFixa = compartilharConsulta(async (nome) => {
  const { serie, min = 0, max } = TAXAS_BCB_RENDA_FIXA[nome]
  const taxa = await fetchSerieBCB(SERIES_BCB[serie], {
    fallback: REFERENCIA[nome],
    faixa: { min, max },
  })
  if (nome !== 'selicOver' || taxa.fallback) return taxa
  return { ...taxa, valor: taxaAnualDeDiaria(taxa.valor / 100) * 100 }
})

async function buscarTaxas() {
  const nomes = Object.keys(TAXAS_BCB_RENDA_FIXA)
  const taxas = await Promise.all(nomes.map(buscarTaxaRendaFixa))
  return Object.fromEntries(nomes.map((nome, i) => [nome, taxas[i]]))
}

function calcularRendaFixa(dados, taxas, dataAplicacao = new Date(), cenario) {
  return simularRendaFixa({
    cenario,
    valor: dados.valor,
    prazo: dados.prazo,
    dataAplicacao,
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
}

const AVISO_TAXAS_RENDA_FIXA =
  'API do Banco Central indisponível: há taxas de referência'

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

function rendaFixaWebMCPTools() {
  const numero = { type: 'number' }
  const texto = { type: 'string' }
  const inteiro = { type: 'integer' }
  const taxa = (minimum, maximum) => ({ ...numero, minimum, maximum })
  const taxaBCB = (nome, limites) => ({
    ...numero,
    ...limites,
    description: `${nome}. Informe a taxa para evitar a consulta ao Banco Central.`,
  })
  const percentualCDI = { ...numero, exclusiveMinimum: 0, maximum: 300 }
  const prazos = { meses: PRAZO_MAXIMO_MESES, dias: PRAZO_MAXIMO_DIAS }
  const prazo = {
    ...toolObjectSchema(
      Object.fromEntries(
        Object.entries(prazos).map(([unidade, maximum]) => [
          unidade,
          { ...inteiro, minimum: 1, maximum },
        ]),
      ),
      [],
    ),
    oneOf: Object.keys(prazos).map((unidade) => ({
      type: 'object',
      required: [unidade],
    })),
  }
  const camposBCB = {
    cdi: 'cdi_anual_pct',
    selicMeta: 'selic_meta_anual_pct',
    selicOver: 'selic_over_anual_pct',
    tr: 'tr_mensal_pct',
    ipca: 'ipca_anual_pct',
  }

  return [
    defineWebMCPTool({
      name: 'calcular_renda_fixa',
      title: 'Comparar aplicações de renda fixa',
      description:
        'Compara seis aplicações em reais com IR, IOF e custódia pelas regras de 2026. Informe CDI, Selic meta, Selic over, TR e IPCA para evitar as respectivas consultas ao Banco Central.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          valor: { ...numero, exclusiveMinimum: 0, maximum: VALOR_MAXIMO },
          prazo,
          cdb_pct_do_cdi: percentualCDI,
          lci_pct_do_cdi: percentualCDI,
          prefixado_anual_pct: taxa(0, 100),
          ipca_real_anual_pct: taxa(-10, 50),
          cdi_anual_pct: taxaBCB('CDI em % ao ano', {
            exclusiveMinimum: 0,
            maximum: TAXAS_BCB_RENDA_FIXA.cdi.max,
          }),
          selic_meta_anual_pct: taxaBCB(
            'Selic meta em % ao ano',
            taxa(0, TAXAS_BCB_RENDA_FIXA.selicMeta.max),
          ),
          selic_over_anual_pct: taxaBCB(
            'Selic over em % ao ano',
            taxa(
              0,
              taxaAnualDeDiaria(TAXAS_BCB_RENDA_FIXA.selicOver.max / 100) * 100,
            ),
          ),
          tr_mensal_pct: taxaBCB(
            'TR em % ao mês',
            taxa(0, TAXAS_BCB_RENDA_FIXA.tr.max),
          ),
          ipca_anual_pct: taxaBCB(
            'IPCA projetado em % ao ano',
            taxa(TAXAS_BCB_RENDA_FIXA.ipca.min, TAXAS_BCB_RENDA_FIXA.ipca.max),
          ),
        },
        [
          'valor',
          'prazo',
          'cdb_pct_do_cdi',
          'lci_pct_do_cdi',
          'prefixado_anual_pct',
          'ipca_real_anual_pct',
        ],
      ),
      outputSchema: toolObjectSchema(
        {
          aplicacao: texto,
          vencimento: texto,
          dias: inteiro,
          dias_uteis: inteiro,
          aliquota_ir_pct: numero,
          aliquota_iof_pct: numero,
          melhor: texto,
          taxas: toolObjectSchema(
            Object.fromEntries(
              Object.values(camposBCB).map((campo) => [
                campo,
                toolSerieSchema(),
              ]),
            ),
          ),
          produtos: {
            type: 'array',
            minItems: 6,
            maxItems: 6,
            items: toolObjectSchema({
              id: texto,
              nome: texto,
              detalhe: texto,
              disponivel: { type: 'boolean' },
              bruto: numero,
              iof: numero,
              ir: numero,
              custodia: numero,
              liquido: numero,
              montante: numero,
              rentabilidade_anual_pct: numero,
            }),
          },
          equivalencia: texto,
          avisos: { type: 'array', items: texto },
        },
        [
          'aplicacao',
          'vencimento',
          'dias',
          'dias_uteis',
          'aliquota_ir_pct',
          'aliquota_iof_pct',
          'melhor',
          'taxas',
          'produtos',
          'avisos',
        ],
      ),
      async execute(input) {
        const taxas = Object.fromEntries(
          await Promise.all(
            Object.entries(camposBCB).map(async ([nome, campo]) => {
              const informada = input[campo]
              if (informada !== undefined)
                return [campo, toolSerieUsada(informada)]
              const serie = await buscarTaxaRendaFixa(nome)
              // O formulário usa o IPCA que foi escrito no campo, em duas casas.
              const valor = nome === 'ipca' ? asShown(serie.valor) : serie.valor
              return [campo, toolSerieUsada(undefined, { ...serie, valor })]
            }),
          ),
        )
        const dados = {
          valor: input.valor,
          prazo: input.prazo,
          cdbPct: input.cdb_pct_do_cdi,
          lciPct: input.lci_pct_do_cdi,
          prefixado: input.prefixado_anual_pct,
          ipcaReal: input.ipca_real_anual_pct,
          ipca: taxas.ipca_anual_pct.valor_pct,
        }
        const r = calcularRendaFixa(
          dados,
          Object.fromEntries(
            Object.entries(camposBCB).map(([nome, campo]) => [
              nome,
              taxas[campo].valor_pct,
            ]),
          ),
        )
        const avisos = []
        if (Object.values(taxas).some((serie) => serie.fonte === 'fallback')) {
          avisos.push(AVISO_TAXAS_RENDA_FIXA)
        }
        if (r.produtos.some((produto) => !produto.disponivel)) {
          avisos.push('LCI ou LCA indisponível. Prazo mínimo de 6 meses.')
        }
        const temEquivalencia = Number.isFinite(r.equivalencia.cdbPct)
        if (!temEquivalencia)
          avisos.push(
            'Equivalência LCI ou LCA indisponível para o CDI informado.',
          )
        return {
          aplicacao: dataBR(r.aplicacao),
          vencimento: dataBR(r.vencimento),
          dias: r.dias,
          dias_uteis: r.diasUteis,
          aliquota_ir_pct: asShown(r.aliquotaIR * 100, 1),
          aliquota_iof_pct: asShown(r.aliquotaIOF * 100, 0),
          melhor: r.melhor.id,
          taxas,
          produtos: r.produtos.map((p) => ({
            id: p.id,
            nome: p.nome,
            detalhe: p.disponivel ? p.detalhe : 'Prazo mínimo de 6 meses',
            disponivel: p.disponivel,
            bruto: asShown(p.bruto),
            iof: asShown(p.iof),
            ir: asShown(p.ir),
            custodia: asShown(p.custodia),
            liquido: asShown(p.liquido),
            montante: asShown(p.montante),
            rentabilidade_anual_pct: asShown(p.rentabilidadeAA * 100),
          })),
          ...(temEquivalencia && {
            equivalencia: textoEquivalencia(r, dados.cdbPct / 100),
          }),
          avisos,
        }
      },
    }),
  ]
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
  let focus = null
  let focusPendente = true
  let focusVisivel = false
  let enviado = null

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

  function exibir(resultado, dados, comFocus) {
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
    if (focusPendente) focusVisivel = true
    const mostrarFocus = Boolean(comFocus || focusPendente || focusVisivel)
    const ordenados = produtos.toSorted((a, b) => {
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
        if (mostrarFocus) {
          const peloFocus = document.createElement('td')
          const marcador = focusPendente ? '…' : '—'
          peloFocus.textContent = comFocus
            ? formatCurrency(
                comFocus.produtos.find((outro) => outro.id === p.id).liquido,
              )
            : marcador
          tr.append(peloFocus)
        }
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

    byId('rfFocusColuna').hidden = !mostrarFocus
    setText('rfPrazoColuna', mostrarFocus ? 'Taxa de hoje' : 'No prazo')
    byId('rfResumo')
      .closest('table')
      .classList.toggle('has-focus', mostrarFocus)
    byId('rfFocus').hidden = !mostrarFocus
    if (comFocus) {
      const { melhor: lider } = comFocus
      setText(
        'rfFocusTexto',
        `Se a Selic e o IPCA seguirem a expectativa do mercado (Boletim Focus de ${focus.data}), o maior rendimento é ${lider.nome}: ${formatCurrency(lider.liquido)}. O prefixado não muda. Depois de ${focus.ultimoAnoSelic} (Selic) e de ${focus.ultimoAnoIpca} (IPCA), vale a última expectativa.`,
      )
    } else if (focusPendente) {
      setText('rfFocusTexto', 'Consultando o Boletim Focus no Banco Central…')
    } else if (focusVisivel) {
      setText('rfFocusTexto', 'Boletim Focus indisponível no momento.')
    }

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

    enviado = { dados, data: new Date() }
    mostrarEnviado()

    if (scroll) scrollToResult(resultsSection)
  }

  function mostrarEnviado() {
    const { dados, data } = enviado
    const resultado = calcularRendaFixa(dados, taxas, data)
    const comFocus =
      focus &&
      calcularRendaFixa(
        dados,
        taxas,
        data,
        cenarioFocus(focus, data, Math.ceil(resultado.diasUteis / 21)),
      )
    exibir(resultado, { ...dados, cdbPct: dados.cdbPct / 100 }, comFocus)
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    calcular()
  })

  form.addEventListener('reset', () => {
    mostrarErro(null)
    enviado = null
    focusVisivel = false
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

  if (typeof registerWebMCPTools === 'function') {
    registerWebMCPTools(rendaFixaWebMCPTools())
  }

  buscarFocus().then((resposta) => {
    focus = resposta
    focusPendente = false
    if (enviado) mostrarEnviado()
  })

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
      algumFallback ? AVISO_TAXAS_RENDA_FIXA : 'Banco Central (SGS)',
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
    rendaFixaWebMCPTools,
    validarEntrada,
    buscarTaxas,
    textoEquivalencia,
  }
}

// CET de empréstimo

// A conta vem de js/cet.js e js/financeiro.js; moeda e parse, de js/utils.js.
// Os três são carregados antes deste arquivo.

const VALOR_MAXIMO = 100000000
const PRAZO_MAXIMO = 420
const TAXA_MENSAL_MAXIMA = 0.3 // 30% ao mês: acima disso é erro de digitação
const TAXA_ANUAL_MAXIMA_PCT = ((1 + TAXA_MENSAL_MAXIMA) ** 12 - 1) * 100
const IOF_DIARIA_MAXIMA = 0.1 // % ao dia
const IOF_ADICIONAL_MAXIMO = 5 // %

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
const SINAL_NEGATIVO = /[-\u2212\u2013\u2014]/

/**
 * Lê uma taxa digitada em pt-BR ("1,99") ou com ponto decimal ("1.99").
 * Devolve NaN para texto vazio, negativo ou que não é um número.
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

/** Taxa em % para fração mensal; ao ano, é tratada como efetiva. */
function taxaMensalInformada(percentual, periodo) {
  const fracao = percentual / 100
  return periodo === 'ano' ? taxaMensalDeAnual(fracao) : fracao
}

/** Entrada da página no formato de simularEmprestimo (js/cet.js). */
function montarEntrada(valor, proposta, aliquotas) {
  const mensal = proposta.tipoSeguro === 'mensal'
  return {
    valor,
    prazo: proposta.prazo,
    taxaMensal: taxaMensalInformada(proposta.taxa, proposta.periodo),
    tarifas: proposta.tarifas,
    seguroUnico: mensal ? 0 : proposta.seguro,
    seguroMensal: mensal ? proposta.seguro : 0,
    cobranca: proposta.cobranca,
    iof: proposta.modoIOF === 'contrato' ? proposta.iof : null,
    aliquotas: {
      adicional: aliquotas.adicional / 100,
      diaria: aliquotas.diaria / 100,
    },
  }
}

/** Primeiro problema de uma proposta, como { campo, mensagem }, ou null. */
function validarProposta(valor, proposta, sufixo) {
  const { prazo, taxa, periodo, tarifas, seguro, modoIOF, iof } = proposta
  const erro = (campo, mensagem) => ({ campo: campo + sufixo, mensagem })
  if (!(Number.isInteger(prazo) && prazo >= 1 && prazo <= PRAZO_MAXIMO)) {
    return erro('term', `Informe o número de parcelas, de 1 a ${PRAZO_MAXIMO}.`)
  }
  if (!(taxa >= 0)) {
    return erro('rate', 'Informe a taxa de juros (use 0 se não houver).')
  }
  const taxaMaxima =
    periodo === 'ano' ? TAXA_ANUAL_MAXIMA_PCT : TAXA_MENSAL_MAXIMA * 100
  if (taxa > taxaMaxima) {
    return erro(
      'rate',
      'Taxa acima de 30% ao mês. Confira o número e se ela é ao mês ou ao ano.',
    )
  }
  if (!(tarifas >= 0 && tarifas <= valor)) {
    return erro('fee', 'As tarifas vão de zero até o valor solicitado.')
  }
  if (!(seguro >= 0 && seguro <= valor)) {
    return erro('insurance', 'O seguro vai de zero até o valor solicitado.')
  }
  if (modoIOF === 'contrato' && !(iof >= 0 && iof <= valor)) {
    return erro('iofValue', 'Informe o IOF do contrato (zero se for isento).')
  }
  return null
}

/** Primeiro problema do formulário, ou null. */
function validarEntrada({ valor, aliquotas, propostas }) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
  if (valor < 0) return erro('amount', 'O valor não pode ser negativo.')
  if (!(valor > 0)) return erro('amount', 'Informe o valor solicitado.')
  if (valor > VALOR_MAXIMO) {
    return erro('amount', 'Informe um valor de até R$ 100 milhões.')
  }
  const automatico = propostas.some((p) => p.modoIOF === 'auto')
  if (automatico) {
    if (!(aliquotas.adicional <= IOF_ADICIONAL_MAXIMO)) {
      return erro('iofFlat', 'Informe o adicional do IOF, de 0 a 5%.')
    }
    if (!(aliquotas.diaria <= IOF_DIARIA_MAXIMA)) {
      return erro('iofDaily', 'Informe a alíquota diária, de 0 a 0,1%.')
    }
  }
  for (const [i, proposta] of propostas.entries()) {
    const sufixo = i === 0 ? 'A' : 'B'
    const problema = validarProposta(valor, proposta, sufixo)
    if (problema) {
      return propostas.length > 1
        ? { ...problema, mensagem: `Proposta ${sufixo}: ${problema.mensagem}` }
        : problema
    }
    const entrada = montarEntrada(valor, proposta, aliquotas)
    try {
      simularEmprestimo(entrada)
    } catch (e) {
      if (!(e instanceof RangeError)) throw e
      return erro(
        `fee${sufixo}`,
        'Os descontos consomem todo o valor: não sobra nada a liberar.',
      )
    }
  }
  return null
}

const percentualAnual = (fracao) => `${formatPercent(fracao * 100, 2)} ao ano`

/** Manchete e explicação de uma proposta só. */
function resumirProposta(s) {
  const pontos = (s.cet.anual - s.taxaAnual) * 100
  const anunciada = `A taxa anunciada é de ${percentualAnual(s.taxaAnual)} (${formatPercent(s.taxaMensal * 100, 2)} ao mês).`
  const semCustos = s.iof + s.tarifas + s.seguroTotal === 0
  const diferenca = semCustos
    ? ' Sem custos extras, o CET é a própria taxa; centésimos de diferença vêm do arredondamento da parcela.'
    : ` O CET fica ${formatNumber(pontos, 2)} pontos percentuais ao ano acima dela.`
  return {
    manchete: Number.isFinite(s.cet.anual)
      ? `O CET é de ${percentualAnual(s.cet.anual)}`
      : 'CET alto demais para calcular',
    nota: anunciada + (Number.isFinite(s.cet.anual) ? diferenca : ''),
  }
}

/** Manchete e explicação da comparação entre as propostas A e B. */
function resumirComparacao(a, b) {
  const { maisBarata, diferencaTotal } = compararPropostas(a, b)
  const cets = `CET de ${percentualAnual(a.cet.anual)} na A e de ${percentualAnual(b.cet.anual)} na B.`
  const liberados =
    a.liberado !== b.liberado
      ? ` O valor liberado muda: ${formatCurrency(a.liberado)} na A e ${formatCurrency(b.liberado)} na B.`
      : ''
  if (!Number.isFinite(a.cet.anual) || !Number.isFinite(b.cet.anual)) {
    return {
      manchete: 'Não deu para comparar pelo CET',
      nota: `Uma das propostas tem CET alto demais para calcular.${liberados}`,
    }
  }
  if (!maisBarata) {
    return { manchete: 'As duas têm o mesmo CET', nota: cets + liberados }
  }
  // B menos A: o total a mais que a vencedora soma, se somar.
  const totalAMais = maisBarata === 'A' ? -diferencaTotal : diferencaTotal
  let total = ''
  if (totalAMais < 0) {
    total = ` No total pago, ela soma ${formatCurrency(-totalAMais)} a menos.`
  } else if (totalAMais > 0) {
    total = ` Atenção: no total pago, ela soma ${formatCurrency(totalAMais)} a mais.`
  }
  return {
    manchete: `A proposta ${maisBarata} é a mais barata pelo CET`,
    nota: cets + total + liberados,
  }
}

/** Valores de uma coluna da tabela, por prefixo de id. */
function linhasDaProposta(s) {
  const percentual = (fracao, casas) => formatPercent(fracao * 100, casas)
  return {
    installment: formatCurrency(s.parcela),
    released: formatCurrency(s.liberado),
    principal: formatCurrency(s.principal),
    iof: formatCurrency(s.iof),
    fees: formatCurrency(s.tarifas),
    premium: formatCurrency(s.seguroTotal),
    rateMonth: percentual(s.taxaMensal, 2),
    rateYear: percentual(s.taxaAnual, 2),
    cetMonth: percentual(s.cet.mensal, 2),
    cetYear: percentual(s.cet.anual, 2),
    total: formatCurrency(s.totalPago),
  }
}

function cetWebMCPTools() {
  const dinheiro = { type: 'number' }
  const reais = { ...dinheiro, minimum: 0, maximum: VALOR_MAXIMO }
  const texto = { type: 'string' }
  const proposta = {
    ...toolObjectSchema(
      {
        parcelas: { type: 'integer', minimum: 1, maximum: PRAZO_MAXIMO },
        taxa_mensal_pct: {
          type: 'number',
          minimum: 0,
          maximum: TAXA_MENSAL_MAXIMA * 100,
        },
        taxa_anual_pct: {
          type: 'number',
          minimum: 0,
          maximum: TAXA_ANUAL_MAXIMA_PCT,
          description: 'Taxa efetiva ao ano, em percentual.',
        },
        tarifas: reais,
        seguro: reais,
        tipo_seguro: { type: 'string', enum: ['unico', 'mensal'] },
        cobranca: { type: 'string', enum: ['financiado', 'descontado'] },
        iof_contrato: {
          ...reais,
          description:
            'IOF em reais. Se omitido, calcula o IOF automaticamente.',
        },
      },
      ['parcelas'],
    ),
    oneOf: [
      { type: 'object', required: ['taxa_mensal_pct'] },
      { type: 'object', required: ['taxa_anual_pct'] },
    ],
  }
  const propostaCalculada = toolObjectSchema(
    {
      parcela: dinheiro,
      liberado: dinheiro,
      principal: dinheiro,
      iof: dinheiro,
      tarifas: dinheiro,
      seguro_total: dinheiro,
      taxa_mensal_pct: dinheiro,
      taxa_anual_pct: dinheiro,
      cet_mensal_pct: dinheiro,
      cet_anual_pct: dinheiro,
      total_pago: dinheiro,
    },
    [
      'parcela',
      'liberado',
      'principal',
      'iof',
      'tarifas',
      'seguro_total',
      'taxa_mensal_pct',
      'taxa_anual_pct',
      'total_pago',
    ],
  )

  return [
    defineWebMCPTool({
      name: 'calcular_cet_emprestimo',
      title: 'Calcular e comparar o CET de empréstimos',
      description:
        'Simula uma ou duas propostas Price em reais e compara o CET mensal e anual em percentual. O IOF automático usa as alíquotas de pessoa física de 2026.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          valor: { ...reais, exclusiveMinimum: 0 },
          propostas: {
            type: 'array',
            items: proposta,
            minItems: 1,
            maxItems: 2,
          },
          iof_adicional_pct: {
            type: 'number',
            minimum: 0,
            maximum: IOF_ADICIONAL_MAXIMO,
          },
          iof_diario_pct: {
            type: 'number',
            minimum: 0,
            maximum: IOF_DIARIA_MAXIMA,
          },
        },
        ['valor', 'propostas'],
      ),
      outputSchema: toolObjectSchema(
        {
          aviso: texto,
          manchete: texto,
          nota: texto,
          mais_barata: { type: 'string', enum: ['A', 'B'] },
          propostas: { type: 'array', items: propostaCalculada },
        },
        [],
      ),
      execute({
        valor,
        propostas,
        iof_adicional_pct = IOF_PESSOA_FISICA.adicional * 100,
        iof_diario_pct = IOF_PESSOA_FISICA.diaria * 100,
      }) {
        const dados = {
          valor,
          aliquotas: { adicional: iof_adicional_pct, diaria: iof_diario_pct },
          propostas: propostas.map((p) => ({
            prazo: p.parcelas,
            taxa: p.taxa_mensal_pct ?? p.taxa_anual_pct,
            periodo: p.taxa_anual_pct === undefined ? 'mes' : 'ano',
            tarifas: p.tarifas ?? 0,
            seguro: p.seguro ?? 0,
            tipoSeguro: p.tipo_seguro ?? 'unico',
            cobranca: p.cobranca ?? 'financiado',
            modoIOF: p.iof_contrato === undefined ? 'auto' : 'contrato',
            iof: p.iof_contrato,
          })),
        }
        const erro = validarEntrada(dados)
        if (erro) return { aviso: erro.mensagem }

        const simulacoes = dados.propostas.map((p) =>
          simularEmprestimo(montarEntrada(valor, p, dados.aliquotas)),
        )
        const [a, b] = simulacoes
        const resumo = b ? resumirComparacao(a, b) : resumirProposta(a)
        const comparavel =
          b && simulacoes.every((s) => Number.isFinite(s.cet.anual))
        const melhor = comparavel ? compararPropostas(a, b).maisBarata : null
        return {
          ...resumo,
          ...(melhor ? { mais_barata: melhor } : {}),
          propostas: simulacoes.map((s) => ({
            parcela: asShown(s.parcela),
            liberado: asShown(s.liberado),
            principal: asShown(s.principal),
            iof: asShown(s.iof),
            tarifas: asShown(s.tarifas),
            seguro_total: asShown(s.seguroTotal),
            taxa_mensal_pct: asShown(s.taxaMensal * 100),
            taxa_anual_pct: asShown(s.taxaAnual * 100),
            ...(Number.isFinite(s.cet.mensal)
              ? { cet_mensal_pct: asShown(s.cet.mensal * 100) }
              : {}),
            ...(Number.isFinite(s.cet.anual)
              ? { cet_anual_pct: asShown(s.cet.anual * 100) }
              : {}),
            total_pago: asShown(s.totalPago),
          })),
        }
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('cetForm')
    if (!form) return
    if (typeof registerWebMCPTools === 'function') {
      registerWebMCPTools(cetWebMCPTools())
    }

    const result = byId('cetResults')
    const empty = byId('cetEmpty')
    const errorBox = byId('cetError')
    const compare = byId('compare')

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    for (const input of form.querySelectorAll('[data-money]')) {
      input.addEventListener('input', () => {
        // Com sinal negativo o texto fica como está, para a validação ver.
        if (SINAL_NEGATIVO.test(input.value)) return
        applyMoneyMask(input, { symbol: false })
      })
    }

    function renderFields() {
      byId('proposalB').hidden = !compare.checked
      setText('proposalA-legend', compare.checked ? 'Proposta A' : 'Proposta')
      for (const s of ['A', 'B']) {
        byId(`iofValueField${s}`).hidden =
          byId(`iofMode${s}`).value !== 'contrato'
      }
    }

    function showError(error) {
      errorBox.textContent = error ? error.mensagem : ''
      errorBox.hidden = !error
      for (const input of form.querySelectorAll('input, select')) {
        const invalid = error?.campo === input.id
        input.classList.toggle('error', invalid)
        if (invalid) input.setAttribute('aria-invalid', 'true')
        else input.removeAttribute('aria-invalid')
      }
      if (!error) return
      const field = byId(error.campo)
      const details = field.closest('details')
      if (details) details.open = true
      field.focus()
    }

    function hideResults() {
      result.hidden = true
      empty.hidden = false
    }

    const lerProposta = (s) => ({
      prazo: Number(byId(`term${s}`).value || NaN),
      taxa: lerTaxa(byId(`rate${s}`).value),
      periodo: byId(`ratePeriod${s}`).value,
      tarifas: lerValor(byId(`fee${s}`).value),
      seguro: lerValor(byId(`insurance${s}`).value),
      tipoSeguro: byId(`insuranceType${s}`).value,
      cobranca: byId(`charge${s}`).value,
      modoIOF: byId(`iofMode${s}`).value,
      iof: byId(`iofValue${s}`).value.trim()
        ? lerValor(byId(`iofValue${s}`).value)
        : NaN,
    })

    function displayResults(simulacoes) {
      const [a, b] = simulacoes
      const summary = b ? resumirComparacao(a, b) : resumirProposta(a)
      setText('headline', summary.manchete)
      setText('headlineNote', summary.nota)
      setText('headA', b ? 'Proposta A' : 'Valor')
      byId('cetTable').classList.toggle('is-comparing', Boolean(b))
      setText(
        'tableCaption',
        b
          ? `Para ${formatCurrency(a.valor)} solicitados`
          : `${formatCurrency(a.valor)} em ${pluralize(a.prazo, 'parcela', 'parcelas')}`,
      )
      for (const [sufixo, s] of [
        ['A', a],
        ['B', b],
      ]) {
        if (!s) continue
        for (const [key, text] of Object.entries(linhasDaProposta(s))) {
          setText(key + sufixo, text)
        }
      }

      empty.hidden = true
      result.hidden = false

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

    compare.addEventListener('change', () => {
      renderFields()
      showError(null)
      hideResults()
    })
    for (const s of ['A', 'B']) {
      byId(`iofMode${s}`).addEventListener('change', renderFields)
    }

    form.addEventListener('reset', () => {
      showError(null)
      hideResults()
      // O evento vem antes de os campos voltarem ao padrão.
      setTimeout(renderFields, 0)
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const data = {
        valor: lerValor(byId('amount').value),
        aliquotas: {
          adicional: lerTaxa(byId('iofFlat').value),
          diaria: lerTaxa(byId('iofDaily').value),
        },
        propostas: (compare.checked ? ['A', 'B'] : ['A']).map(lerProposta),
      }
      const error = validarEntrada(data)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      displayResults(
        data.propostas.map((p) =>
          simularEmprestimo(montarEntrada(data.valor, p, data.aliquotas)),
        ),
      )
    })

    renderFields()
  })
}

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cetWebMCPTools,
    lerTaxa,
    lerValor,
    montarEntrada,
    validarEntrada,
    resumirProposta,
    resumirComparacao,
  }
}

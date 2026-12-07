// FGTS: saque-aniversário ou saque-rescisão

// As contas vêm de js/fgts.js; a TR, de js/financeiro.js; moeda e parse, de
// js/utils.js; o stepper, de js/ui.js. Todos carregam antes deste arquivo.

const FGTS_VALOR_MAXIMO = 100000000 // R$ 100 milhões: acima disso é engano
const FGTS_ANOS_MAXIMOS = 30
const FGTS_TR_MAXIMA = 5 // % ao mês
const FGTS_DISTRIBUICAO_MAXIMA = 20 // % ao ano

// Hífen, sinal de menos e travessões: a máscara de moeda os descartaria.
const FGTS_SINAL_NEGATIVO = /[-−–—]/

const NOMES_DOS_MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

const mesPorExtenso = ({ mes, ano }) => `${NOMES_DOS_MESES[mes - 1]} de ${ano}`
const mesCurto = ({ mes, ano }) =>
  `${NOMES_DOS_MESES[mes - 1].slice(0, 3)}/${ano}`
const primeiroDia = ({ mes, ano }) =>
  `01/${String(mes).padStart(2, '0')}/${ano}`

/** Valor em reais, preservando o sinal. NaN para campo sem dígitos. */
function lerReais(texto) {
  if (!/\d/.test(String(texto ?? ''))) return NaN
  const valor = parseLocaleNumber(texto)
  return FGTS_SINAL_NEGATIVO.test(texto) ? -Math.abs(valor) : valor
}

/**
 * Percentual digitado em pt-BR ("0,17") ou com ponto ("0.17"), preservando
 * o sinal. NaN para texto vazio ou que não é um número.
 */
function lerPercentual(texto) {
  let limpo = String(texto ?? '').replace(/[%\s]/g, '')
  const negativo = FGTS_SINAL_NEGATIVO.test(limpo.charAt(0))
  if (negativo) limpo = limpo.slice(1)
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(limpo)) return NaN
  return negativo ? -Number(limpo) : Number(limpo)
}

/**
 * Converte os textos do formulário na entrada de compararModalidades, com
 * as taxas ainda em %. Outras contas e distribuição vazias valem zero;
 * valor para fins rescisórios vazio vira null (vale o saldo da conta atual).
 */
function lerEntrada(campos) {
  const vazio = (texto) => !String(texto ?? '').trim()
  return {
    salario: lerReais(campos.salario),
    vinculo: campos.vinculo,
    saldo: lerReais(campos.saldo),
    saldoOutras: vazio(campos.saldoOutras) ? 0 : lerReais(campos.saldoOutras),
    baseRescisoria: vazio(campos.baseRescisoria)
      ? null
      : lerReais(campos.baseRescisoria),
    mesAniversario: Number(campos.mesAniversario),
    anos: /^\d+$/.test(String(campos.anos).trim()) ? Number(campos.anos) : NaN,
    optante: Boolean(campos.optante),
    tr: vazio(campos.tr) ? 0 : lerPercentual(campos.tr),
    distribuicao: vazio(campos.distribuicao)
      ? 0
      : lerPercentual(campos.distribuicao),
  }
}

/** Primeiro problema da entrada, como { campo, mensagem }, ou null. */
function validarEntradaFGTS(entrada) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
  const { salario, saldo, saldoOutras, baseRescisoria } = entrada
  const { anos, tr, distribuicao } = entrada
  if (salario < 0) return erro('salario', 'O salário não pode ser negativo.')
  if (!(salario > 0 && salario <= FGTS_VALOR_MAXIMO)) {
    return erro('salario', 'Informe o salário, até R$ 100 milhões.')
  }
  const valido = (valor) => valor >= 0 && valor <= FGTS_VALOR_MAXIMO
  if (saldo < 0) return erro('saldo', 'O saldo não pode ser negativo.')
  if (!valido(saldo)) {
    return erro(
      'saldo',
      'Informe o saldo da conta do emprego atual, até R$ 100 milhões. Pode ser zero.',
    )
  }
  if (saldoOutras < 0) {
    return erro(
      'saldoOutras',
      'O saldo das outras contas não pode ser negativo.',
    )
  }
  if (!valido(saldoOutras)) {
    return erro(
      'saldoOutras',
      'Informe o saldo das outras contas, até R$ 100 milhões, ou deixe em branco.',
    )
  }
  if (baseRescisoria !== null) {
    if (baseRescisoria < 0) {
      return erro(
        'baseRescisoria',
        'O valor para fins rescisórios não pode ser negativo.',
      )
    }
    if (!valido(baseRescisoria)) {
      return erro(
        'baseRescisoria',
        'Informe o valor para fins rescisórios, até R$ 100 milhões, ou deixe em branco.',
      )
    }
  }
  if (!(anos >= 1 && anos <= FGTS_ANOS_MAXIMOS)) {
    return erro(
      'anos',
      `Informe o horizonte, de 1 a ${FGTS_ANOS_MAXIMOS} anos.`,
    )
  }
  if (tr < 0) return erro('tr', 'A TR não pode ser negativa.')
  if (!(tr <= FGTS_TR_MAXIMA)) {
    return erro('tr', `Informe a TR ao mês, de 0 a ${FGTS_TR_MAXIMA}%.`)
  }
  if (distribuicao < 0) {
    return erro('distribuicao', 'A distribuição não pode ser negativa.')
  }
  if (!(distribuicao <= FGTS_DISTRIBUICAO_MAXIMA)) {
    return erro(
      'distribuicao',
      `Informe a distribuição, de 0 a ${FGTS_DISTRIBUICAO_MAXIMA}% ao ano, ou deixe em branco.`,
    )
  }
  return null
}

/** Compara as duas formas de saque a partir de hoje (mes de 1 a 12). */
function simularFGTS(entrada, hoje) {
  return compararModalidades({
    ...entrada,
    trMensal: entrada.tr / 100,
    distribuicao: entrada.distribuicao / 100,
    mesAtual: hoje.mes,
    anoAtual: hoje.ano,
  })
}

/** Textos do resultado, para a página e para os testes. */
function textosDoResultado(comparacao, entrada, hoje) {
  const { deposito, adesao, final, proximoSaque, retorno } = comparacao
  const domestico = entrada.vinculo === 'domestico'
  const porAno = formatCurrency(Math.round(deposito.fgts * 1300) / 100)
  const percentual = formatPercent(VINCULOS[entrada.vinculo].fgts * 100, 0)

  const depositoNota = domestico
    ? `${percentual} do salário no FGTS e mais ${formatCurrency(deposito.indenizacao)} (3,2%) de indenização compensatória, numa subconta que só sai na demissão. Com o 13º, ${porAno} de FGTS por ano.`
    : `${percentual} do salário. Com o depósito do 13º, ${porAno} por ano.`

  let saque = ''
  if (proximoSaque) {
    const faixa =
      proximoSaque.adicional > 0
        ? `${formatPercent(proximoSaque.aliquota * 100, 0)} do saldo + ${formatCurrency(proximoSaque.adicional)}`
        : `${formatPercent(proximoSaque.aliquota * 100, 0)} do saldo`
    const quando = mesPorExtenso(proximoSaque)
    const prefixo =
      entrada.optante ||
      proximoSaque.mes !== hoje.mes ||
      proximoSaque.ano !== hoje.ano
        ? `Próximo saque-aniversário, em ${quando}`
        : `Aderindo agora, saque-aniversário de ${quando}`
    saque = `${prefixo}: ${formatCurrency(proximoSaque.valor)} (${faixa}). Dá para sacar até o último dia útil de ${mesPorExtenso(proximoSaque.prazo)}.`
  }

  const naMaoAniversario =
    Math.round((final.sacadoAntes + final.aniversario.sacavel) * 100) / 100
  const diferenca =
    Math.round((final.rescisao.sacavel - naMaoAniversario) * 100) / 100
  const parcela = domestico ? 'indenização' : 'multa'
  let comparado = 'o mesmo valor. '
  if (diferenca > 0) comparado = `${formatCurrency(diferenca)} a menos. `
  if (diferenca < 0) comparado = `${formatCurrency(-diferenca)} a mais. `
  const retidoRescisao =
    final.rescisao.retido > 0
      ? `No saque-rescisão, ${formatCurrency(final.rescisao.retido)} das contas de empregos anteriores continuam retidos: essa demissão não libera esse dinheiro. `
      : ''
  const resumo =
    `Numa demissão em ${mesPorExtenso(final)}, o saque-rescisão libera ${formatCurrency(final.rescisao.sacavel)}, da conta do emprego atual e da ${parcela}. ` +
    `No saque-aniversário, os saques anuais até lá e a ${parcela} somam ${formatCurrency(naMaoAniversario)}, ` +
    comparado +
    retidoRescisao +
    `No saque-aniversário, ficam retidos ${formatCurrency(final.aniversario.retido)}, que só saem nos próximos saques anuais ou em outras situações de saque.`

  const volta = primeiroDia(retorno)
  const carencia = entrada.optante
    ? `Se pedir hoje a volta ao saque-rescisão, ela só vale em ${volta}. Até lá, os saques anuais continuam e uma demissão libera só a ${domestico ? 'indenização' : 'multa'}.`
    : `Quem adere e depois quer voltar ao saque-rescisão espera 25 meses: um pedido de volta feito em ${mesPorExtenso(hoje)} só vale em ${volta}.`

  const legendaAdesao = adesao
    ? ' A linha Adesão é o saque feito neste mês, ao aderir: ele não se repete no saque do 1º ano.'
    : ''
  const legenda =
    'Valores em reais. Cada ano mostra o último mês da projeção, e os saldos somam todas as contas. ' +
    (domestico
      ? 'A indenização é a reserva de 3,2% que sairia numa demissão sem justa causa naquele mês e é igual nas duas formas de saque.'
      : 'A multa é a de uma demissão sem justa causa naquele mês e é igual nas duas formas de saque.') +
    legendaAdesao

  return {
    deposito: formatCurrency(deposito.fgts),
    depositoNota,
    saque,
    titulo: `Demissão sem justa causa em ${mesPorExtenso(final)}`,
    multa: domestico ? 'Indenização de 3,2%' : 'Multa de 40%',
    multaNota: domestico
      ? 'reserva depositada pelo empregador'
      : 'paga pelo empregador',
    legenda,
    resumo,
    carencia,
  }
}

/** Mês e ano de hoje, no fuso local. */
function mesDeHoje() {
  const hoje = new Date()
  return { mes: hoje.getMonth() + 1, ano: hoje.getFullYear() }
}

function buscarTRFGTS() {
  return fetchSerieBCB(SERIES_BCB.TR, {
    fallback: 0,
    faixa: { min: -0.001, max: FGTS_TR_MAXIMA },
  })
}

const FGTS_TR_FALLBACK =
  'API do Banco Central indisponível: a conta usa TR zero'

function fgtsWebMCPTools(hoje = mesDeHoje(), buscarTR = buscarTRFGTS) {
  const valor = { type: 'number', minimum: 0, maximum: FGTS_VALOR_MAXIMO }
  const dinheiro = { type: 'number' }
  const texto = { type: 'string' }
  const mes = { type: 'integer', minimum: 1, maximum: 12 }
  const ano = { type: 'integer' }
  const modalidade = toolObjectSchema({
    saldo: dinheiro,
    sacavel: dinheiro,
    retido: dinheiro,
  })
  const linha = toolObjectSchema({
    mes,
    ano,
    saque: dinheiro,
    saldo_aniversario: dinheiro,
    saldo_rescisao: dinheiro,
    multa_ou_indenizacao: dinheiro,
  })

  return [
    defineWebMCPTool({
      name: 'calcular_fgts',
      title: 'Calcular FGTS',
      description:
        'Calcula o depósito mensal e compara as projeções de saque-aniversário e saque-rescisão em reais, com as regras vigentes em 2026. A TR mensal é opcional.',
      annotations: { readOnlyHint: true },
      inputSchema: toolObjectSchema(
        {
          salario: {
            ...valor,
            exclusiveMinimum: 0,
            description: 'Salário bruto mensal em reais.',
          },
          vinculo: {
            type: 'string',
            enum: Object.keys(VINCULOS),
            default: 'clt',
          },
          saldo: {
            ...valor,
            description: 'Saldo da conta do emprego atual, em reais.',
          },
          saldo_outras_contas: {
            ...valor,
            default: 0,
            description: 'Saldo de empregos anteriores, em reais.',
          },
          base_rescisoria: {
            ...valor,
            description:
              'Valor para fins rescisórios, em reais. Se omitido, usa o saldo atual.',
          },
          mes_aniversario: {
            ...mes,
            description: 'Janeiro = 1. Se omitido, usa o mês atual.',
          },
          anos: {
            type: 'integer',
            minimum: 1,
            maximum: FGTS_ANOS_MAXIMOS,
            default: 5,
          },
          optante: {
            type: 'boolean',
            default: false,
            description: 'Já aderiu ao saque-aniversário.',
          },
          tr_mensal_pct: {
            type: 'number',
            minimum: 0,
            maximum: FGTS_TR_MAXIMA,
            description:
              'TR em % ao mês (0,17% = 0.17). Se omitida, consulta a série 7811 do Banco Central.',
          },
          distribuicao_anual_pct: {
            type: 'number',
            minimum: 0,
            maximum: FGTS_DISTRIBUICAO_MAXIMA,
            default: 0,
            description: 'Distribuição de resultado em % ao ano.',
          },
        },
        ['salario', 'saldo'],
      ),
      outputSchema: toolObjectSchema(
        {
          deposito_mensal: dinheiro,
          indenizacao_mensal: dinheiro,
          tr: toolObjectSchema(
            {
              valor_pct: dinheiro,
              fonte: { type: 'string', enum: ['informada', 'bcb', 'fallback'] },
              data: { type: 'string', pattern: '^\\d{2}/\\d{2}/\\d{4}$' },
            },
            ['valor_pct', 'fonte'],
          ),
          demissao: toolObjectSchema({
            mes,
            ano,
            sacado_antes: dinheiro,
            multa_ou_indenizacao: dinheiro,
            rescisao: modalidade,
            aniversario: modalidade,
          }),
          projecao_anual: { type: 'array', items: linha },
          adesao: linha,
          proximo_saque: toolObjectSchema({
            mes,
            ano,
            valor: dinheiro,
            aliquota_pct: dinheiro,
            adicional: dinheiro,
            prazo: toolObjectSchema({ mes, ano }),
          }),
          avisos: { type: 'array', items: texto },
        },
        [
          'deposito_mensal',
          'indenizacao_mensal',
          'tr',
          'demissao',
          'projecao_anual',
          'avisos',
        ],
      ),
      async execute(input) {
        const {
          salario,
          vinculo = 'clt',
          saldo,
          saldo_outras_contas = 0,
          base_rescisoria = null,
          mes_aniversario = hoje.mes,
          anos = 5,
          optante = false,
          tr_mensal_pct,
          distribuicao_anual_pct = 0,
        } = input
        const serie = tr_mensal_pct === undefined ? await buscarTR() : null
        // A página também usa as quatro casas exibidas para a TR do BCB.
        const tr = serie ? asShown(serie.valor, 4) : tr_mensal_pct
        const entrada = {
          salario,
          vinculo,
          saldo,
          saldoOutras: saldo_outras_contas,
          baseRescisoria: base_rescisoria,
          mesAniversario: mes_aniversario,
          anos,
          optante,
          tr,
          distribuicao: distribuicao_anual_pct,
        }
        const comparacao = simularFGTS(entrada, hoje)
        const { deposito, final, porAno, adesao, proximoSaque } = comparacao
        const textos = textosDoResultado(comparacao, entrada, hoje)
        const formatarModalidade = ({ saldo, sacavel, retido }) => ({
          saldo: asShown(saldo),
          sacavel: asShown(sacavel),
          retido: asShown(retido),
        })
        const formatarLinha = (linha, ano) => ({
          mes: linha.mes,
          ano,
          saque: asShown(linha.saque),
          saldo_aniversario: asShown(linha.saldoAniversario),
          saldo_rescisao: asShown(linha.saldoRescisao),
          multa_ou_indenizacao: asShown(linha.demissao.multa),
        })
        const avisos = [
          textos.depositoNota,
          textos.resumo,
          textos.carencia,
          textos.legenda,
        ]
        if (textos.saque) avisos.push(textos.saque)
        if (serie?.fallback) avisos.push(FGTS_TR_FALLBACK)
        return {
          deposito_mensal: asShown(deposito.fgts),
          indenizacao_mensal: asShown(deposito.indenizacao),
          tr: {
            valor_pct: tr,
            fonte: serie ? (serie.fallback ? 'fallback' : 'bcb') : 'informada',
            ...(serie && !serie.fallback ? { data: serie.data } : {}),
          },
          demissao: {
            mes: final.mes,
            ano: final.ano,
            sacado_antes: asShown(final.sacadoAntes),
            multa_ou_indenizacao: asShown(final.multa),
            rescisao: formatarModalidade(final.rescisao),
            aniversario: formatarModalidade(final.aniversario),
          },
          projecao_anual: porAno.map((linha) =>
            formatarLinha(linha, linha.anoCalendario),
          ),
          ...(adesao ? { adesao: formatarLinha(adesao, adesao.ano) } : {}),
          ...(proximoSaque
            ? {
                proximo_saque: {
                  mes: proximoSaque.mes,
                  ano: proximoSaque.ano,
                  valor: asShown(proximoSaque.valor),
                  aliquota_pct: asShown(proximoSaque.aliquota * 100, 0),
                  adicional: asShown(proximoSaque.adicional),
                  prazo: proximoSaque.prazo,
                },
              }
            : {}),
          avisos,
        }
      },
    }),
  ]
}

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', function () {
    const byId = (id) => document.getElementById(id)
    const form = byId('fgtsForm')
    if (!form) return

    const result = byId('fgtsResults')
    const empty = byId('fgtsEmpty')
    const errorBox = byId('fgtsError')
    const yearSection = byId('anoAnoSection')
    const trInput = byId('tr')
    const hints = {
      saldo: 'saldo-help',
      saldoOutras: 'saldoOutras-help',
      baseRescisoria: 'baseRescisoria-help',
      anos: 'anos-help',
      tr: 'tr-help',
      distribuicao: 'distribuicao-help',
    }

    const setText = (id, text) => {
      byId(id).textContent = text
    }

    function maskMoney(input) {
      // Com sinal negativo o texto fica como está, para a validação ver.
      if (FGTS_SINAL_NEGATIVO.test(input.value)) return
      applyMoneyMask(input, { symbol: false })
    }

    for (const id of ['salario', 'saldo', 'saldoOutras', 'baseRescisoria']) {
      byId(id).addEventListener('input', () => maskMoney(byId(id)))
    }

    if (typeof initSteppers === 'function') initSteppers(form)

    const vinculoSelect = byId('vinculo')
    const avisoDomestico = () => {
      byId('domesticoAviso').hidden = vinculoSelect.value !== 'domestico'
    }
    vinculoSelect.addEventListener('change', avisoDomestico)

    // Mês do aniversário: o mês atual, até a pessoa escolher.
    const hoje = mesDeHoje()
    byId('mesAniversario').value = String(hoje.mes)

    function showError(error) {
      errorBox.textContent = error ? error.mensagem : ''
      errorBox.hidden = !error
      form.querySelectorAll('input').forEach((input) => {
        input.classList.remove('error')
        input.removeAttribute('aria-invalid')
        const hint = hints[input.id]
        if (hint) input.setAttribute('aria-describedby', hint)
        else input.removeAttribute('aria-describedby')
      })
      if (!error) return
      const target = byId(error.campo)
      target.classList.add('error')
      target.setAttribute('aria-invalid', 'true')
      target.setAttribute(
        'aria-describedby',
        [hints[error.campo], 'fgtsError'].filter(Boolean).join(' '),
      )
      // Campo dentro do "Rendimento" recolhido: abre antes do foco.
      const details = target.closest('details')
      if (details) details.open = true
      target.focus()
    }

    function hideResults() {
      result.style.display = 'none'
      yearSection.hidden = true
      empty.hidden = false
    }

    function linhaDaTabela(rotulo, valores) {
      const tr = document.createElement('tr')
      const th = document.createElement('th')
      th.scope = 'row'
      th.textContent = rotulo
      tr.appendChild(th)
      for (const valor of valores) {
        const td = document.createElement('td')
        td.textContent = formatNumber(valor, 2)
        tr.appendChild(td)
      }
      return tr
    }

    function renderYears({ adesao, porAno }) {
      const valores = (linha) => [
        linha.saque,
        linha.saldoAniversario,
        linha.saldoRescisao,
        linha.demissao.multa,
      ]
      const trs = porAno.map((linha) =>
        linhaDaTabela(
          mesCurto({ mes: linha.mes, ano: linha.anoCalendario }),
          valores(linha),
        ),
      )
      // O saque feito na adesão tem linha própria, fora do 1º ano.
      if (adesao) {
        const mes = String(adesao.mes).padStart(2, '0')
        const linha = linhaDaTabela(
          `Adesão, ${mes}/${adesao.ano}`,
          valores(adesao),
        )
        linha.className = 'year-table__adesao'
        trs.unshift(linha)
      }
      byId('anoAnoBody').replaceChildren(...trs)
    }

    function displayResults(comparacao, entrada, { scroll = true } = {}) {
      const textos = textosDoResultado(comparacao, entrada, hoje)
      const { final } = comparacao
      setFitText(byId('deposito'), textos.deposito)
      setText('depositoNota', textos.depositoNota)
      setText('proximoSaque', textos.saque)
      setText('demissaoTitulo', textos.titulo)
      setText('multaRotulo', textos.multa)
      setText('multaNota', textos.multaNota)
      setText('anoAnoLegenda', textos.legenda)
      setText(
        'multaColuna',
        entrada.vinculo === 'domestico' ? 'Indenização' : 'Multa',
      )

      setText('rescisaoSacado', '—')
      setText('aniversarioSacado', formatCurrency(final.sacadoAntes))
      setText('rescisaoSaldo', formatCurrency(final.rescisao.saldo))
      setText('aniversarioSaldo', formatCurrency(final.aniversario.saldo))
      setText('rescisaoMulta', formatCurrency(final.multa))
      setText('aniversarioMulta', formatCurrency(final.multa))
      setText('rescisaoRetido', formatCurrency(final.rescisao.retido))
      setText('aniversarioRetido', formatCurrency(final.aniversario.retido))
      setText('rescisaoSacavel', formatCurrency(final.rescisao.sacavel))
      setText('aniversarioSacavel', formatCurrency(final.aniversario.sacavel))
      setText('resumo', textos.resumo)
      setText('carencia', textos.carencia)
      renderYears(comparacao)

      empty.hidden = true
      result.style.display = 'block'
      yearSection.hidden = false

      if (!scroll) return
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

    // Última entrada calculada, para refazer a conta quando a TR chegar.
    let ultimaEntrada = null

    // TR do Banco Central: só preenche o campo se a pessoa não mexeu nele.
    let trEditada = false
    let trPadrao = trInput.value
    trInput.addEventListener('input', () => {
      trEditada = true
    })
    if (typeof fetchSerieBCB === 'function') {
      const consultaTR = buscarTRFGTS()
      if (typeof registerWebMCPTools === 'function') {
        registerWebMCPTools(fgtsWebMCPTools(hoje, () => consultaTR))
      }
      consultaTR.then((tr) => {
        setText('fgtsTr', `${formatPercent(tr.valor, 4)} a.m.`)
        setText('fgtsTrData', tr.fallback ? 'zero' : tr.data)
        setText(
          'fgtsFonte',
          tr.fallback ? FGTS_TR_FALLBACK : 'Banco Central (SGS, série 7811)',
        )
        trPadrao = formatNumber(tr.valor, 4)
        if (trEditada) return
        trInput.value = trPadrao
        if (result.style.display !== 'block') return
        ultimaEntrada = { ...ultimaEntrada, tr: lerPercentual(trPadrao) }
        displayResults(simularFGTS(ultimaEntrada, hoje), ultimaEntrada, {
          scroll: false,
        })
      })
    }

    form.addEventListener('reset', () => {
      // O reset nativo roda depois deste evento: ajusta em seguida.
      setTimeout(() => {
        byId('mesAniversario').value = String(hoje.mes)
        trInput.value = trPadrao
        trEditada = false
        avisoDomestico()
        showError(null)
        hideResults()
      })
    })

    form.addEventListener('submit', (event) => {
      event.preventDefault()
      const entrada = lerEntrada({
        salario: byId('salario').value,
        vinculo: byId('vinculo').value,
        saldo: byId('saldo').value,
        saldoOutras: byId('saldoOutras').value,
        baseRescisoria: byId('baseRescisoria').value,
        mesAniversario: byId('mesAniversario').value,
        anos: byId('anos').value,
        optante: byId('optante').checked,
        tr: trInput.value,
        distribuicao: byId('distribuicao').value,
      })
      const error = validarEntradaFGTS(entrada)
      showError(error)
      if (error) {
        hideResults()
        return
      }
      ultimaEntrada = entrada
      displayResults(simularFGTS(entrada, hoje), entrada)
    })
  })
}

// Exportar para testes (apenas se estiver em ambiente Node.js)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    lerReais,
    lerPercentual,
    lerEntrada,
    validarEntradaFGTS,
    simularFGTS,
    textosDoResultado,
    fgtsWebMCPTools,
  }
}

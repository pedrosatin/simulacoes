// Correção pela inflação: leva um valor de um mês a outro pelo IPCA, INPC ou
// IGP-M e mede o ganho ou a perda real de um reajuste.
// As séries do Banco Central vêm de js/financeiro.js; moeda, percentual e
// máscara, de js/utils.js.
//
// Convenção de período: os meses são "aaaa-mm". De `inicio` a `fim` contam os
// índices dos meses DEPOIS de `inicio` até `fim`, inclusive. De 01/2025 a
// 01/2026 são 12 índices, de 02/2025 a 01/2026. A Calculadora do Cidadão do
// Banco Central conta os dois meses das pontas: o mesmo resultado sai lá com a
// data inicial um mês depois.

const INDICES = {
  ipca: { nome: 'IPCA', serie: 'IPCA' },
  inpc: { nome: 'INPC', serie: 'INPC' },
  igpm: { nome: 'IGP-M', serie: 'IGPM' },
}

/** Primeiro mês do Real: antes dele o valor não seria em R$. */
const MES_MINIMO = '1994-07'

const VALOR_MAXIMO = 1e12

/** Maior inflação acumulada aceita no campo manual, em %. */
const INFLACAO_MANUAL_MAXIMA = 1e6

const NOMES_DOS_MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/** Meses desde o ano zero: 'aaaa-mm' vira um inteiro que dá para somar. */
function ordinalDoMes(mes) {
  const [ano, numero] = mes.split('-').map(Number)
  return ano * 12 + numero - 1
}

function mesDoOrdinal(ordinal) {
  const ano = Math.floor(ordinal / 12)
  return `${ano}-${String((ordinal % 12) + 1).padStart(2, '0')}`
}

function somarMeses(mes, quantidade) {
  return mesDoOrdinal(ordinalDoMes(mes) + quantidade)
}

/** '2025-02' -> '02/2025'. */
function mesNumerico(mes) {
  return mes.split('-').reverse().join('/')
}

/** '2025-02' -> 'fev/2025'. */
function mesCurto(mes) {
  const [ano, numero] = mes.split('-').map(Number)
  return `${NOMES_DOS_MESES[numero - 1].slice(0, 3).toLowerCase()}/${ano}`
}

/** Mês corrente pelo calendário local. */
function mesDeHoje() {
  return formatDateISOLocal(new Date()).slice(0, 7)
}

/**
 * Itens de fetchSerieBCBPeriodo ({ valor, data: 'dd/mm/aaaa' }) como
 * { variacoes: Map('aaaa-mm' -> % no mês), ultimo: 'aaaa-mm' }.
 */
function montarSerie(itens) {
  const variacoes = new Map(
    itens.map(({ valor, data }) => {
      const [, mes, ano] = data.split('/')
      return [`${ano}-${mes}`, valor]
    }),
  )
  return { variacoes, ultimo: [...variacoes.keys()].sort().at(-1) }
}

/** Série mensal de um índice desde o início do Real. */
const buscarSerie = compartilharConsulta(async (indice) => {
  const hoje = formatDateISOLocal(new Date()).split('-').reverse().join('/')
  const itens = await fetchSerieBCBPeriodo(
    SERIES_BCB[INDICES[indice].serie],
    `01/${mesNumerico(MES_MINIMO)}`,
    hoje,
  )
  return montarSerie(itens)
})

/**
 * Fator acumulado de `inicio` a `fim`: produto de (1 + i/100) dos meses
 * depois de `inicio` até `fim`. Devolve { fator, meses, primeiro, ultimo }.
 * Lança se `fim` não vier depois de `inicio` ou se faltar o índice de algum
 * mês do período: nada é estimado.
 */
function fatorAcumulado(variacoes, inicio, fim) {
  const meses = ordinalDoMes(fim) - ordinalDoMes(inicio)
  if (!(meses >= 1)) {
    throw new Error('O mês final precisa vir depois do inicial.')
  }

  const primeiro = somarMeses(inicio, 1)
  let fator = 1
  for (let n = 0; n < meses; n++) {
    const mes = somarMeses(primeiro, n)
    const variacao = variacoes.get(mes)
    if (variacao === undefined) {
      throw new Error(`Não há índice publicado para ${mesNumerico(mes)}.`)
    }
    fator *= 1 + variacao / 100
  }
  return { fator, meses, primeiro, ultimo: fim }
}

/**
 * Leva `valor` ao fim do período. `inflacao` é fator − 1; `perdaPoder`, quanto
 * o mesmo valor em reais deixou de comprar: 1 − 1/fator (negativa se houve
 * deflação); `poderDeCompra`, quanto o valor nominal de hoje compra em preços
 * do mês inicial: valor / fator.
 */
function corrigirValor(valor, fator) {
  const corrigido = valor * fator
  return {
    corrigido,
    diferenca: corrigido - valor,
    inflacao: fator - 1,
    perdaPoder: 1 - 1 / fator,
    poderDeCompra: valor / fator,
  }
}

/**
 * Reajuste de `antigo` para `novo` contra a inflação do período:
 *   ganho real = (novo / antigo) / fator − 1
 *   reposição  = antigo × fator
 * `situacao` é 'ganho', 'perda' ou 'empate' (o novo é a reposição, no
 * centavo).
 */
function reajusteReal(antigo, novo, fator) {
  const reposicao = antigo * fator
  const ganhoReal = novo / antigo / fator - 1
  const empate = Math.round(novo * 100) === Math.round(reposicao * 100)
  return {
    reposicao,
    diferenca: novo - reposicao,
    nominal: novo / antigo - 1,
    inflacao: fator - 1,
    ganhoReal: empate ? 0 : ganhoReal,
    situacao: empate ? 'empate' : ganhoReal > 0 ? 'ganho' : 'perda',
  }
}

/**
 * Percentual digitado no padrão pt-BR ("4,5", "−1,20", "1.234,5"), ou NaN. O
 * ponto só vale como separador de milhar: "4.5" é recusado em vez de virar 45.
 */
function lerPercentual(texto) {
  const limpo = String(texto ?? '')
    .replace(/[\s%]/g, '')
    .replace('−', '-')
  if (!/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/.test(limpo)) return NaN
  return Number(limpo.replace(/\./g, '').replace(',', '.'))
}

/**
 * Primeiro erro do formulário, { campo, mensagem } com o id do campo, ou null.
 * `ultimo` é o último mês com índice publicado; sem a série, vale o mês de
 * hoje.
 */
function validarEntrada({ modo, valor, valorNovo, inicio, fim, ultimo }) {
  const erro = (campo, mensagem) => ({ campo, mensagem })
  const reajuste = modo === 'reajuste'

  if (valor < 0) return erro('ciValor', 'O valor não pode ser negativo.')
  if (!(valor > 0))
    return erro(
      'ciValor',
      reajuste ? 'Informe o valor antigo.' : 'Informe o valor a corrigir.',
    )
  if (valor > VALOR_MAXIMO)
    return erro('ciValor', 'Use um valor de até R$ 1 trilhão.')
  if (reajuste) {
    if (valorNovo < 0)
      return erro('ciValorNovo', 'O valor não pode ser negativo.')
    if (!(valorNovo > 0)) return erro('ciValorNovo', 'Informe o valor novo.')
    if (valorNovo > VALOR_MAXIMO)
      return erro('ciValorNovo', 'Use um valor de até R$ 1 trilhão.')
  }
  if (inicio < MES_MINIMO)
    return erro('ciInicioMes', 'Comece em 07/1994 ou depois, já em reais.')
  if (ultimo && fim > ultimo)
    return erro(
      'ciFimMes',
      `Há índice até ${mesNumerico(ultimo)}. Escolha um mês final até esse.`,
    )
  if (!ultimo && fim > mesDeHoje())
    return erro('ciFimMes', 'O mês final não pode estar no futuro.')
  if (!(fim > inicio))
    return erro('ciFimMes', 'O mês final precisa vir depois do inicial.')
  return null
}

/** Percentual a partir de uma fração, com sinal de menos tipográfico. */
function percentual(fracao, casas = 2) {
  return formatPercent(fracao * 100, casas).replace('-', '−')
}

/** Reais com sinal explícito: "+ R$ 10,00", "− R$ 10,00". */
function reaisComSinal(valor) {
  if (Math.abs(valor) < 0.005) return formatCurrency(0)
  return `${valor > 0 ? '+' : '−'} ${formatCurrency(Math.abs(valor))}`
}

/** Frase com os meses que entram na conta. */
function textoPeriodo({ primeiro, ultimo, meses }) {
  if (meses === 1) return `Conta o índice de ${mesCurto(ultimo)}.`
  return `Contam os ${formatNumber(meses, 0)} índices de ${mesCurto(primeiro)} a ${mesCurto(ultimo)}.`
}

function periodoDeInflacaoManual({ inicio, fim }, inflacao) {
  return {
    fator: 1 + inflacao / 100,
    meses: ordinalDoMes(fim) - ordinalDoMes(inicio),
  }
}

const AVISO_FALHA_SERIE = 'Não foi possível consultar o Banco Central agora.'

function inflacaoWebMCPTools() {
  const numero = { type: 'number' }
  const texto = { type: 'string' }
  const inteiro = { type: 'integer' }
  const modo = { type: 'string', enum: ['corrigir', 'reajuste'] }
  const reais = { ...numero, exclusiveMinimum: 0, maximum: VALOR_MAXIMO }
  const mes = { ...texto, pattern: '^\\d{4}-(0[1-9]|1[0-2])$' }
  const campos = {
    indice: { ...texto, enum: Object.keys(INDICES) },
    inicio: {
      ...mes,
      description: 'Mês inicial em AAAA-MM, a partir de 1994-07.',
    },
    fim: {
      ...mes,
      description:
        'Mês final em AAAA-MM, posterior ao inicial e até o último mês publicado ou, com inflação informada, até o mês atual.',
    },
    valor: { ...reais, description: 'Valor original em reais.' },
    inflacao_acumulada_pct: {
      ...numero,
      exclusiveMinimum: -100,
      maximum: INFLACAO_MANUAL_MAXIMA,
      description:
        'Inflação acumulada em % para o período completo. Informe o percentual para evitar a consulta ao Banco Central.',
    },
  }
  const obrigatorios = ['modo', 'indice', 'inicio', 'fim', 'valor']
  const resultado = {
    modo,
    inicio: mes,
    fim: mes,
    meses: inteiro,
    fator: numero,
    inflacao_acumulada_pct: numero,
    serie: toolObjectSchema(
      {
        fonte: { ...texto, enum: ['informada', 'bcb'] },
        indice: campos.indice,
        primeiro_mes: mes,
        ultimo_mes: mes,
        variacao_ultimo_mes_pct: numero,
      },
      ['fonte'],
    ),
    periodo: texto,
    valor_original: numero,
    diferenca: numero,
    valor_corrigido: numero,
    perda_poder_compra_pct: numero,
    poder_de_compra: numero,
    valor_novo: numero,
    reposicao: numero,
    reajuste_nominal_pct: numero,
    ganho_real_pct: numero,
    situacao: { ...texto, enum: ['ganho', 'perda', 'empate'] },
  }

  return [
    defineWebMCPTool({
      name: 'calcular_correcao_inflacao',
      title: 'Corrigir valor pela inflação ou medir reajuste real',
      description:
        'Corrige um valor em reais ou mede o ganho real de um reajuste pelo IPCA, INPC ou IGP-M. Informe a inflação acumulada em percentual para evitar a consulta ao Banco Central.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        ...toolObjectSchema(
          { modo, ...campos, valor_novo: reais },
          obrigatorios,
        ),
        oneOf: [
          toolObjectSchema(
            { modo: { ...modo, enum: ['corrigir'] }, ...campos },
            obrigatorios,
          ),
          toolObjectSchema(
            {
              modo: { ...modo, enum: ['reajuste'] },
              ...campos,
              valor_novo: reais,
            },
            [...obrigatorios, 'valor_novo'],
          ),
        ],
      },
      outputSchema: toolObjectSchema(resultado, [
        'modo',
        'inicio',
        'fim',
        'meses',
        'fator',
        'inflacao_acumulada_pct',
        'serie',
        'periodo',
        'valor_original',
        'diferenca',
      ]),
      async execute(input) {
        const dados = { ...input, valorNovo: input.valor_novo }
        const erro = validarEntrada(dados)
        if (erro) throw new RangeError(erro.mensagem)

        const manual = input.inflacao_acumulada_pct
        let periodo
        let serie
        let nota
        if (manual !== undefined) {
          periodo = periodoDeInflacaoManual(dados, manual)
          serie = { fonte: 'informada' }
          nota = textoInflacaoManual(dados)
        } else {
          let historico
          try {
            historico = await buscarSerie(input.indice)
          } catch (error) {
            throw new Error(
              `${AVISO_FALHA_SERIE} Informe a inflação acumulada para o período.`,
              { cause: error },
            )
          }
          const erroSerie = validarEntrada({
            ...dados,
            ultimo: historico.ultimo,
          })
          if (erroSerie) throw new RangeError(erroSerie.mensagem)
          periodo = fatorAcumulado(historico.variacoes, dados.inicio, dados.fim)
          serie = {
            fonte: 'bcb',
            indice: input.indice,
            primeiro_mes: periodo.primeiro,
            ultimo_mes: periodo.ultimo,
            variacao_ultimo_mes_pct: historico.variacoes.get(periodo.ultimo),
          }
          nota = textoPeriodo(periodo)
        }

        const comum = {
          modo: dados.modo,
          inicio: dados.inicio,
          fim: dados.fim,
          meses: periodo.meses,
          fator: asShown(periodo.fator, CASAS_FATOR_INFLACAO),
          inflacao_acumulada_pct: asShown((periodo.fator - 1) * 100),
          serie,
          periodo: nota,
          valor_original: asShown(dados.valor),
        }
        if (dados.modo === 'reajuste') {
          const r = reajusteReal(dados.valor, dados.valorNovo, periodo.fator)
          if (
            !Number.isFinite(r.nominal * 100) ||
            !Number.isFinite(r.ganhoReal * 100)
          ) {
            throw new RangeError(
              'O reajuste percentual está fora do intervalo calculado.',
            )
          }
          return {
            ...comum,
            valor_novo: asShown(dados.valorNovo),
            reposicao: asShown(r.reposicao),
            diferenca: asShown(r.diferenca),
            reajuste_nominal_pct: asShown(r.nominal * 100),
            ganho_real_pct: asShown(r.ganhoReal * 100),
            situacao: r.situacao,
          }
        }
        const r = corrigirValor(dados.valor, periodo.fator)
        return {
          ...comum,
          valor_corrigido: asShown(r.corrigido),
          diferenca: asShown(r.diferenca),
          perda_poder_compra_pct: asShown(r.perdaPoder * 100),
          poder_de_compra: asShown(r.poderDeCompra),
        }
      },
    }),
  ]
}

const CASAS_FATOR_INFLACAO = 7

function textoInflacaoManual(dados) {
  return `Inflação informada por você para o período de ${mesNumerico(dados.inicio)} a ${mesNumerico(dados.fim)}, sem consulta ao Banco Central.`
}

// --- Página --------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
  const byId = (id) => document.getElementById(id)
  const form = byId('inflacaoForm')
  if (!form) return

  const results = byId('ciResults')
  const emptyState = byId('ciEmpty')
  const errorBox = byId('ciError')
  const retryButton = byId('ciRetry')
  const manualBox = byId('ciManualBox')
  const manualInput = byId('ciManual')
  const indiceSelect = byId('ciIndice')
  const modoButtons = document.querySelectorAll('[data-modo]')
  const datas = {
    inicio: { mes: byId('ciInicioMes'), ano: byId('ciInicioAno') },
    fim: { mes: byId('ciFimMes'), ano: byId('ciFimAno') },
  }

  let modo = 'corrigir'
  // Datas que a pessoa não escolheu seguem o último mês do índice.
  const escolhida = { inicio: false, fim: false }
  // Série carregada do índice selecionado, ou null enquanto não houver.
  let serie = null
  // Cada consulta ou cálculo ganha um número; resposta atrasada é ignorada.
  let pedido = 0
  let campoComErro = null

  const setText = (id, text) => {
    byId(id).textContent = text
  }

  // --- Datas ---------------------------------------------------------------

  const lerData = ({ mes, ano }) =>
    `${ano.value}-${String(mes.value).padStart(2, '0')}`

  function escreverData(data, valor) {
    const [ano, mes] = valor.split('-')
    data.ano.value = ano
    data.mes.value = String(Number(mes))
  }

  /** Desabilita os meses sem índice: antes do Real e depois de `limite`. */
  function limitarMeses(data, limite) {
    for (const option of data.mes.options) {
      const mes = `${data.ano.value}-${option.value.padStart(2, '0')}`
      option.disabled = mes < MES_MINIMO || mes > limite
    }
  }

  function preencherAnos(data, limite) {
    const atual = data.ano.value
    const primeiro = Number(MES_MINIMO.slice(0, 4))
    const ultimo = Number(limite.slice(0, 4))
    data.ano.replaceChildren(
      ...Array.from({ length: ultimo - primeiro + 1 }, (_, i) => {
        const ano = String(ultimo - i)
        return new Option(ano, ano)
      }),
    )
    data.ano.value = atual && Number(atual) <= ultimo ? atual : String(ultimo)
  }

  /**
   * Ajusta as duas datas ao último mês com índice (ou ao mês de hoje, sem
   * série) e avisa na dica se uma data escolhida precisou recuar.
   */
  function ajustarDatas() {
    const limite = serie?.ultimo ?? mesDeHoje()
    const anterior = {
      inicio: datas.inicio.ano.value && lerData(datas.inicio),
      fim: datas.fim.ano.value && lerData(datas.fim),
    }
    let recuou = false

    const aplicar = (nome, padrao) => {
      let mes = escolhida[nome] && anterior[nome] ? anterior[nome] : padrao
      if (mes > limite) {
        mes = limite
        recuou = true
      }
      if (mes < MES_MINIMO) mes = MES_MINIMO
      preencherAnos(datas[nome], limite)
      escreverData(datas[nome], mes)
      limitarMeses(datas[nome], limite)
      return mes
    }

    const fim = aplicar('fim', limite)
    // O mês inicial padrão fica 12 meses antes do final, mesmo escolhido.
    aplicar('inicio', somarMeses(fim, -12))
    escreverDicaDoFim(recuou)
  }

  /** Dica sob o mês final: até onde vai o índice e se a data recuou. */
  function escreverDicaDoFim(recuou) {
    if (!serie) {
      setText('ciFimHint', 'Sem a série, confira o mês final.')
      return
    }
    const { nome } = INDICES[indiceSelect.value]
    const ate = mesNumerico(serie.ultimo)
    setText(
      'ciFimHint',
      recuou
        ? `Ajustado: o ${nome} tem índice até ${ate}.`
        : `${nome}: índice até ${ate}.`,
    )
  }

  function iniciarDatas() {
    for (const data of Object.values(datas)) {
      data.mes.replaceChildren(
        ...NOMES_DOS_MESES.map((nome, i) => new Option(nome, String(i + 1))),
      )
      data.ano.replaceChildren()
    }
    ajustarDatas()
  }

  // --- Erros e estados -----------------------------------------------------

  /** Mostra `erro` ({ campo, mensagem }) e marca o campo; null limpa. */
  function mostrarErro(erro) {
    if (campoComErro) {
      campoComErro.classList.remove('error')
      campoComErro.removeAttribute('aria-invalid')
      campoComErro = null
    }
    errorBox.textContent = erro ? erro.mensagem : ''
    errorBox.hidden = !erro
    if (!erro) retryButton.hidden = true
    if (!erro?.campo) return
    campoComErro = byId(erro.campo)
    campoComErro.classList.add('error')
    campoComErro.setAttribute('aria-invalid', 'true')
  }

  function esconderResultado() {
    results.style.display = 'none'
    emptyState.hidden = false
  }

  const resultadoVisivel = () => results.style.display === 'block'

  function mostrarFalha() {
    manualBox.hidden = false
    mostrarErro({
      mensagem:
        'Não foi possível consultar o Banco Central agora. Tente de novo em instantes ou informe a inflação acumulada do período.',
    })
    retryButton.hidden = false
  }

  // --- Série ---------------------------------------------------------------

  /**
   * Carrega a série do índice selecionado e atualiza a linha de meta e as
   * datas. Devolve false se outro pedido tomou o lugar deste.
   */
  async function carregarSerie() {
    const meu = ++pedido
    const indice = indiceSelect.value
    const { nome } = INDICES[indice]
    serie = null
    setText('ciMeta', `Consultando o ${nome} no Banco Central...`)
    form.setAttribute('aria-busy', 'true')

    let nova = null
    try {
      nova = await buscarSerie(indice)
    } catch {
      // O aviso já saiu no console; a página mostra a falha abaixo.
    }
    if (meu !== pedido) return false

    form.removeAttribute('aria-busy')
    serie = nova
    ajustarDatas()
    if (!serie) {
      setText('ciMeta', AVISO_FALHA_SERIE)
      return true
    }

    const ultima = percentual(serie.variacoes.get(serie.ultimo) / 100)
    setText(
      'ciMeta',
      `${nome}: índice até ${mesNumerico(serie.ultimo)} (${ultima} no mês) · Banco Central (SGS ${SERIES_BCB[INDICES[indice].serie]})`,
    )
    manualBox.hidden = true
    if (!retryButton.hidden) mostrarErro(null)
    return true
  }

  // --- Cálculo -------------------------------------------------------------

  function lerValor(id) {
    const texto = byId(id).value
    const numero = parseLocaleNumber(texto.replace('−', '-'))
    return /[-−]/.test(texto) ? -Math.abs(numero) : numero
  }

  function lerFormulario() {
    return {
      modo,
      indice: indiceSelect.value,
      valor: lerValor('ciValor'),
      valorNovo: lerValor('ciValorNovo'),
      inicio: lerData(datas.inicio),
      fim: lerData(datas.fim),
      ultimo: serie?.ultimo,
    }
  }

  function linha(titulo, valor, nota) {
    const tr = document.createElement('tr')
    const th = document.createElement('th')
    th.scope = 'row'
    th.textContent = titulo
    if (nota) {
      const span = document.createElement('span')
      span.className = 'ledger__note'
      span.textContent = nota
      th.append(span)
    }
    const td = document.createElement('td')
    td.textContent = valor
    tr.append(th, td)
    return tr
  }

  const formatFator = (fator) => formatNumber(fator, CASAS_FATOR_INFLACAO)

  function exibirCorrecao(dados, periodo, nome) {
    const r = corrigirValor(dados.valor, periodo.fator)
    const inicio = mesNumerico(dados.inicio)
    const fim = mesNumerico(dados.fim)
    const deflacao = r.inflacao < 0

    setText(
      'ciResultTitle',
      `${formatCurrency(dados.valor)} de ${inicio} equivalem, em ${fim}, a`,
    )
    setFitText(byId('ciFigure'), formatCurrency(r.corrigido))
    setText(
      'ciContext',
      `${nome} acumulado de ${percentual(r.inflacao)} em ${pluralize(periodo.meses, 'mês', 'meses')}.`,
    )
    byId('ciLinhas').replaceChildren(
      linha('Valor em ' + inicio, formatCurrency(dados.valor)),
      linha('Fator acumulado', formatFator(periodo.fator)),
      linha('Inflação do período', percentual(r.inflacao)),
      linha(
        deflacao ? 'Ganho de poder de compra' : 'Perda de poder de compra',
        percentual(Math.abs(r.perdaPoder)),
        `${formatCurrency(dados.valor)} em ${fim} compram o que ${formatCurrency(r.poderDeCompra)} compravam em ${inicio}.`,
      ),
    )
    setText('ciTotalLabel', 'Valor corrigido')
    setText('ciTotal', formatCurrency(r.corrigido))
    setText('ciTotalNota', `${reaisComSinal(r.diferenca)} sobre o original`)
  }

  function exibirReajuste(dados, periodo, nome) {
    const r = reajusteReal(dados.valor, dados.valorNovo, periodo.fator)
    const inicio = mesNumerico(dados.inicio)
    const fim = mesNumerico(dados.fim)
    const titulos = {
      ganho: 'Ganho real',
      perda: 'Perda real',
      empate: 'Empate com a inflação',
    }
    const frases = {
      ganho: `O valor novo supera a reposição em ${formatCurrency(r.diferenca)}.`,
      perda: `Faltam ${formatCurrency(-r.diferenca)} para o valor novo repor a inflação.`,
      empate: 'O valor novo repõe exatamente a inflação.',
    }

    setText('ciResultTitle', `${titulos[r.situacao]} de ${inicio} a ${fim}`)
    setFitText(byId('ciFigure'), percentual(Math.abs(r.ganhoReal)))
    setText('ciContext', frases[r.situacao])
    byId('ciLinhas').replaceChildren(
      linha('Valor antigo', formatCurrency(dados.valor), inicio),
      linha('Valor novo', formatCurrency(dados.valorNovo), fim),
      linha('Reajuste nominal', percentual(r.nominal)),
      linha(
        'Inflação do período',
        percentual(r.inflacao),
        `${nome}, fator ${formatFator(periodo.fator)}`,
      ),
      linha('Ganho ou perda real', percentual(r.ganhoReal)),
    )
    setText('ciTotalLabel', 'Valor que repõe a inflação')
    setText('ciTotal', formatCurrency(r.reposicao))
    setText('ciTotalNota', `valor novo: ${reaisComSinal(r.diferenca)}`)
  }

  function exibir(dados, periodo, manual) {
    const nome = manual ? 'Índice' : INDICES[dados.indice].nome
    if (dados.modo === 'reajuste') exibirReajuste(dados, periodo, nome)
    else exibirCorrecao(dados, periodo, nome)

    setText(
      'ciPeriodo',
      manual ? textoInflacaoManual(dados) : textoPeriodo(periodo),
    )
    emptyState.hidden = true
    results.style.display = 'block'
  }

  /** Período a partir do percentual digitado, quando não há série. */
  function periodoManual(dados) {
    const texto = manualInput.value.trim()
    if (!texto) return null
    const inflacao = lerPercentual(texto)
    if (!(inflacao > -100 && inflacao <= INFLACAO_MANUAL_MAXIMA)) {
      mostrarErro({
        campo: 'ciManual',
        mensagem:
          'Informe a inflação acumulada em %, com vírgula nos decimais, como 4,50.',
      })
      return undefined
    }
    return periodoDeInflacaoManual(dados, inflacao)
  }

  function rolarAteResultado() {
    // Em uma coluna o resultado fica abaixo do botão: rola até ele.
    if (window.matchMedia?.('(max-width: 959px)').matches === false) return
    const reduce = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches
    results.scrollIntoView({
      behavior: reduce ? 'auto' : 'smooth',
      block: 'start',
    })
  }

  async function calcular({ scroll = true } = {}) {
    const falhar = (erro) => {
      mostrarErro(erro)
      esconderResultado()
      if (scroll && erro.campo) byId(erro.campo).focus()
    }

    // Entradas erradas aparecem na hora, sem esperar o Banco Central.
    const previo = validarEntrada(lerFormulario())
    if (previo) return falhar(previo)

    if (!serie && !(await carregarSerie())) return

    const dados = lerFormulario()
    const erro = validarEntrada(dados)
    if (erro) return falhar(erro)
    mostrarErro(null)

    let periodo
    try {
      if (serie) {
        periodo = fatorAcumulado(serie.variacoes, dados.inicio, dados.fim)
      } else {
        periodo = periodoManual(dados)
        if (periodo === undefined) return esconderResultado()
        if (periodo === null) {
          mostrarFalha()
          return esconderResultado()
        }
      }
    } catch (falha) {
      return falhar({ campo: 'ciFimMes', mensagem: falha.message })
    }

    exibir(dados, periodo, !serie)
    if (scroll) rolarAteResultado()
  }

  // --- Eventos -------------------------------------------------------------

  function trocarModo(novo) {
    modo = novo
    modoButtons.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.modo === modo)),
    )
    const reajuste = modo === 'reajuste'
    byId('ciValorNovoField').hidden = !reajuste
    setText('ciValorLabel', reajuste ? 'Valor antigo' : 'Valor a corrigir')
    setText(
      'ciValorHint',
      reajuste
        ? 'Salário ou aluguel no mês inicial.'
        : 'Em reais do mês inicial.',
    )
    setText(
      'ciInicioLabel',
      reajuste ? 'Mês do valor antigo' : 'Valor em preços de',
    )
    setText(
      'ciFimLabel',
      reajuste ? 'Mês do valor novo' : 'Converter para preços de',
    )
    setText('ciSubmit', reajuste ? 'Comparar' : 'Corrigir')
    mostrarErro(null)
    esconderResultado()
  }

  modoButtons.forEach((button) =>
    button.addEventListener('click', () => trocarModo(button.dataset.modo)),
  )

  // A máscara só lê dígitos e transformaria "-500,00" em 500: o sinal de
  // menos é recusado antes dela.
  for (const id of ['ciValor', 'ciValorNovo']) {
    const input = byId(id)
    input.addEventListener('input', () => {
      if (/[-−]/.test(input.value)) {
        mostrarErro({ campo: id, mensagem: 'O valor não pode ser negativo.' })
        esconderResultado()
        return
      }
      if (campoComErro === input) mostrarErro(null)
      applyMoneyMask(input, { symbol: false })
    })
  }

  for (const [nome, data] of Object.entries(datas)) {
    for (const select of [data.mes, data.ano]) {
      select.addEventListener('change', () => {
        escolhida[nome] = true
        ajustarDatas()
        if (resultadoVisivel()) calcular({ scroll: false })
      })
    }
  }

  indiceSelect.addEventListener('change', async () => {
    const refazer = resultadoVisivel()
    mostrarErro(null)
    esconderResultado()
    if ((await carregarSerie()) && refazer) calcular({ scroll: false })
  })

  retryButton.addEventListener('click', async () => {
    mostrarErro(null)
    if (!(await carregarSerie())) return
    if (!serie) mostrarFalha()
  })

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    calcular()
  })

  form.addEventListener('reset', (event) => {
    event.preventDefault()
    byId('ciValor').value = ''
    byId('ciValorNovo').value = ''
    manualInput.value = ''
    escolhida.inicio = false
    escolhida.fim = false
    mostrarErro(null)
    esconderResultado()
    if (indiceSelect.value !== 'ipca') {
      indiceSelect.value = 'ipca'
      carregarSerie()
    } else {
      ajustarDatas()
    }
  })

  if (typeof registerWebMCPTools === 'function') {
    registerWebMCPTools(inflacaoWebMCPTools())
  }
  iniciarDatas()
  trocarModo('corrigir')
  carregarSerie()
})

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    INDICES,
    MES_MINIMO,
    somarMeses,
    montarSerie,
    buscarSerie,
    fatorAcumulado,
    corrigirValor,
    inflacaoWebMCPTools,
    reajusteReal,
    lerPercentual,
    validarEntrada,
    textoPeriodo,
  }
}

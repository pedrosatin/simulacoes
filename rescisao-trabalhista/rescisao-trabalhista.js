/**
 * Calculadora de Rescisão Trabalhista
 *
 * Os dias de férias por faltas (CLT, art. 130) vêm de js/folha.js.
 *
 * Este arquivo contém toda a lógica para calcular verbas rescisórias
 * considerando diferentes tipos de rescisão e particularidades trabalhistas.
 *
 * Funcionalidades:
 * - Cálculo de saldo de salário
 * - Aviso prévio (trabalhado ou indenizado)
 * - 13º salário proporcional
 * - Férias vencidas e proporcionais + 1/3
 * - Multa do FGTS (40%, 20% ou sem multa)
 * - Validação de datas e valores
 * - Formatação monetária brasileira
 */

// Constantes para cálculos trabalhistas
const CONSTANTS = {
  DIAS_MES: 30,
  ADICIONAL_FERIAS: 1 / 3, // 1/3 constitucional
  AVISO_PREVIO_BASE: 30, // 30 dias base
  AVISO_PREVIO_ADICIONAL: 3, // 3 dias por ano trabalhado
  AVISO_PREVIO_MAXIMO: 90, // Lei 12.506/2011, art. 1º, parágrafo único
  MULTA_FGTS_DEMISSAO: 0.4, // 40%
  MULTA_FGTS_ACORDO: 0.2, // 20%
}

// Inicialização da aplicação
document.addEventListener('DOMContentLoaded', function () {
  initializeCalculator()
  setupEventListeners()
  document.getElementById('currentDate').textContent =
    'Tabelas desde ' + VIGENCIA_FOLHA
  if (typeof registerWebMCPTools === 'function') {
    registerWebMCPTools(rescisionWebMCPTools())
  }
})

/**
 * Inicializa a calculadora definindo valores padrão
 */
function initializeCalculator() {
  document.getElementById('dataRescisao').value = ''
  document.getElementById('dataAdmissao').value = ''
  setDefaultDates()
  syncFeriasDobraUI()
}

/**
 * Configura os event listeners para os elementos da interface
 */
function setupEventListeners() {
  // Máscara monetária para campos de valor. O "R$" fica fora do campo,
  // então a máscara escreve só o número.
  const salarioInput = document.getElementById('salario')
  const fgtsInput = document.getElementById('saldoFGTS')

  salarioInput.addEventListener('input', function (e) {
    applyMoneyMask(e.target, { symbol: false })
  })

  fgtsInput.addEventListener('input', function (e) {
    applyMoneyMask(e.target, { symbol: false })
  })

  // Listener para mudança no tipo de rescisão
  const tipoRescisaoSelect = document.getElementById('tipoRescisao')
  tipoRescisaoSelect.addEventListener('change', function () {
    updateFormBasedOnRescisionType()
  })

  // Listener para cálculo automático quando campos importantes mudam
  const formInputs = [
    'salario',
    'dataAdmissao',
    'dataRescisao',
    'tipoRescisao',
    'diasAviso',
    'feriasVencidas',
    'faltas',
    'saqueAniversario',
    'saldoFGTS',
  ]

  formInputs.forEach((id) => {
    const element = document.getElementById(id)
    if (element) {
      element.addEventListener('change', function () {
        if (validateBasicInputs()) {
          calculateRescision()
        }
      })
    }
  })

  const feriasVencidasInput = document.getElementById('feriasVencidas')
  if (feriasVencidasInput) {
    feriasVencidasInput.addEventListener('input', syncFeriasDobraUI)
  }

  const feriasDobraLista = document.getElementById('feriasDobraLista')
  if (feriasDobraLista) {
    feriasDobraLista.addEventListener('change', function () {
      if (validateBasicInputs()) {
        calculateRescision()
      }
    })
  }

  // "Calcular" envia o formulário; Enter num campo faz o mesmo
  const form = document.getElementById('rescisaoForm')
  form.addEventListener('submit', function (e) {
    e.preventDefault()
    calculateRescision()
  })

  // "Limpar" volta o formulário e o resultado ao estado inicial. As datas
  // padrão voltam depois que o navegador termina o reset.
  form.addEventListener('reset', function () {
    setTimeout(() => {
      document.getElementById('dataRescisao').value = ''
      document.getElementById('dataAdmissao').value = ''
      setDefaultDates()
      syncFeriasDobraUI()
      updateFormBasedOnRescisionType({ recalculate: false })
    })
    document.getElementById('resultado').style.display = 'none'
    const emptyState = document.getElementById('resultadoEmpty')
    if (emptyState) emptyState.hidden = false
  })

  // Validação de datas em tempo real
  const dataAdmissaoInput = document.getElementById('dataAdmissao')
  const dataRescisaoInput = document.getElementById('dataRescisao')

  dataAdmissaoInput.addEventListener('change', validateDates)
  dataRescisaoInput.addEventListener('change', validateDates)
}

/**
 * Atualiza a interface baseada no tipo de rescisão selecionado
 */
function updateFormBasedOnRescisionType({ recalculate = true } = {}) {
  const tipoRescisao = document.getElementById('tipoRescisao').value

  // Reseta campo de aviso prévio
  const diasAvisoInput = document.getElementById('diasAviso')

  switch (tipoRescisao) {
    case 'demissao-justa-causa':
      // Em demissão por justa causa, não há aviso prévio
      diasAvisoInput.value = '0'
      diasAvisoInput.disabled = true
      break
    case 'acordo':
      // Em acordo, aviso prévio é reduzido pela metade
      diasAvisoInput.disabled = false
      break
    default:
      diasAvisoInput.disabled = false
      break
  }

  // Recalcula automaticamente se campos básicos estão preenchidos
  if (recalculate && validateBasicInputs()) {
    calculateRescision()
  }
}

/** Mensagem de validação das datas pelo calendário local. */
function rescisionDateWarning(dataAdmissao, dataRescisao) {
  if (isNaN(dataAdmissao.getTime()) || isNaN(dataRescisao.getTime())) {
    return 'Por favor, informe datas válidas para admissão e rescisão.'
  }

  if (dataAdmissao >= dataRescisao) {
    return 'Data de rescisão deve ser posterior à data de admissão'
  }

  const today = new Date()
  const maxFutureDate = new Date(today)
  maxFutureDate.setFullYear(today.getFullYear() + 1)
  return dataRescisao > maxFutureDate
    ? 'Data de rescisão não pode ser superior a 1 ano da data atual'
    : ''
}

function validateDates() {
  const admissaoInput = document.getElementById('dataAdmissao')
  const rescisaoInput = document.getElementById('dataRescisao')
  const warning = rescisionDateWarning(
    parseISODateLocal(admissaoInput?.value),
    parseISODateLocal(rescisaoInput?.value),
  )
  if (warning) alert(warning)
  return !warning
}

function rescisionSalaryWarning(salario, dataRescisao) {
  const minimo = salarioMinimo(dataRescisao.getFullYear())
  return salario < minimo
    ? `O salário informado (${formatMoney(salario)}) está abaixo do salário mínimo (${formatMoney(minimo)}).`
    : ''
}

/**
 * Valida se os campos básicos estão preenchidos
 */
function validateBasicInputs() {
  const salario = parseMoneyToFloat(document.getElementById('salario').value)
  const dataAdmissao = document.getElementById('dataAdmissao').value
  const dataRescisao = document.getElementById('dataRescisao').value

  return salario > 0 && dataAdmissao && dataRescisao
}

/**
 * Função principal de cálculo da rescisão
 */
function calculateRescision() {
  try {
    if (
      Number.isNaN(
        parseMoneyToFloat(document.getElementById('salario').value),
      ) ||
      Number.isNaN(
        parseMoneyToFloat(document.getElementById('saldoFGTS')?.value),
      )
    ) {
      alert(PRECISION_ERROR_MESSAGE)
      return
    }

    // Validações iniciais
    if (!validateBasicInputs()) {
      alert('Por favor, preencha todos os campos obrigatórios')
      return
    }

    if (!validateDates()) {
      return
    }

    // Coleta dados do formulário
    const dados = collectFormData()

    const warning = rescisionSalaryWarning(dados.salario, dados.dataRescisao)
    if (warning && !confirm(`${warning} Deseja continuar?`)) return

    // Calcula período trabalhado
    const periodoTrabalhado = calculateWorkPeriod(
      dados.dataAdmissao,
      dados.dataRescisao,
    )

    // Calcula cada verba rescisória
    const verbas = calculateRescisionBenefits(dados, periodoTrabalhado)

    // Exibe resultados
    displayResults(verbas, periodoTrabalhado, dados)
  } catch (error) {
    console.error('Erro ao calcular rescisão:', error)
    alert('Erro ao calcular a rescisão. Verifique os dados informados.')
  }
}

function countFeriasForaDoPrazo() {
  const lista = document.getElementById('feriasDobraLista')
  if (!lista) return 0
  return lista.querySelectorAll('input[type="checkbox"]:checked').length
}

// Frações (ex.: 1,5) não ganham caixa: só períodos cheios entram em dobro.
function syncFeriasDobraUI() {
  const input = document.getElementById('feriasVencidas')
  const field = document.getElementById('feriasDobraField')
  const lista = document.getElementById('feriasDobraLista')
  if (!input || !field || !lista) return

  const informados = Math.max(0, parseFloat(input.value) || 0)
  const inteiros = Math.min(24, Math.floor(informados))
  const marcados = new Set(
    [...lista.querySelectorAll('input[type="checkbox"]:checked')].map(
      (el) => el.value,
    ),
  )
  lista.replaceChildren()
  field.hidden = inteiros < 1
  for (let i = 1; i <= inteiros; i++) {
    const id = `feriasDobra${i}`
    const label = document.createElement('label')
    label.className = 'checkbox'
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.id = id
    box.value = String(i)
    box.checked = marcados.has(String(i))
    label.appendChild(box)
    label.appendChild(document.createTextNode(` Período ${i}`))
    lista.appendChild(label)
  }
}

/**
 * Coleta dados do formulário
 */
function collectFormData() {
  return {
    salario: parseMoneyToFloat(document.getElementById('salario').value),
    dataAdmissao: parseISODateLocal(
      document.getElementById('dataAdmissao').value,
    ),
    dataRescisao: parseISODateLocal(
      document.getElementById('dataRescisao').value,
    ),
    tipoRescisao: document.getElementById('tipoRescisao').value,
    diasAviso: parseInt(document.getElementById('diasAviso').value) || 0,
    feriasVencidas:
      parseFloat(document.getElementById('feriasVencidas').value) || 0,
    feriasForaDoPrazo: countFeriasForaDoPrazo(),
    faltas: Math.max(
      0,
      parseInt(document.getElementById('faltas')?.value) || 0,
    ),
    saqueAniversario: document.getElementById('saqueAniversario').checked,
    saldoFGTS:
      parseMoneyToFloat(document.getElementById('saldoFGTS').value) || 0,
  }
}

/**
 * Calcula todas as verbas rescisórias
 */
function calculateRescisionBenefits(dados, periodo) {
  const verbas = {
    saldoSalario: 0,
    avisoPrevio: 0,
    decimoTerceiro: 0,
    feriasVencidas: 0,
    feriasProporcionais: 0,
    multaFGTS: 0,
    total: 0,
  }

  // Calcula saldo de salário (dias trabalhados no mês da rescisão)
  verbas.saldoSalario = calculateSalaryBalance(dados)

  // Calcula aviso prévio
  verbas.avisoPrevio = calculatePriorNotice(dados, periodo)

  // Calcula 13º salário
  verbas.decimoTerceiro = calculateThirteenthSalary(dados)

  // Calcula férias vencidas
  verbas.feriasVencidas = calculateVacationDue(dados)

  // Calcula férias proporcionais
  verbas.feriasProporcionais = calculateProportionalVacation(dados)

  // Calcula multa do FGTS
  verbas.multaFGTS = calculateFGTSPenalty(dados)

  // Calcula total
  verbas.total = Object.values(verbas).reduce((sum, valor) => sum + valor, 0)

  return verbas
}

/**
 * Calcula saldo de salário (dias trabalhados no mês da rescisão)
 */
function calculateSalaryBalance(dados) {
  const { dataAdmissao, dataRescisao } = dados
  const ano = dataRescisao.getFullYear()
  const mes = dataRescisao.getMonth()
  const admitidoNoMes =
    dataAdmissao?.getFullYear() === ano && dataAdmissao.getMonth() === mes
  const primeiroDia = admitidoNoMes ? dataAdmissao.getDate() : 1
  const ultimoDiaDoMes = new Date(ano, mes + 1, 0).getDate()

  const dias =
    primeiroDia === 1 && dataRescisao.getDate() === ultimoDiaDoMes
      ? CONSTANTS.DIAS_MES
      : Math.min(dataRescisao.getDate() - primeiroDia + 1, CONSTANTS.DIAS_MES)

  return (dados.salario / CONSTANTS.DIAS_MES) * dias
}

/** Dias de aviso prévio: 30 mais 3 por ano completo, até 90 (Lei 12.506/2011) */
function diasAvisoProporcional(anosCompletos) {
  return Math.min(
    CONSTANTS.AVISO_PREVIO_BASE +
      anosCompletos * CONSTANTS.AVISO_PREVIO_ADICIONAL,
    CONSTANTS.AVISO_PREVIO_MAXIMO,
  )
}

/**
 * Dias de aviso prévio pagos em dinheiro: o aviso proporcional menos os dias
 * trabalhados. No acordo, entra a metade (CLT, art. 484-A, I, a).
 */
function diasAvisoIndenizado(dados, anosCompletos) {
  // No pedido de demissão o aviso é devido pelo empregado (CLT, art. 487, § 2º)
  if (
    dados.tipoRescisao === 'demissao-justa-causa' ||
    dados.tipoRescisao === 'pedido-demissao'
  ) {
    return 0
  }

  const trabalhados = dados.diasAviso || 0

  const dias = Math.max(0, diasAvisoProporcional(anosCompletos) - trabalhados)
  return dados.tipoRescisao === 'acordo' ? dias * 0.5 : dias
}

/**
 * Calcula aviso prévio
 */
function calculatePriorNotice(dados, periodo) {
  return (
    (dados.salario / CONSTANTS.DIAS_MES) *
    diasAvisoIndenizado(dados, periodo.anos)
  )
}

/** Data à meia-noite local; mês e dia fora do intervalo "rolam", como em Date */
function localDate(year, month, day) {
  const date = new Date(2000, 0, 1)
  date.setFullYear(year, month, day)
  return date
}

/** Verdadeiro para um período com datas válidas e em ordem */
function isValidRange(admissao, rescisao) {
  return (
    admissao instanceof Date &&
    !isNaN(admissao.getTime()) &&
    rescisao instanceof Date &&
    !isNaN(rescisao.getTime()) &&
    diffInCalendarDays(admissao, rescisao) >= 0
  )
}

/**
 * Avos do 13º proporcional: 1 por mês do ano civil da rescisão com 15 dias ou
 * mais de contrato, contando as duas pontas, inclusive no mês de admissão
 * (Lei 4.090/1962, art. 1º, § 2º; Decreto 10.854/2021, art. 76, § 2º).
 */
function avosDecimoTerceiro(admissao, rescisao) {
  if (!isValidRange(admissao, rescisao)) return 0

  const ano = rescisao.getFullYear()
  let avos = 0
  for (let mes = 0; mes <= rescisao.getMonth(); mes++) {
    const primeiroDia = localDate(ano, mes, 1)
    const ultimoDia = localDate(ano, mes + 1, 0)
    const inicio =
      diffInCalendarDays(primeiroDia, admissao) > 0 ? admissao : primeiroDia
    const fim =
      diffInCalendarDays(rescisao, ultimoDia) > 0 ? rescisao : ultimoDia

    // Meses anteriores à admissão ficam com contagem zero ou negativa
    if (diffInCalendarDays(inicio, fim) + 1 >= 15) avos++
  }
  return avos
}

/**
 * Dia em que começa o mês de serviço de número `meses` (0 é a admissão). Sem o
 * mesmo dia no mês de destino, vale o dia imediato (Código Civil, art. 132,
 * § 3º). A conta parte sempre da admissão, para o dia não se deslocar depois de
 * um mês curto.
 */
function monthlyAnniversary(admissao, meses) {
  const ano = admissao.getFullYear()
  const mes = admissao.getMonth() + meses
  const date = localDate(ano, mes, admissao.getDate())
  return date.getDate() === admissao.getDate()
    ? date
    : localDate(ano, mes + 1, 1)
}

/** Meses de serviço já fechados quando chega o dia `data` */
function completedServiceMonths(admissao, data) {
  const meses =
    (data.getFullYear() - admissao.getFullYear()) * 12 +
    data.getMonth() -
    admissao.getMonth()
  return diffInCalendarDays(monthlyAnniversary(admissao, meses), data) >= 0
    ? meses
    : meses - 1
}

/** `data` deslocada em `dias` dias de calendário, à meia-noite local */
function addDays(data, dias) {
  return localDate(data.getFullYear(), data.getMonth(), data.getDate() + dias)
}

/**
 * Período trabalhado em anos, meses e dias, contado pelos aniversários
 * mensais da admissão, como os avos de férias, e com o dia da rescisão
 * trabalhado. Os anos completos definem os dias extras do aviso prévio.
 */
function calculateWorkPeriod(dataAdmissao, dataRescisao) {
  if (!isValidRange(dataAdmissao, dataRescisao)) {
    return { anos: 0, meses: 0, dias: 0 }
  }

  const fim = addDays(dataRescisao, 1)
  const meses = completedServiceMonths(dataAdmissao, fim)
  return {
    anos: Math.floor(meses / 12),
    meses: meses % 12,
    dias: diffInCalendarDays(monthlyAnniversary(dataAdmissao, meses), fim),
  }
}

// Saídas com aviso indenizado pelo empregador, que projeta o contrato
const TIPOS_AVISO_PROJETADO = new Set(['demissao-sem-justa-causa', 'acordo'])

/**
 * Dias que o aviso indenizado soma ao tempo de serviço (CLT, art. 487, § 1º):
 * só na demissão sem justa causa e no acordo. No acordo, a projeção acompanha
 * a metade paga, porque o § 1º integra ao tempo de serviço o período cujos
 * salários são pagos. A lei não diz o que fazer com meio dia: a calculadora
 * arredonda para cima, como fazem sistemas de folha, para não tirar um avo.
 * Há quem projete o aviso inteiro no acordo; aqui fica a metade.
 */
function diasProjecaoAviso(dados, anosCompletos) {
  if (!TIPOS_AVISO_PROJETADO.has(dados.tipoRescisao)) return 0
  return Math.ceil(diasAvisoIndenizado(dados, anosCompletos))
}

/**
 * Fim do contrato para 13º e férias: a data da rescisão mais os dias do aviso
 * indenizado (OJ 82 da SDI-1 e Súmula 371 do TST). Os anos que definem o aviso
 * são os completos até a rescisão, sem a projeção.
 */
function projectedExitDate(dados) {
  const { dataAdmissao, dataRescisao } = dados
  if (!isValidRange(dataAdmissao, dataRescisao)) return dataRescisao
  const { anos } = calculateWorkPeriod(dataAdmissao, dataRescisao)
  return addDays(dataRescisao, diasProjecaoAviso(dados, anos))
}

/** Períodos aquisitivos de 12 meses fechados até o fim do dia `data` */
function periodosAquisitivosCompletos(admissao, data) {
  if (!isValidRange(admissao, data)) return 0
  return Math.floor(completedServiceMonths(admissao, addDays(data, 1)) / 12)
}

/**
 * Férias devidas na saída. Um período aquisitivo que fecha no último dia do
 * contrato, ou durante a projeção do aviso, é pago como férias vencidas (CLT,
 * art. 146, caput), e não como 12/12 de proporcionais. As vencidas informadas
 * valem até o número de períodos fechados antes do dia da rescisão, para o
 * mesmo período não ser pago duas vezes.
 *
 * As faltas informadas são do período em curso no dia da rescisão e reduzem as
 * férias dele pela tabela do art. 130: as proporcionais ou, se ele fecha na
 * saída, o período pago como vencido (art. 146, parágrafo único).
 */
function vacationSummary(dados, fim = projectedExitDate(dados)) {
  const { dataAdmissao, dataRescisao } = dados
  const informadas = Math.max(0, dados.feriasVencidas || 0)
  const faltas = Math.max(0, dados.faltas || 0)
  const diasFerias = diasDeFeriasPorFaltas(faltas)
  if (!isValidRange(dataAdmissao, dataRescisao)) {
    return {
      vencidasInformadas: informadas,
      periodosAnteriores: 0,
      vencidasAnteriores: 0,
      periodosFechadosNaSaida: 0,
      avosProporcionais: 0,
      faltas,
      diasFerias,
      salariosVencidas: 0,
      fatorProporcionais: 0,
    }
  }

  const anteriores = periodosAquisitivosCompletos(
    dataAdmissao,
    addDays(dataRescisao, -1),
  )
  const ateOFim = periodosAquisitivosCompletos(dataAdmissao, fim)
  const fechaNoUltimoDia =
    ateOFim > periodosAquisitivosCompletos(dataAdmissao, addDays(fim, -1))

  const vencidasAnteriores = Math.min(informadas, anteriores)
  const fechadosNaSaida = ateOFim - anteriores
  const fatorFaltas = diasFerias / CONSTANTS.DIAS_MES

  return {
    vencidasInformadas: informadas,
    periodosAnteriores: anteriores,
    vencidasAnteriores,
    periodosFechadosNaSaida: fechadosNaSaida,
    avosProporcionais: fechaNoUltimoDia
      ? 0
      : avosFeriasProporcionais(dataAdmissao, fim),
    faltas,
    diasFerias,
    // Vencidas em salários: as faltas reduzem só o período em curso na rescisão
    salariosVencidas:
      vencidasAnteriores +
      (fechadosNaSaida > 0 ? fechadosNaSaida - 1 + fatorFaltas : 0),
    fatorProporcionais: fechadosNaSaida > 0 ? 1 : fatorFaltas,
  }
}

/**
 * Avos das férias proporcionais no período aquisitivo em curso, que começa no
 * último aniversário da admissão: 1 por mês de serviço ou fração superior a 14
 * dias, com o dia da rescisão trabalhado (CLT, art. 146, parágrafo único).
 */
function avosFeriasProporcionais(admissao, rescisao) {
  if (!isValidRange(admissao, rescisao)) return 0

  const inicioPeriodo =
    Math.floor(completedServiceMonths(admissao, rescisao) / 12) * 12
  // O contrato vai até o fim do dia da rescisão
  const fim = addDays(rescisao, 1)
  const mesesFechados = completedServiceMonths(admissao, fim)
  const diasResiduais = diffInCalendarDays(
    monthlyAnniversary(admissao, mesesFechados),
    fim,
  )

  return Math.min(
    12,
    mesesFechados - inicioPeriodo + (diasResiduais > 14 ? 1 : 0),
  )
}

/**
 * Avos de 13º até o fim projetado. Se a projeção do aviso passa de 31/12, o
 * ano da rescisão fecha em dezembro e o ano seguinte conta os próprios meses.
 */
function avosDecimoTerceiroAteOFim(admissao, rescisao, fim) {
  if (!isValidRange(admissao, rescisao) || !isValidRange(rescisao, fim)) {
    return 0
  }
  let avos = 0
  for (let ano = rescisao.getFullYear(); ano <= fim.getFullYear(); ano++) {
    const fimDoAno = ano === fim.getFullYear() ? fim : localDate(ano, 11, 31)
    avos += avosDecimoTerceiro(admissao, fimDoAno)
  }
  return avos
}

/**
 * Calcula 13º salário proporcional
 */
function calculateThirteenthSalary(dados) {
  // Justa causa não tem direito ao 13º proporcional
  if (dados.tipoRescisao === 'demissao-justa-causa') {
    return 0
  }

  const avos = avosDecimoTerceiroAteOFim(
    dados.dataAdmissao,
    dados.dataRescisao,
    projectedExitDate(dados),
  )
  return (dados.salario / 12) * avos
}

/**
 * Aplica o terço constitucional sobre o valor das férias
 */
function applyVacationBonus(valorFerias) {
  const adicionalUmTerco = valorFerias * CONSTANTS.ADICIONAL_FERIAS
  return valorFerias + adicionalUmTerco
}

/** Só períodos anteriores cheios entram em dobro; o que fecha na saída não tem prazo. */
function periodosForaDoPrazo(dados, ferias) {
  const fora = Math.floor(Math.max(0, Number(dados.feriasForaDoPrazo) || 0))
  return Math.min(fora, ferias.vencidasAnteriores)
}

/**
 * Calcula férias vencidas
 */
function calculateVacationDue(dados) {
  // Devidas em qualquer saída, inclusive por justa causa (CLT, art. 146)
  // Art. 137: fora do prazo concessivo (art. 134) paga em dobro; sem marca, simples.
  const ferias = vacationSummary(dados)
  const fora = periodosForaDoPrazo(dados, ferias)
  const salarios = ferias.salariosVencidas + fora
  return applyVacationBonus(dados.salario * salarios)
}

/**
 * Calcula férias proporcionais
 */
function calculateProportionalVacation(dados) {
  // Justa causa não tem direito a férias proporcionais
  if (dados.tipoRescisao === 'demissao-justa-causa') {
    return 0
  }

  const { avosProporcionais, fatorProporcionais } = vacationSummary(dados)
  return applyVacationBonus(
    (dados.salario / 12) * avosProporcionais * fatorProporcionais,
  )
}

/**
 * Calcula multa do FGTS. O percentual depende só do tipo de rescisão: o
 * saque-aniversário muda o que pode ser sacado, não a multa (Lei 8.036/1990,
 * art. 20-D, § 7º).
 */
function calculateFGTSPenalty(dados) {
  // Apenas demissão sem justa causa e acordo têm multa
  if (
    dados.tipoRescisao === 'demissao-justa-causa' ||
    dados.tipoRescisao === 'pedido-demissao'
  ) {
    return 0
  }

  // Se não informou saldo do FGTS, não calcula multa
  if (dados.saldoFGTS === 0) {
    return 0
  }

  let percentualMulta = CONSTANTS.MULTA_FGTS_DEMISSAO // 40% padrão

  // Acordo: 20%
  if (dados.tipoRescisao === 'acordo') {
    percentualMulta = CONSTANTS.MULTA_FGTS_ACORDO
  }

  return dados.saldoFGTS * percentualMulta
}

/**
 * Exibe os resultados na interface
 */
function displayResults(verbas, periodo, dados) {
  mostrarCompetencia(dados.dataRescisao)
  // Mostra seção de resultados
  const resultSection = document.getElementById('resultado')
  const emptyState = document.getElementById('resultadoEmpty')
  if (emptyState) emptyState.hidden = true
  resultSection.style.display = 'block'

  // Atualiza valores
  setFitText(document.getElementById('valorTotal'), formatMoney(verbas.total))
  const ledgerTotal = document.getElementById('ledgerTotal')
  if (ledgerTotal) ledgerTotal.textContent = formatMoney(verbas.total)

  // Cada verba no detalhamento; as zeradas ficam em muted (.is-zero)
  const rows = [
    ['saldoSalario', verbas.saldoSalario],
    ['avisoPrevio', verbas.avisoPrevio],
    ['decimoTerceiro', verbas.decimoTerceiro],
    ['feriasVencidasValor', verbas.feriasVencidas],
    ['feriasProporcionais', verbas.feriasProporcionais],
    ['multaFGTS', verbas.multaFGTS],
  ]
  rows.forEach(([id, valor]) => {
    const cell = document.getElementById(id)
    cell.textContent = formatMoney(valor)
    cell.closest('tr')?.classList.toggle('is-zero', valor === 0)
  })

  // Atualiza período trabalhado
  document.getElementById('periodoTrabalhado').textContent =
    formatWorkPeriod(periodo)

  // Atualiza observações específicas do tipo de rescisão
  updateObservations(dados)

  scrollToResult(resultSection)
}

// Vale para demissão sem justa causa e acordo, as saídas que pagam multa
const SAQUE_ANIVERSARIO_NOTE =
  'Saque do FGTS: só a multa (saque-aniversário). O saldo da conta fica retido'

/** Observações do resultado, com o link complementar quando cabível. */
function rescisionObservations(dados) {
  const notes = []
  const addObservation = (text, href) => notes.push({ text, href })

  // Observações gerais
  addObservation('Os valores são brutos, antes dos descontos de INSS e IRRF')
  addObservation('FGTS será depositado na conta vinculada')

  // Observações específicas por tipo
  switch (dados.tipoRescisao) {
    case 'demissao-sem-justa-causa':
      addObservation('Direito ao seguro-desemprego')
      addObservation(
        'Calcular as parcelas do seguro-desemprego',
        '../seguro-desemprego/',
      )
      if (dados.saqueAniversario) {
        addObservation('Multa de 40% do FGTS')
        addObservation(SAQUE_ANIVERSARIO_NOTE)
      } else {
        addObservation('Liberação total do FGTS + multa de 40%')
      }
      break

    case 'demissao-justa-causa':
      addObservation('Sem direito ao seguro-desemprego')
      addObservation('Sem liberação do FGTS')
      addObservation(
        'Direito apenas ao saldo de salário e férias vencidas (se houver)',
      )
      break

    case 'pedido-demissao':
      addObservation('Sem direito ao seguro-desemprego')
      addObservation('Sem multa do FGTS')
      addObservation('FGTS permanece na conta vinculada')
      break

    case 'acordo':
      addObservation('Multa reduzida para 20% do FGTS')
      addObservation(
        dados.saqueAniversario
          ? SAQUE_ANIVERSARIO_NOTE
          : 'Saque de até 80% do FGTS',
      )
      addObservation('Sem direito ao seguro-desemprego')
      addObservation('Aviso prévio reduzido pela metade')
      break
  }

  for (const text of vacationNotes(dados)) addObservation(text)
  return notes
}

function updateObservations(dados) {
  const observacoesList = document.getElementById('observacoes')
  observacoesList.textContent = ''
  for (const { text, href } of rescisionObservations(dados)) {
    const li = document.createElement('li')
    if (href) {
      const link = document.createElement('a')
      link.href = href
      link.textContent = text
      li.appendChild(link)
    } else {
      li.textContent = text
    }
    observacoesList.appendChild(li)
  }
}

/** Data no formato dd/mm/aaaa, pelo calendário local */
function formatDateBR(data) {
  const dia = String(data.getDate()).padStart(2, '0')
  const mes = String(data.getMonth() + 1).padStart(2, '0')
  return `${dia}/${mes}/${data.getFullYear()}`
}

/** Observações da projeção do aviso e das férias consideradas */
function vacationNotes(dados) {
  const notas = []
  const fim = projectedExitDate(dados)
  if (!isValidRange(dados.dataAdmissao, dados.dataRescisao)) return notas

  const diasProjetados = diffInCalendarDays(dados.dataRescisao, fim)
  if (diasProjetados > 0) {
    notas.push(
      `Data projetada pelo aviso: ${formatDateBR(fim)}. Os ${diasProjetados} dias de aviso indenizado contam no 13º e nas férias`,
    )
  }

  const ferias = vacationSummary(dados, fim)
  if (ferias.periodosFechadosNaSaida > 0) {
    notas.push(
      'O período aquisitivo que fecha na saída entra como férias vencidas, não como proporcionais',
    )
  }
  if (ferias.vencidasInformadas > ferias.vencidasAnteriores) {
    notas.push(
      ferias.periodosAnteriores === 0
        ? 'Férias vencidas não consideradas: nenhum período aquisitivo fechou antes do dia da rescisão'
        : `Férias vencidas limitadas a ${pluralize(ferias.periodosAnteriores, 'período', 'períodos')}, os que fecharam antes do dia da rescisão`,
    )
  }

  if (ferias.diasFerias < CONSTANTS.DIAS_MES) {
    const faltas = pluralize(ferias.faltas, 'falta', 'faltas')
    notas.push(
      ferias.diasFerias === 0
        ? `${faltas} no período aquisitivo atual: sem férias desse período (CLT, art. 130)`
        : `${faltas} no período aquisitivo atual: férias de ${ferias.diasFerias} dias, não 30 (CLT, art. 130)`,
    )
  }

  const periodos = ferias.vencidasAnteriores + ferias.periodosFechadosNaSaida
  if (periodos > 0) notas.push(formatVacationDueNote(periodos))
  const fora = periodosForaDoPrazo(dados, ferias)
  if (fora > 0) {
    notas.push(
      fora === 1
        ? '1 período de férias vencidas em dobro (CLT, art. 137): prazo de concessão ultrapassado'
        : `${formatNumber(fora, Number.isInteger(fora) ? 0 : 1)} períodos de férias vencidas em dobro (CLT, art. 137): prazo de concessão ultrapassado`,
    )
  }
  return notas
}

/**
 * Período trabalhado por extenso, com singular e plural certos:
 * "1 ano, 0 meses e 1 dia".
 */
function formatWorkPeriod(periodo) {
  return `${pluralize(periodo.anos, 'ano', 'anos')}, ${pluralize(
    periodo.meses,
    'mês',
    'meses',
  )} e ${pluralize(periodo.dias, 'dia', 'dias')}`
}

/** Observação das férias vencidas: "Considerados 1,5 períodos de férias vencidas". */
function formatVacationDueNote(periodos) {
  const quantidade = formatNumber(periodos, Number.isInteger(periodos) ? 0 : 1)
  return periodos === 1
    ? `Considerado ${quantidade} período de férias vencidas`
    : `Considerados ${quantidade} períodos de férias vencidas`
}

/**
 * Utilitários para formatação e manipulação de dados
 */

// Moeda vem de js/utils.js (window.* no browser, global no Jest via jest.setup.js)
const parseMoneyToFloat = parseLocaleNumber
const formatMoney = formatCurrency

// Define datas padrão nos inputs
function setDefaultDates() {
  const today = new Date()
  const oneYearAgo = new Date(today)
  oneYearAgo.setFullYear(today.getFullYear() - 1)

  const dataRescisaoInput = document.getElementById('dataRescisao')
  const dataAdmissaoInput = document.getElementById('dataAdmissao')

  if (!dataRescisaoInput.value) {
    dataRescisaoInput.value = formatDateISOLocal(today)
  }

  if (!dataAdmissaoInput.value) {
    dataAdmissaoInput.value = formatDateISOLocal(oneYearAgo)
  }
}

function rescisionWebMCPTools() {
  const date = { type: 'string', format: 'date' }
  const money = { type: 'number', description: 'Em reais.' }
  const resultProperties = {
    saldo_salario: money,
    aviso_previo: money,
    decimo_terceiro: money,
    ferias_vencidas: money,
    ferias_proporcionais: money,
    multa_fgts: money,
    total_bruto: money,
    periodo_trabalhado: { type: 'string' },
    observacoes: { type: 'array', items: { type: 'string' } },
  }

  return [
    defineWebMCPTool({
      name: 'calcular_rescisao_trabalhista',
      title: 'Calcular rescisão trabalhista',
      description:
        'Calcula em reais as verbas brutas da rescisão, incluindo aviso prévio, férias, 13º e multa do FGTS. Usa o salário mínimo de 2026 ou 2027 conforme a data de saída para o aviso sobre remuneração.',
      annotations: { readOnlyHint: true },
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['salario_bruto', 'data_admissao', 'data_rescisao'],
        properties: {
          salario_bruto: {
            ...money,
            minimum: 0.01,
            description: 'Último salário mensal antes dos descontos, em reais.',
          },
          data_admissao: {
            ...date,
            description: 'Data de admissão (YYYY-MM-DD).',
          },
          data_rescisao: {
            ...date,
            description:
              'Data da saída (YYYY-MM-DD), posterior à admissão e até um ano após hoje.',
          },
          tipo_rescisao: {
            type: 'string',
            enum: [
              'demissao-sem-justa-causa',
              'demissao-justa-causa',
              'pedido-demissao',
              'acordo',
            ],
            default: 'demissao-sem-justa-causa',
          },
          dias_aviso_trabalhado: {
            type: 'integer',
            minimum: 0,
            maximum: CONSTANTS.AVISO_PREVIO_MAXIMO,
            default: 0,
            description: 'Dias de aviso trabalhado. Use 0 se indenizado.',
          },
          periodos_ferias_vencidas: {
            type: 'number',
            minimum: 0,
            maximum: 24,
            default: 0,
            description:
              'Períodos de 12 meses fechados antes da saída, sem férias tiradas.',
          },
          periodos_ferias_fora_do_prazo: {
            type: 'integer',
            minimum: 0,
            maximum: 24,
            default: 0,
            description:
              'Desses períodos inteiros, quantos já passaram do prazo de 12 meses para concessão (CLT, arts. 134 e 137). Pagos em dobro. Omita ou 0 para o pagamento simples.',
          },
          faltas_injustificadas: {
            type: 'integer',
            minimum: 0,
            maximum: 366,
            default: 0,
            description: 'Faltas no período aquisitivo em curso.',
          },
          saldo_fgts: {
            ...money,
            minimum: 0,
            default: 0,
            description: 'Saldo do FGTS para calcular a multa, em reais.',
          },
          saque_aniversario: { type: 'boolean', default: false },
        },
      },
      outputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['aviso'],
        properties: {
          aviso: { type: 'string' },
          resultado: {
            type: 'object',
            additionalProperties: false,
            required: Object.keys(resultProperties),
            properties: resultProperties,
          },
        },
      },
      execute(input) {
        const dados = {
          salario: asShown(input.salario_bruto),
          dataAdmissao: parseISODateLocal(input.data_admissao),
          dataRescisao: parseISODateLocal(input.data_rescisao),
          tipoRescisao: input.tipo_rescisao ?? 'demissao-sem-justa-causa',
          diasAviso: input.dias_aviso_trabalhado ?? 0,
          feriasVencidas: input.periodos_ferias_vencidas ?? 0,
          feriasForaDoPrazo: input.periodos_ferias_fora_do_prazo ?? 0,
          faltas: input.faltas_injustificadas ?? 0,
          saldoFGTS: asShown(input.saldo_fgts ?? 0),
          saqueAniversario: input.saque_aniversario ?? false,
        }
        const dateWarning = rescisionDateWarning(
          dados.dataAdmissao,
          dados.dataRescisao,
        )
        if (dateWarning) return { aviso: dateWarning }

        const periodo = calculateWorkPeriod(
          dados.dataAdmissao,
          dados.dataRescisao,
        )
        const verbas = calculateRescisionBenefits(dados, periodo)
        if (!Number.isFinite(verbas.total)) {
          return {
            aviso:
              'Erro ao calcular a rescisão. Verifique os dados informados.',
          }
        }

        return {
          aviso: rescisionSalaryWarning(dados.salario, dados.dataRescisao),
          resultado: {
            saldo_salario: asShown(verbas.saldoSalario),
            aviso_previo: asShown(verbas.avisoPrevio),
            decimo_terceiro: asShown(verbas.decimoTerceiro),
            ferias_vencidas: asShown(verbas.feriasVencidas),
            ferias_proporcionais: asShown(verbas.feriasProporcionais),
            multa_fgts: asShown(verbas.multaFGTS),
            total_bruto: asShown(verbas.total),
            periodo_trabalhado: formatWorkPeriod(periodo),
            observacoes: rescisionObservations(dados)
              .filter(({ href }) => !href)
              .map(({ text }) => text),
          },
        }
      },
    }),
  ]
}

// Exportar funções para teste, se estiver em ambiente Node.js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    calculateSalaryBalance,
    calculatePriorNotice,
    calculateFGTSPenalty,
    calculateProportionalVacation,
    calculateVacationDue,
    calculateThirteenthSalary,
    avosDecimoTerceiro,
    avosFeriasProporcionais,
    avosDecimoTerceiroAteOFim,
    diasAvisoIndenizado,
    diasProjecaoAviso,
    projectedExitDate,
    periodosAquisitivosCompletos,
    vacationSummary,
    vacationNotes,
    formatDateBR,
    calculateWorkPeriod,
    calculateRescisionBenefits,
    rescisionWebMCPTools,
    validateDates,
    collectFormData,
    initializeCalculator,
    setDefaultDates,
    syncFeriasDobraUI,
    countFeriasForaDoPrazo,
    formatWorkPeriod,
    formatVacationDueNote,
    updateObservations,
    CONSTANTS,
  }
}

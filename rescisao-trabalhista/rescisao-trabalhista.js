/**
 * Calculadora de Rescisão Trabalhista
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
  MULTA_FGTS_DEMISSAO: 0.4, // 40%
  MULTA_FGTS_ACORDO: 0.2, // 20%
  // Atualizar anualmente conforme decreto do salário mínimo nacional
  SALARIO_MINIMO_VIGENTE: 1621, // Salário mínimo 2026
}

// Inicialização da aplicação
document.addEventListener('DOMContentLoaded', function () {
  initializeCalculator()
  setupEventListeners()
  updateCurrentDate()
  setDefaultDates()
})

/**
 * Inicializa a calculadora definindo valores padrão
 */
function initializeCalculator() {
  // Define data atual para a data de rescisão
  const today = new Date()
  const dataRescisaoInput = document.getElementById('dataRescisao')
  dataRescisaoInput.value = formatDateISOLocal(today)

  // Define data de admissão como 1 ano atrás por padrão
  const oneYearAgo = new Date(today)
  oneYearAgo.setFullYear(today.getFullYear() - 1)
  const dataAdmissaoInput = document.getElementById('dataAdmissao')
  dataAdmissaoInput.value = formatDateISOLocal(oneYearAgo)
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

/**
 * Valida se as datas inseridas são consistentes
 */
function validateDates() {
  const admissaoInput = document.getElementById('dataAdmissao')
  const rescisaoInput = document.getElementById('dataRescisao')
  const dataAdmissao = parseISODateLocal(admissaoInput?.value)
  const dataRescisao = parseISODateLocal(rescisaoInput?.value)

  if (isNaN(dataAdmissao.getTime()) || isNaN(dataRescisao.getTime())) {
    alert('Por favor, informe datas válidas para admissão e rescisão.')
    return false
  }

  if (dataAdmissao >= dataRescisao) {
    alert('Data de rescisão deve ser posterior à data de admissão')
    return false
  }

  // Verifica se a data de rescisão não é muito no futuro
  const today = new Date()
  const maxFutureDate = new Date(today)
  maxFutureDate.setFullYear(today.getFullYear() + 1)

  if (dataRescisao > maxFutureDate) {
    alert('Data de rescisão não pode ser superior a 1 ano da data atual')
    return false
  }

  return true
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

    // Validações adicionais
    if (dados.salario < CONSTANTS.SALARIO_MINIMO_VIGENTE) {
      if (
        !confirm(
          `O salário informado (${formatMoney(
            dados.salario,
          )}) está abaixo do salário mínimo (${formatMoney(
            CONSTANTS.SALARIO_MINIMO_VIGENTE,
          )}). Deseja continuar?`,
        )
      ) {
        return
      }
    }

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
    saqueAniversario: document.getElementById('saqueAniversario').checked,
    saldoFGTS:
      parseMoneyToFloat(document.getElementById('saldoFGTS').value) || 0,
  }
}

/**
 * Calcula os anos completos trabalhados
 */
function calculateCompleteYears(tempDate, dataRescisao) {
  if (
    !(tempDate instanceof Date) ||
    isNaN(tempDate.getTime()) ||
    !(dataRescisao instanceof Date) ||
    isNaN(dataRescisao.getTime())
  ) {
    return 0
  }
  let anos = 0
  const maxYears = 120
  while (anos < maxYears) {
    const nextYear = new Date(tempDate)
    nextYear.setFullYear(tempDate.getFullYear() + 1)

    if (diffInCalendarDays(dataRescisao, nextYear) > 0) break

    anos++
    tempDate.setTime(nextYear.getTime())
  }
  return anos
}

/**
 * Calcula os meses completos trabalhados
 */
function calculateCompleteMonths(tempDate, dataRescisao) {
  if (
    !(tempDate instanceof Date) ||
    isNaN(tempDate.getTime()) ||
    !(dataRescisao instanceof Date) ||
    isNaN(dataRescisao.getTime())
  ) {
    return 0
  }
  let meses = 0
  const maxMonths = 1440
  while (meses < maxMonths) {
    const nextMonth = new Date(tempDate)
    nextMonth.setMonth(tempDate.getMonth() + 1)

    if (diffInCalendarDays(dataRescisao, nextMonth) > 0) break

    meses++
    tempDate.setTime(nextMonth.getTime())
  }
  return meses
}

/**
 * Calcula os dias restantes trabalhados
 */
function calculateRemainingDays(tempDate, dataRescisao) {
  if (
    !(tempDate instanceof Date) ||
    isNaN(tempDate.getTime()) ||
    !(dataRescisao instanceof Date) ||
    isNaN(dataRescisao.getTime())
  ) {
    return 0
  }
  return diffInCalendarDays(tempDate, dataRescisao)
}

/**
 * Calcula o período trabalhado em anos, meses e dias
 */
function calculateWorkPeriod(dataAdmissao, dataRescisao) {
  if (
    !(dataAdmissao instanceof Date) ||
    isNaN(dataAdmissao.getTime()) ||
    !(dataRescisao instanceof Date) ||
    isNaN(dataRescisao.getTime())
  ) {
    return {
      anos: 0,
      meses: 0,
      dias: 0,
      totalDias: 0,
      totalMeses: 0,
    }
  }

  const diffDays = diffInCalendarDays(dataAdmissao, dataRescisao)

  // Cálculo mais preciso usando datas
  let tempDate = new Date(dataAdmissao)

  const anos = calculateCompleteYears(tempDate, dataRescisao)
  const meses = calculateCompleteMonths(tempDate, dataRescisao)
  const dias = calculateRemainingDays(tempDate, dataRescisao)

  return {
    anos,
    meses,
    dias,
    totalDias: diffDays,
    totalMeses: anos * 12 + meses + (dias > 14 ? 1 : 0), // Meses para cálculo proporcional (15 dias = 1 mês)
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
  const diaRescisao = dados.dataRescisao.getDate()

  return (dados.salario / CONSTANTS.DIAS_MES) * diaRescisao
}

/**
 * Calcula aviso prévio
 */
function calculatePriorNotice(dados, periodo) {
  // Justa causa não tem direito a aviso prévio
  if (dados.tipoRescisao === 'demissao-justa-causa') {
    return 0
  }

  // Pedido de demissão: apenas se o empregado der aviso prévio ao empregador
  if (dados.tipoRescisao === 'pedido-demissao' && dados.diasAviso === 0) {
    return 0
  }

  // Calcula dias de aviso prévio baseado no tempo de serviço
  let diasAviso = CONSTANTS.AVISO_PREVIO_BASE // 30 dias base
  diasAviso += periodo.anos * CONSTANTS.AVISO_PREVIO_ADICIONAL // +3 dias por ano
  diasAviso = Math.min(diasAviso, 90) // Máximo 90 dias

  // Se foi trabalhado parte do aviso, desconta
  if (dados.diasAviso > 0) {
    diasAviso -= dados.diasAviso
  }

  // Acordo: apenas 50% do aviso prévio
  if (dados.tipoRescisao === 'acordo') {
    diasAviso = diasAviso * 0.5
  }

  return (dados.salario / CONSTANTS.DIAS_MES) * diasAviso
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
  const fim = localDate(
    rescisao.getFullYear(),
    rescisao.getMonth(),
    rescisao.getDate() + 1,
  )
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
 * Calcula 13º salário proporcional
 */
function calculateThirteenthSalary(dados) {
  // Justa causa não tem direito ao 13º proporcional
  if (dados.tipoRescisao === 'demissao-justa-causa') {
    return 0
  }

  const avos = avosDecimoTerceiro(dados.dataAdmissao, dados.dataRescisao)
  return (dados.salario / 12) * avos
}

/**
 * Aplica o terço constitucional sobre o valor das férias
 */
function applyVacationBonus(valorFerias) {
  const adicionalUmTerco = valorFerias * CONSTANTS.ADICIONAL_FERIAS
  return valorFerias + adicionalUmTerco
}

/**
 * Calcula férias vencidas
 */
function calculateVacationDue(dados) {
  // Justa causa só tem direito se as férias já estavam vencidas
  const valorFerias = dados.salario * dados.feriasVencidas
  return applyVacationBonus(valorFerias)
}

/**
 * Calcula férias proporcionais
 */
function calculateProportionalVacation(dados) {
  // Justa causa não tem direito a férias proporcionais
  if (dados.tipoRescisao === 'demissao-justa-causa') {
    return 0
  }

  const avos = avosFeriasProporcionais(dados.dataAdmissao, dados.dataRescisao)
  return applyVacationBonus((dados.salario / 12) * avos)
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

  // Em uma coluna o resultado fica abaixo do botão: rola até ele, sem
  // animação para quem pediu menos movimento. Em duas colunas ele já está à
  // vista, ao lado do formulário.
  const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
  if (singleColumn !== false) {
    const reduceMotion = window.matchMedia?.(
      '(prefers-reduced-motion: reduce)',
    ).matches
    resultSection.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    })
  }
}

// Vale para demissão sem justa causa e acordo, as saídas que pagam multa
const SAQUE_ANIVERSARIO_NOTE =
  'Saque do FGTS: só a multa (saque-aniversário). O saldo da conta fica retido'

/**
 * Atualiza observações baseadas no tipo de rescisão
 */
function updateObservations(dados) {
  const observacoesList = document.getElementById('observacoes')

  // Limpa observações anteriores
  observacoesList.textContent = ''

  // Função auxiliar para adicionar observações de forma segura
  const addObservation = (text) => {
    const li = document.createElement('li')
    li.textContent = text
    observacoesList.appendChild(li)
  }

  // Observações gerais
  addObservation('Os valores são brutos, antes dos descontos de INSS e IRRF')
  addObservation('FGTS será depositado na conta vinculada')

  // Observações específicas por tipo
  switch (dados.tipoRescisao) {
    case 'demissao-sem-justa-causa':
      addObservation('Direito ao seguro-desemprego')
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

  // Observação sobre férias vencidas
  if (dados.feriasVencidas > 0) {
    addObservation(formatVacationDueNote(dados.feriasVencidas))
  }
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

// Atualiza data atual no cabeçalho
function updateCurrentDate() {
  const now = new Date()
  const dateString = now.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  })
  document.getElementById('currentDate').textContent =
    `Atualizado em ${dateString}`
}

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
    calculateWorkPeriod,
    calculateCompleteYears,
    calculateCompleteMonths,
    calculateRemainingDays,
    calculateRescisionBenefits,
    validateDates,
    collectFormData,
    initializeCalculator,
    setDefaultDates,
    formatWorkPeriod,
    formatVacationDueNote,
    updateObservations,
    CONSTANTS,
  }
}

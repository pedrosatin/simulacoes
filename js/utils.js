// Utilitários compartilhados de moeda e número.
// Fonte única para as 5 calculadoras: exibição, parse e máscara de input.

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

// Cache de formatadores por número de casas decimais: criar um
// Intl.NumberFormat é caro e essas funções rodam a cada tecla digitada.
const numberFormatters = new Map()

function getNumberFormatter(decimals) {
  if (!numberFormatters.has(decimals)) {
    numberFormatters.set(
      decimals,
      new Intl.NumberFormat('pt-BR', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }),
    )
  }
  return numberFormatters.get(decimals)
}

/**
 * Formata um valor como moeda brasileira: 1234.5 -> "R$ 1.234,50".
 * O separador entre o símbolo e o número é o espaço não-quebrável do Intl.
 */
function formatCurrency(value) {
  if (!isFinite(value)) return '—'
  return currencyFormatter.format(value)
}

/** Formata um número com separador de milhar: 1234.5 -> "1.234,50". */
function formatNumber(value, decimals = 2) {
  if (!isFinite(value)) return '—'
  return getNumberFormatter(decimals).format(value)
}

/**
 * Formata um percentual no padrão pt-BR: 13.75 -> "13,75%".
 * Usa o mesmo separador de milhar dos valores em reais.
 */
function formatPercent(value, decimals = 2) {
  if (!isFinite(value)) return '—'
  return `${formatNumber(value, decimals)}%`
}

/**
 * Quantidade com o substantivo no número certo: (1, 'mês', 'meses') ->
 * "1 mês"; (12, 'mês', 'meses') -> "12 meses". A contagem sai com
 * separador de milhar ("1.200 meses").
 *
 * Ramo explícito em vez de Intl.PluralRules: o CLDR de pt-BR classifica o
 * zero como singular ("0 mês"), e o uso corrente no Brasil é "0 meses".
 */
function pluralize(count, singular, plural) {
  const word = Math.abs(count) === 1 ? singular : plural
  return `${formatNumber(count, 0)} ${word}`
}

/**
 * Escreve um valor em destaque e informa ao CSS quantos caracteres ele tem.
 * Com isso a classe `.fit-text` (assets/global.css) reduz a fonte só quando o
 * número não cabe na largura do card, em vez de vazar ou quebrar no meio.
 */
function setFitText(element, text) {
  if (!element) return
  element.textContent = text
  element.style.setProperty('--fit-chars', String(text.length))
}

/**
 * Converte uma string no formato pt-BR em número.
 * Aceita "R$ 1.234,56", "1.234,56" e "1234,56"; o ponto é sempre tratado
 * como separador de milhar e a vírgula como separador decimal.
 * Números passam direto; qualquer coisa não convertível vira 0.
 */
const MAX_SAFE_CENTS = 999999999999999n
const PRECISION_ERROR_MESSAGE = 'Valor alto demais para calcular com precisão'

function excedePrecisaoCentavos(value) {
  if (typeof value === 'number') {
    return (
      !Number.isFinite(value) || Math.abs(value) > Number(MAX_SAFE_CENTS) / 100
    )
  }
  if (!value) return false
  const cleaned = String(value)
    .replace(/[^\d,.-]/g, '')
    .replace(/-/g, '')
  if (!/\d/.test(cleaned)) return false
  const [intRaw, fracRaw = ''] = cleaned.split(',')
  const intDigits = intRaw.replace(/\D/g, '').replace(/^0+/, '') || '0'
  const fracAll = fracRaw.replace(/\D/g, '')
  const fracDigits = fracAll.slice(0, 2).padEnd(2, '0')
  const cents = BigInt(intDigits + fracDigits)
  if (cents > MAX_SAFE_CENTS) return true
  if (cents === MAX_SAFE_CENTS && /[1-9]/.test(fracAll.slice(2))) return true
  return false
}

function parseLocaleNumber(value) {
  if (typeof value === 'number') {
    if (!isFinite(value)) return 0
    return excedePrecisaoCentavos(value) ? NaN : value
  }
  if (!value) return 0
  if (excedePrecisaoCentavos(value)) return NaN

  const cleaned = String(value)
    .replace(/[^\d,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.')

  const parsed = parseFloat(cleaned)
  return isNaN(parsed) ? 0 : parsed
}

function applyMoneyMask(input, { symbol = true } = {}) {
  const digits = input.value.replace(/\D/g, '')

  if (!digits) {
    input.setCustomValidity?.('')
    input.value = ''
    return 0
  }

  const normalized = digits.replace(/^0+/, '') || '0'
  if (BigInt(normalized) > MAX_SAFE_CENTS) {
    input.setCustomValidity?.(PRECISION_ERROR_MESSAGE)
    return NaN
  }

  input.setCustomValidity?.('')
  const value = Number(normalized) / 100
  input.value = symbol ? formatCurrency(value) : formatNumber(value, 2)
  return value
}

/**
 * Lê o valor de um `<input type="date">` ("AAAA-MM-DD") como meia-noite no fuso
 * local. `new Date('AAAA-MM-DD')` interpreta a string como UTC, e no Brasil
 * (UTC−3) a data vira o dia anterior às 21h.
 *
 * Entrada fora do formato ou data inexistente ("2023-02-30") devolve uma
 * Invalid Date, nunca uma data "rolada" para o mês seguinte.
 */
function parseISODateLocal(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ''))
  if (!match) return new Date(NaN)

  const [year, month, day] = match.slice(1).map(Number)
  const date = new Date(2000, 0, 1)
  // setFullYear em vez do construtor, que lê os anos 0–99 como 1900–1999
  date.setFullYear(year, month - 1, day)

  const exists =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  return exists ? date : new Date(NaN)
}

/** Data no formato de `<input type="date">`, pelo calendário local. */
function formatDateISOLocal(date) {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Dias de calendário de `start` até `end`, ignorando a hora. A conta é feita em
 * UTC sobre ano, mês e dia, então o horário de verão (dias de 23h ou 25h) não
 * interfere.
 */
function diffInCalendarDays(start, end) {
  const toUTC = (date) => {
    const utc = new Date(0)
    utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate())
    return utc.getTime()
  }
  return Math.round((toUTC(end) - toUTC(start)) / 86400000)
}

/**
 * @typedef {{ campo: string, mensagem: string }} ValidationError
 * @typedef {{ ok: true } | { ok: false, campo: string, mensagem: string }} ValidationResult
 * @typedef {[boolean, string, string]} ValidationRule
 */

const NEGATIVE_SIGN_RE = /[-−–—]/

/**
 * Lê uma taxa digitada em pt-BR ("10,99") ou com ponto decimal ("10.99").
 * Devolve NaN para texto vazio ou que não é um número.
 * @param {string | number | null | undefined} texto
 * @returns {number}
 */
function parseRate(texto) {
  let limpo = String(texto ?? '').replace(/[%\s]/g, '')
  if (limpo.includes(',')) limpo = limpo.replace(/\./g, '').replace(',', '.')
  return /^\d+(\.\d*)?$|^\.\d+$/.test(limpo) ? Number(limpo) : NaN
}

/**
 * Taxa digitada que pode vir com sinal: vazio devolve `vazio`, o sinal fica.
 * @param {string | number | null | undefined} texto
 * @param {number} [vazio=NaN]
 * @returns {number}
 */
function parseSignedRate(texto, vazio = NaN) {
  const limpo = String(texto ?? '').trim()
  if (limpo === '') return vazio
  if (!NEGATIVE_SIGN_RE.test(limpo)) return parseRate(limpo)
  return -parseRate(limpo.replace(NEGATIVE_SIGN_RE, ''))
}

/**
 * Valor em reais digitado, preservando o sinal; vazio é zero.
 * @param {string | number | null | undefined} texto
 * @returns {number}
 */
function parseSignedMoney(texto) {
  if (String(texto ?? '').trim() === '') return 0
  const valor = parseLocaleNumber(texto)
  return NEGATIVE_SIGN_RE.test(String(texto)) ? -Math.abs(valor) : valor
}

/**
 * Avalia regras `[falhou, campo, mensagem]` em ordem e devolve a primeira
 * falha ou `null`. Reduz cadeias longas de `if` a tabelas declarativas.
 * @param {ValidationRule[]} regras
 * @returns {ValidationError | null}
 */
function primeiraFalha(regras) {
  const falha = regras.find(([invalido]) => invalido)
  return falha ? { campo: falha[1], mensagem: falha[2] } : null
}

/**
 * Versão com união discriminada de `primeiraFalha`.
 * @param {ValidationRule[]} regras
 * @returns {ValidationResult}
 */
function validarRegras(regras) {
  const erro = primeiraFalha(regras)
  return erro ? { ok: false, ...erro } : { ok: true }
}

/**
 * Em layout de uma coluna, rola até o resultado respeitando
 * `prefers-reduced-motion`.
 */
function scrollToResult(element, { always = false, block = 'start' } = {}) {
  if (!element || typeof element.scrollIntoView !== 'function') return
  if (!always) {
    const singleColumn = window.matchMedia?.('(max-width: 959px)').matches
    if (singleColumn === false) return
  }
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  element.scrollIntoView({
    behavior: reduce ? 'auto' : 'smooth',
    block,
  })
}

/**
 * Exibe ou limpa erro de formulário, marca `aria-invalid` nos campos e
 * abre `<details>` se o campo inválido estiver recolhido.
 * @param {HTMLElement | null} errorBox
 * @param {string[]} fieldIds
 * @param {ValidationError | null} error
 */
function renderFormError(errorBox, fieldIds, error) {
  if (errorBox) {
    errorBox.textContent = error ? error.mensagem : ''
    errorBox.hidden = !error
  }
  for (const id of fieldIds) {
    const el = document.getElementById(id)
    if (!el) continue
    const invalid = error?.campo === id
    el.classList.toggle('error', invalid)
    el.setAttribute('aria-invalid', String(invalid))
  }
  if (!error) return
  const field = document.getElementById(error.campo)
  if (!field) return
  const details = field.closest?.('details')
  if (details) details.open = true
  field.focus?.()
}

/**
 * Conecta máscara monetária sem símbolo a uma lista de IDs de inputs.
 * @param {string[]} ids
 * @param {{ allowNegative?: boolean }} [options]
 */
function bindMoneyMask(ids, { allowNegative = false } = {}) {
  for (const id of ids) {
    const input = document.getElementById(id)
    if (!input) continue
    input.addEventListener('input', () => {
      if (allowNegative && NEGATIVE_SIGN_RE.test(input.value)) return
      applyMoneyMask(input, { symbol: false })
    })
  }
}

// Decreto 13.219, de 23/12/2026, art. 1º. Independente das faixas do INSS.
// https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13219.htm
function salarioMinimo(ano) {
  return ano >= 2027 ? 1743 : 1621
}

const VIGENCIA_FOLHA = '01/01/2026'

function competenciaFolha(data = new Date(), vigencia = VIGENCIA_FOLHA) {
  const [dia, mes, ano] = vigencia.split('/').map(Number)
  const periodo = data.getFullYear()
  const referencia = vigencia.startsWith('01/01/') ? String(ano) : vigencia
  if (periodo === ano && data >= new Date(ano, mes - 1, dia))
    return 'Tabelas de ' + referencia
  const pedido = periodo === ano ? data.toLocaleDateString('pt-BR') : periodo
  return `Estimativa com as tabelas de ${referencia}. Ainda não confirmamos os valores de ${pedido}.`
}

function mostrarCompetencia(data, vigencia) {
  const aviso = document.getElementById('competencia')
  if (aviso) aviso.textContent = competenciaFolha(data, vigencia)
}

const utilsExports = {
  MAX_SAFE_CENTS,
  PRECISION_ERROR_MESSAGE,
  excedePrecisaoCentavos,
  salarioMinimo,
  VIGENCIA_FOLHA,
  competenciaFolha,
  mostrarCompetencia,
  formatCurrency,
  formatNumber,
  formatPercent,
  pluralize,
  setFitText,
  parseLocaleNumber,
  applyMoneyMask,
  parseISODateLocal,
  formatDateISOLocal,
  diffInCalendarDays,
  NEGATIVE_SIGN_RE,
  parseRate,
  parseSignedRate,
  parseSignedMoney,
  primeiraFalha,
  validarRegras,
  scrollToResult,
  renderFormError,
  bindMoneyMask,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = utilsExports
}

if (typeof window !== 'undefined') {
  Object.assign(window, utilsExports)
}

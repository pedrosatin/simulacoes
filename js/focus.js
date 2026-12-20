const FOCUS_URL =
  'https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata'
const FOCUS_CACHE_MS = 60 * 60 * 1000
const FOCUS_TIMEOUT_MS = 5000
const SPREAD_SELIC_CDI = 0.001
// O Focus numera as reuniões do Copom sem data: meses usuais de vigência.
const MES_DE_VIGENCIA_COPOM = [2, 4, 5, 7, 8, 10, 11, 12]

let focusCache = null

function motorFocus() {
  if (typeof fetchSerieBCB === 'function') return { fetchSerieBCB, SERIES_BCB }
  return require('./financeiro.js')
}

async function consultarFocus(recurso, filtro) {
  const url = `${FOCUS_URL}/${recurso}?$filter=${encodeURIComponent(filtro)}&$orderby=Data%20desc&$top=40&$format=json`
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), FOCUS_TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal: controller.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const { value } = await response.json()
    if (!Array.isArray(value) || value.length === 0) {
      throw new Error('Dados inválidos recebidos da API')
    }
    return value
  } finally {
    clearTimeout(timeoutId)
  }
}

function ultimaPublicacao(linhas, min, max) {
  const validas = linhas.filter(
    (l) =>
      /^\d{4}-\d{2}-\d{2}$/.test(l.Data) &&
      typeof l.Mediana === 'number' &&
      l.Mediana >= min &&
      l.Mediana <= max,
  )
  const data = validas.reduce((a, l) => (l.Data > a ? l.Data : a), '')
  return validas.filter((l) => l.Data === data)
}

const porAno = (linhas) =>
  Object.fromEntries(
    linhas.map((l) => [Number(l.DataReferencia), l.Mediana / 100]),
  )

function lerFocus(reunioes, anuais, selicAtual) {
  const selic = ultimaPublicacao(reunioes, 0, 100)
  const lista = selic
    .flatMap((l) => {
      const [, numero, ano] = /^R([1-8])\/(\d{4})$/.exec(l.Reuniao) ?? []
      if (!numero) return []
      const mes = MES_DE_VIGENCIA_COPOM[numero - 1]
      return [{ chave: ano * 12 + mes - 1, taxa: l.Mediana / 100 }]
    })
    .toSorted((a, b) => a.chave - b.chave)
  const doIndicador = (indicador, min) =>
    porAno(
      ultimaPublicacao(
        anuais.filter((l) => l.Indicador === indicador),
        min,
        100,
      ),
    )
  const selicAnual = doIndicador('Selic', 0)
  const ipcaAnual = doIndicador('IPCA', -20)
  if (lista.length === 0 || Object.keys(ipcaAnual).length === 0) {
    throw new Error('Expectativas incompletas')
  }
  const anosComSelic = [
    ...Object.keys(selicAnual).map(Number),
    ...lista.map((r) => Math.floor(r.chave / 12)),
  ]
  return {
    data: selic[0].Data.split('-').toReversed().join('/'),
    selicAtual,
    reunioes: lista,
    selicAnual,
    ipcaAnual,
    ultimoAnoSelic: Math.max(...anosComSelic),
    ultimoAnoIpca: Math.max(...Object.keys(ipcaAnual).map(Number)),
  }
}

// Sem valor de reserva: uma expectativa gravada no código passaria por atual.
async function buscarFocus() {
  if (focusCache && Date.now() - focusCache.timestamp < FOCUS_CACHE_MS) {
    return focusCache.focus
  }
  const { fetchSerieBCB: buscarSerie, SERIES_BCB: series } = motorFocus()
  try {
    const [reunioes, anuais] = await Promise.all([
      consultarFocus('ExpectativasMercadoSelic', 'baseCalculo eq 0'),
      consultarFocus(
        'ExpectativasMercadoAnuais',
        "(Indicador eq 'Selic' or Indicador eq 'IPCA') and baseCalculo eq 0",
      ),
    ])
    const meta = await buscarSerie(series.SELIC_META, { fallback: NaN })
    if (meta.fallback) return null
    const focus = lerFocus(reunioes, anuais, meta.valor / 100)
    focusCache = { focus, timestamp: Date.now() }
    return focus
  } catch (error) {
    console.warn('Erro ao buscar o Boletim Focus:', error.message)
    return null
  }
}

function limparCacheFocus() {
  focusCache = null
}

function valorAteOAno(mapa, ano) {
  const anterior = Object.keys(mapa)
    .map(Number)
    .filter((a) => a <= ano)
  return anterior.length ? mapa[Math.max(...anterior)] : undefined
}

function cenarioFocus(focus, dataBase, meses) {
  const inicio = dataBase.getFullYear() * 12 + dataBase.getMonth()
  const ultimaReuniao = focus.reunioes.at(-1)
  const selic = []
  const ipca = []
  for (let k = 0; k < Math.max(1, meses); k++) {
    const chave = inicio + k
    const ano = Math.floor(chave / 12)
    let taxa = focus.selicAtual
    if (k > 0) {
      taxa =
        focus.reunioes.findLast((r) => r.chave <= chave)?.taxa ??
        focus.selicAtual
      if (chave > ultimaReuniao.chave) {
        taxa = valorAteOAno(focus.selicAnual, ano) ?? taxa
      }
    }
    selic.push(taxa)
    ipca.push(
      valorAteOAno(focus.ipcaAnual, ano) ?? Object.values(focus.ipcaAnual)[0],
    )
  }
  const cdi = selic.map((t) => Math.max(0, t - SPREAD_SELIC_CDI))
  return { selic, cdi, ipca }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { buscarFocus, cenarioFocus, limparCacheFocus }
}

if (typeof window !== 'undefined') {
  Object.assign(window, { buscarFocus, cenarioFocus, limparCacheFocus })
}

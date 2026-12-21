const CDI_REFERENCIA_PARCELAMENTOS = 13.65
const PARCELAS_MAXIMAS_COMPARAR = 60
const PERCENTUAL_CDI_MAXIMO = 200
const PERCENTUAL_CDI_PADRAO = { cdi: 100, isento: 90 }
const CASHBACK_MAXIMO = 30
const VALOR_MAXIMO_OFERTA = 1e9
const OFERTAS_MINIMAS = 2
const OFERTAS_MAXIMAS = 3
const RENDIMENTO_MINIMO_EMPATE = 1e-6
const RESIDUO_MAXIMO_EMPATE = 1e-6

const formatoCentavos = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
})
const centavosExibidos = (valor) =>
  Math.round(Number(formatoCentavos.format(valor)) * 100)

function motorParcelamentos() {
  if (typeof valorPresenteLiquido === 'function') {
    return {
      detalharAplicacao,
      fluxosDoParcelamento,
      taxaAnualDeMensal,
      taxaMensalDoCDI,
      valorPresenteLiquido,
    }
  }
  return require('./financeiro.js')
}

function avaliarOferta(
  oferta,
  { taxaMensal, taxasMensais, isento = false, dataAplicacao } = {},
) {
  const {
    detalharAplicacao: detalhar,
    fluxosDoParcelamento: fluxosDe,
    valorPresenteLiquido: vpl,
  } = motorParcelamentos()
  const cashbackPct = oferta.cashbackPct ?? 0
  const noAto = Boolean(oferta.noAto)
  const valorParcela = oferta.preco / oferta.parcelas
  const fluxos = fluxosDe(oferta.parcelas, valorParcela, { noAto })
  const taxa = taxasMensais ?? taxaMensal
  const detalhe = detalhar(fluxos, taxa, { isento, dataAplicacao })
  const valorPresenteBruto = vpl(fluxos, taxa, { isento: true })
  const cashback = oferta.preco * (cashbackPct / 100)

  return {
    id: oferta.id,
    nome: oferta.nome,
    preco: oferta.preco,
    parcelas: oferta.parcelas,
    noAto,
    cashbackPct,
    valorParcela,
    cashback,
    valorPresente: detalhe.aplicar,
    custoHoje: detalhe.aplicar - cashback,
    custoHojeSemIR: valorPresenteBruto - cashback,
    rendimentoLiquido: detalhe.rendimentoLiquido,
    ir: detalhe.ir,
    fluxos,
  }
}

function coeficientesSemIR(oferta) {
  const coef = []
  for (const { valor, mes } of oferta.fluxos)
    coef[mes] = (coef[mes] ?? 0) + valor
  coef[0] = (coef[0] ?? 0) - oferta.cashback
  return Array.from(coef, (c) => c ?? 0)
}

const avaliarTermos = (termos, x) =>
  termos.reduce((soma, { e, c }) => soma + c * Math.pow(x, e), 0)

function bissectar(f, lo, hi) {
  const sinalLo = Math.sign(f(lo))
  for (let i = 0; i < 200; i++) {
    const meio = (lo + hi) / 2
    if (meio <= lo || meio >= hi) break
    if (Math.sign(f(meio)) === sinalLo) lo = meio
    else hi = meio
  }
  return (lo + hi) / 2
}

function normalizar(termos) {
  const e0 = termos[0].e
  return termos.map(({ e, c }) => ({ e: e - e0, c }))
}

function derivar(termos) {
  return termos.slice(1).map(({ e, c }) => ({ e: e - 1, c: c * e }))
}

function raizesNosTrechos(cortes, f, bissectarEm) {
  const raizes = []
  for (let i = 1; i < cortes.length; i++) {
    const fLo = f(cortes[i - 1])
    const fHi = f(cortes[i])
    if (fLo !== 0 && fHi !== 0 && Math.sign(fLo) !== Math.sign(fHi)) {
      raizes.push(bissectarEm(cortes[i - 1], cortes[i]))
    }
  }
  return raizes
}

function raizesEntreZeroEUm(termos) {
  if (termos.length < 2) return []
  const h = normalizar(termos)
  const cortes = [0, ...raizesEntreZeroEUm(derivar(h)), 1]
  return raizesNosTrechos(
    cortes,
    (x) => avaliarTermos(h, x),
    (lo, hi) => bissectar((x) => avaliarTermos(h, x), lo, hi),
  )
}

function somaGeometrica(x, n) {
  if (x === 1) return n
  if (x <= 0.5) return (1 - Math.pow(x, n)) / (1 - x)
  const l = Math.log(x)
  return Math.expm1(n * l) / Math.expm1(l)
}

function parcelasSemIR(oferta, x) {
  const inicio = oferta.noAto ? 0 : 1
  return (
    oferta.valorParcela *
    Math.pow(x, inicio) *
    somaGeometrica(x, oferta.parcelas)
  )
}

function rendimentosDeEmpate(ofertaA, ofertaB) {
  const { taxaAnualDeMensal: anualDe } = motorParcelamentos()
  const a = coeficientesSemIR(ofertaA)
  const b = coeficientesSemIR(ofertaB)
  const residuo = Math.min(
    RESIDUO_MAXIMO_EMPATE,
    1e-9 * Math.max(1, ...a.map(Math.abs), ...b.map(Math.abs)),
  )
  const d = Array.from({ length: Math.max(a.length, b.length) + 1 }, (_, k) => {
    const c = (a[k] ?? 0) - (b[k] ?? 0)
    return Math.abs(c) < residuo ? 0 : c
  })
  const termos = d
    .map((c, k) => ({ e: k, c: c - (d[k - 1] ?? 0) }))
    .filter(({ c }) => c !== 0)
  if (termos.length < 2) return []

  const xMaximo = 1 / (1 + RENDIMENTO_MINIMO_EMPATE)
  const cashback = ofertaA.cashback - ofertaB.cashback
  const cashbackSemResiduo = Math.abs(cashback) < residuo ? 0 : cashback
  const diferenca = (x) => {
    if (x === 0) return termos[0].c
    if (x <= 0.5) return d.reduceRight((soma, c) => soma * x + c, 0)
    return (
      parcelasSemIR(ofertaA, x) - parcelasSemIR(ofertaB, x) - cashbackSemResiduo
    )
  }
  const extremos = raizesEntreZeroEUm(derivar(normalizar(termos))).filter(
    (x) => x > 0 && x < xMaximo,
  )

  return raizesNosTrechos([0, ...extremos, xMaximo], diferenca, (lo, hi) =>
    bissectar(diferenca, lo, hi),
  )
    .map((x) => 1 / x - 1)
    .toSorted((m, n) => m - n)
    .map((mensal) => ({ mensal, anual: anualDe(mensal) }))
}

function compararParcelamentos({
  ofertas,
  cdiAnual,
  percentualCDI,
  isento = false,
  dataAplicacao,
  cdiPorMes,
}) {
  const { taxaAnualDeMensal: anualDe, taxaMensalDoCDI: mensalDoCDI } =
    motorParcelamentos()
  const taxaMensal = mensalDoCDI(cdiAnual / 100, percentualCDI / 100)
  const taxaAnual = anualDe(taxaMensal) * 100
  const taxasMensais = cdiPorMes?.map((cdi) =>
    mensalDoCDI(cdi, percentualCDI / 100),
  )

  const avaliadas = ofertas.map((oferta) =>
    avaliarOferta(oferta, { taxaMensal, taxasMensais, isento, dataAplicacao }),
  )

  const centavos = (oferta) => centavosExibidos(oferta.custoHoje)
  const ranking = avaliadas.toSorted((a, b) => a.custoHoje - b.custoHoje)
  const [melhor, segunda] = ranking
  const vencedoras = ranking.filter((o) => centavos(o) === centavos(melhor))
  const empate = vencedoras.length > 1
  const economia = empate ? 0 : (centavos(segunda) - centavos(melhor)) / 100
  const economiaPct =
    centavos(segunda) > 0 ? (economia / (centavos(segunda) / 100)) * 100 : 0

  for (const oferta of avaliadas) {
    oferta.diferenca = (centavos(oferta) - centavos(melhor)) / 100
    oferta.empatesRendimento =
      oferta.diferenca === 0 ? [] : rendimentosDeEmpate(oferta, melhor)
  }

  const maiorPrazo = Math.max(
    ...avaliadas.map((o) => (o.noAto ? o.parcelas - 1 : o.parcelas)),
  )

  return {
    ofertas: avaliadas,
    ranking,
    melhor,
    segunda,
    vencedoras,
    empate,
    economia,
    economiaPct,
    taxaMensal,
    taxaAnual,
    maiorPrazo,
  }
}

const parcelamentosExports = {
  CDI_REFERENCIA_PARCELAMENTOS,
  PARCELAS_MAXIMAS_COMPARAR,
  PERCENTUAL_CDI_MAXIMO,
  PERCENTUAL_CDI_PADRAO,
  CASHBACK_MAXIMO,
  VALOR_MAXIMO_OFERTA,
  OFERTAS_MINIMAS,
  OFERTAS_MAXIMAS,
  avaliarOferta,
  centavosExibidos,
  rendimentosDeEmpate,
  compararParcelamentos,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = parcelamentosExports
}

if (typeof window !== 'undefined') {
  Object.assign(window, parcelamentosExports)
}

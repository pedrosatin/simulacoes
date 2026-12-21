const CDI_REFERENCIA_PARCELAMENTOS = 13.65
const PARCELAS_MAXIMAS_COMPARAR = 60
const PERCENTUAL_CDI_MAXIMO = 200
const PERCENTUAL_CDI_PADRAO = { cdi: 100, isento: 90 }
const CASHBACK_MAXIMO = 30
const VALOR_MAXIMO_OFERTA = 1e9
const OFERTAS_MINIMAS = 2
const OFERTAS_MAXIMAS = 3
const RENDIMENTO_MINIMO_EMPATE = 1e-9

const centavosExibidos = (valor) => Math.round(Number(valor.toFixed(2)) * 100)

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

function bissectar(termos, lo, hi) {
  const sinalLo = Math.sign(avaliarTermos(termos, lo))
  for (let i = 0; i < 200; i++) {
    const meio = (lo + hi) / 2
    if (meio <= lo || meio >= hi) break
    if (Math.sign(avaliarTermos(termos, meio)) === sinalLo) lo = meio
    else hi = meio
  }
  return (lo + hi) / 2
}

function raizesEntreZeroEUm(termos) {
  if (termos.length < 2) return []
  const e0 = termos[0].e
  const h = termos.map(({ e, c }) => ({ e: e - e0, c }))
  const derivada = h.slice(1).map(({ e, c }) => ({ e: e - 1, c: c * e }))
  const cortes = [0, ...raizesEntreZeroEUm(derivada), 1]
  const raizes = []
  for (let i = 1; i < cortes.length; i++) {
    const lo = cortes[i - 1]
    const hi = cortes[i]
    const fLo = avaliarTermos(h, lo)
    const fHi = avaliarTermos(h, hi)
    if (fLo !== 0 && fHi !== 0 && Math.sign(fLo) !== Math.sign(fHi)) {
      raizes.push(bissectar(h, lo, hi))
    }
  }
  return raizes
}

function rendimentosDeEmpate(ofertaA, ofertaB) {
  const { taxaAnualDeMensal: anualDe } = motorParcelamentos()
  const a = coeficientesSemIR(ofertaA)
  const b = coeficientesSemIR(ofertaB)
  const d = Array.from(
    { length: Math.max(a.length, b.length) + 1 },
    (_, k) => (a[k] ?? 0) - (b[k] ?? 0),
  )
  const termos = d
    .map((c, k) => ({ e: k, c: c - (d[k - 1] ?? 0) }))
    .filter(({ c }) => c !== 0)

  return raizesEntreZeroEUm(termos)
    .map((x) => 1 / x - 1)
    .filter(
      (mensal) => mensal > RENDIMENTO_MINIMO_EMPATE && Number.isFinite(mensal),
    )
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

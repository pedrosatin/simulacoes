const CDI_REFERENCIA_PARCELAMENTOS = 13.65
const PARCELAS_MAXIMAS_COMPARAR = 60
const PERCENTUAL_CDI_MAXIMO = 200
const PERCENTUAL_CDI_PADRAO = { cdi: 100, isento: 90 }
const CASHBACK_MAXIMO = 30
const VALOR_MAXIMO_OFERTA = 1e9
const OFERTAS_MINIMAS = 2
const OFERTAS_MAXIMAS = 3
const PONTOS_EMPATE = 20000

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

function rendimentosDeEmpate(
  ofertaA,
  ofertaB,
  { pontos = PONTOS_EMPATE, tolerancia = 1e-13 } = {},
) {
  const { taxaAnualDeMensal: anualDe } = motorParcelamentos()
  const a = coeficientesSemIR(ofertaA)
  const b = coeficientesSemIR(ofertaB)
  const coef = Array.from(
    { length: Math.max(a.length, b.length) },
    (_, k) => (a[k] ?? 0) - (b[k] ?? 0),
  )
  const escala = Math.max(1, ...coef.map(Math.abs))
  const diferenca = (x) => coef.reduceRight((soma, c) => soma * x + c, 0)
  const zero = (valor) => Math.abs(valor) < escala * 1e-12

  const raizes = []
  let xAnterior = 1
  let fAnterior = diferenca(1)
  for (let i = pontos - 1; i >= 1; i--) {
    const x = i / pontos
    const f = diferenca(x)
    if (zero(f)) continue
    if (!zero(fAnterior) && Math.sign(f) !== Math.sign(fAnterior)) {
      let lo = x
      let hi = xAnterior
      const sinalLo = Math.sign(f)
      while (hi - lo > tolerancia) {
        const meio = (lo + hi) / 2
        if (Math.sign(diferenca(meio)) === sinalLo) lo = meio
        else hi = meio
      }
      const mensal = 1 / ((lo + hi) / 2) - 1
      raizes.push({ mensal, anual: anualDe(mensal) })
    }
    xAnterior = x
    fAnterior = f
  }
  return raizes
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

  const centavos = (oferta) => Math.round(oferta.custoHoje * 100)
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
  rendimentosDeEmpate,
  compararParcelamentos,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = parcelamentosExports
}

if (typeof window !== 'undefined') {
  Object.assign(window, parcelamentosExports)
}

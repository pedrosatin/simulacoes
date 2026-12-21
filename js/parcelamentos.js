const CDI_REFERENCIA_PARCELAMENTOS = 13.65
const PARCELAS_MAXIMAS_COMPARAR = 60
const PERCENTUAL_CDI_MAXIMO = 200
const PERCENTUAL_CDI_PADRAO = { cdi: 100, isento: 90 }
const CASHBACK_MAXIMO = 30
const VALOR_MAXIMO_OFERTA = 1e9
const OFERTAS_MINIMAS = 2
const OFERTAS_MAXIMAS = 3
const TAXA_EMPATE_MAX_MENSAL = 1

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

function rendimentoDeEmpate(
  ofertaA,
  ofertaB,
  { taxaMaxima = TAXA_EMPATE_MAX_MENSAL, tolerancia = 1e-10 } = {},
) {
  const { taxaAnualDeMensal: anualDe, valorPresenteLiquido: vpl } =
    motorParcelamentos()

  const diferenca = (r) =>
    vpl(ofertaA.fluxos, r, { isento: true }) -
    ofertaA.cashback -
    (vpl(ofertaB.fluxos, r, { isento: true }) - ofertaB.cashback)

  const f0 = diferenca(0)
  if (Math.abs(f0) < 1e-9) {
    if (Math.abs(diferenca(0.01)) < 1e-9) return null
    return { mensal: 0, anual: 0 }
  }

  const pontos = [
    0,
    0.0025,
    0.005,
    0.01,
    0.02,
    0.05,
    0.1,
    0.25,
    0.5,
    taxaMaxima,
  ]
  let baixo = pontos[0]
  let fBaixo = f0

  for (let i = 1; i < pontos.length; i++) {
    const alto = pontos[i]
    const fAlto = diferenca(alto)
    if (Math.abs(fAlto) < 1e-9) {
      return { mensal: alto, anual: anualDe(alto) }
    }
    if (Math.sign(fBaixo) !== Math.sign(fAlto)) {
      let lo = baixo
      let hi = alto
      let fLo = fBaixo
      for (let iter = 0; iter < 120 && hi - lo > tolerancia; iter++) {
        const meio = (lo + hi) / 2
        const fMeio = diferenca(meio)
        if (Math.abs(fMeio) < 1e-12) {
          return { mensal: meio, anual: anualDe(meio) }
        }
        if (Math.sign(fMeio) === Math.sign(fLo)) {
          lo = meio
          fLo = fMeio
        } else {
          hi = meio
        }
      }
      const mensal = (lo + hi) / 2
      return { mensal, anual: anualDe(mensal) }
    }
    baixo = alto
    fBaixo = fAlto
  }

  return null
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

  const ranking = avaliadas.toSorted((a, b) => a.custoHoje - b.custoHoje)
  const [melhor, segunda] = ranking
  const melhorCentavos = Math.round(melhor.custoHoje * 100)
  const vencedoras = ranking.filter(
    (o) => Math.round(o.custoHoje * 100) === melhorCentavos,
  )
  const empate = vencedoras.length > 1
  const economia = empate ? 0 : segunda.custoHoje - melhor.custoHoje
  const economiaPct =
    melhor.custoHoje > 0 ? (economia / melhor.custoHoje) * 100 : 0

  for (const oferta of avaliadas) {
    const empatadaComMelhor =
      Math.round(oferta.custoHoje * 100) === melhorCentavos
    oferta.diferenca = oferta.custoHoje - melhor.custoHoje
    oferta.empateRendimento =
      oferta.id === melhor.id || empatadaComMelhor
        ? null
        : rendimentoDeEmpate(oferta, melhor)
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
  TAXA_EMPATE_MAX_MENSAL,
  avaliarOferta,
  rendimentoDeEmpate,
  compararParcelamentos,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = parcelamentosExports
}

if (typeof window !== 'undefined') {
  Object.assign(window, parcelamentosExports)
}

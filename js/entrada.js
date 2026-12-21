function motorEntrada() {
  if (
    typeof simularEmprestimo === 'function' &&
    typeof valorPresenteLiquido === 'function'
  ) {
    return {
      simularEmprestimo,
      fatorIOF,
      prestacaoPrice,
      valorPresenteLiquido,
      taxaMensalDoCDI,
      taxaAnualDeMensal,
      fluxosDoParcelamento,
    }
  }
  return {
    ...require('./financeiro.js'),
    ...require('./cet.js'),
  }
}

const FINANCIADO_MINIMO = 1000

function arredondarReais(valor) {
  return Math.round(valor * 100) / 100
}

function arredondarCimaCentavo(valor) {
  return Math.ceil(valor * 100 - 1e-9) / 100
}

function fluxosDoEmprestimo(emp) {
  const fluxos = []
  for (let mes = 1; mes <= emp.prazo; mes++) {
    fluxos.push({
      valor: mes === emp.prazo ? emp.ultimaParcela : emp.parcela,
      mes,
    })
  }
  return fluxos
}

function calcularEconomiaPorMil(
  motor,
  { prazo, taxaMensal, taxaAplicacao, isento, dataCompra, incluirIOF },
) {
  const emp = motor.simularEmprestimo({
    valor: 1000,
    prazo,
    taxaMensal,
    tarifas: 0,
    cobranca: 'financiado',
    iof: incluirIOF ? null : 0,
  })
  const vpl = motor.valorPresenteLiquido(
    fluxosDoEmprestimo(emp),
    taxaAplicacao,
    { isento, dataAplicacao: dataCompra },
  )
  return arredondarReais(vpl - 1000)
}

function calcularTaxaEquilibrioMensal(
  motor,
  { prazo, taxaAplicacao, isento, dataCompra, incluirIOF },
) {
  const fatorVplUnitario = motor.valorPresenteLiquido(
    motor.fluxosDoParcelamento(prazo, 1),
    taxaAplicacao,
    { isento, dataAplicacao: dataCompra },
  )

  const diferenca = (r) => {
    const principal = incluirIOF ? 1000 / (1 - motor.fatorIOF(r, prazo)) : 1000
    const pmt = motor.prestacaoPrice(principal, r, prazo)
    return pmt * fatorVplUnitario - 1000
  }

  let baixo = 0
  if (diferenca(baixo) >= 0) return null

  let alto = 0.1
  while (diferenca(alto) < 0 && alto < 1) {
    alto = Math.min(alto * 2, 1)
  }
  if (diferenca(alto) < 0) return null

  for (let i = 0; i < 60 && alto - baixo > 1e-9; i++) {
    const meio = (baixo + alto) / 2
    if (diferenca(meio) < 0) {
      baixo = meio
    } else {
      alto = meio
    }
  }
  return (baixo + alto) / 2
}

const VARREDURA_MAXIMA_CENTAVOS = 50000

function buscarMenorEntradaNaFaixa(loCentavos, hiCentavos, teto, busca) {
  if (loCentavos > hiCentavos) return null
  const { parcelaEm, estimativaEm } = busca
  const estimativa = (c) => estimativaEm(c / 100)

  let lo = loCentavos
  let hi = hiCentavos + 1
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (estimativa(mid) <= teto) hi = mid
    else lo = mid + 1
  }

  // A última parcela absorve o arredondamento e oscila: não é monotônica.
  let melhor = null
  for (
    let c = lo - 1;
    c >= loCentavos && estimativa(c) <= teto + 0.005 + 1e-9;
    c--
  ) {
    if (parcelaEm(c / 100) <= teto) melhor = c
  }
  if (melhor !== null) return melhor / 100

  const fim = Math.min(hiCentavos, lo + VARREDURA_MAXIMA_CENTAVOS)
  for (let c = lo; c <= fim; c++) {
    if (parcelaEm(c / 100) <= teto) return c / 100
  }
  return null
}

function buscarEntradaParaParcela({
  inicioCentavos,
  maxCentavos,
  parcelaMaxima,
  limiarDegrau,
  busca,
}) {
  if (limiarDegrau === null) {
    return buscarMenorEntradaNaFaixa(
      inicioCentavos,
      maxCentavos,
      parcelaMaxima,
      busca,
    )
  }

  const corte = Math.min(Math.round(limiarDegrau * 100), maxCentavos + 1)
  const antes = buscarMenorEntradaNaFaixa(
    inicioCentavos,
    corte - 1,
    parcelaMaxima,
    busca,
  )
  if (antes !== null) return antes
  return buscarMenorEntradaNaFaixa(
    Math.max(corte, inicioCentavos),
    maxCentavos,
    parcelaMaxima,
    busca,
  )
}

function estimarParcela(
  motor,
  { financiado, tarifas, taxaMensal, prazo, incluirIOF },
) {
  const base = financiado + tarifas
  const principal = arredondarReais(
    incluirIOF ? base / (1 - motor.fatorIOF(taxaMensal, prazo)) : base,
  )
  return motor.prestacaoPrice(principal, taxaMensal, prazo)
}

function validarParametrosEntrada({
  preco,
  disponivel,
  reserva,
  taxaMensal,
  prazo,
  entradaMinimaPct,
  tarifas,
  descontoAVista,
}) {
  const finitoNaoNegativo = (v) => Number.isFinite(v) && v >= 0
  const fracaoValida = (v) => Number.isFinite(v) && v >= 0 && v < 1
  const regras = [
    [!(Number.isFinite(preco) && preco > 0), 'Informe um preço válido.'],
    [!finitoNaoNegativo(disponivel), 'Informe o dinheiro disponível.'],
    [!finitoNaoNegativo(reserva), 'A reserva não pode ser negativa.'],
    [
      disponivel < reserva,
      'O dinheiro disponível é menor que a reserva que você quer manter.',
    ],
    [!finitoNaoNegativo(taxaMensal), 'Informe uma taxa de juros válida.'],
    [
      !(Number.isInteger(prazo) && prazo >= 1),
      'Informe um prazo válido em meses.',
    ],
    [
      !fracaoValida(entradaMinimaPct),
      'A entrada mínima deve ficar entre 0% e 99%.',
    ],
    [!finitoNaoNegativo(tarifas), 'As tarifas não podem ser negativas.'],
    [
      !fracaoValida(descontoAVista),
      'O desconto à vista deve ficar entre 0% e 99%.',
    ],
  ]
  const falha = regras.find(([invalido]) => invalido)
  return falha ? falha[1] : null
}

function resolverLimites({
  preco,
  disponivel,
  reserva,
  parcelaMaxima,
  entradaMinimaPct,
  limiarDegrau,
  busca,
}) {
  const tetoCaixa = arredondarReais(disponivel - reserva)
  const tetoFinanciado = arredondarReais(preco - FINANCIADO_MINIMO)
  const maximoFinanciado = Math.min(tetoFinanciado, tetoCaixa)
  let maximoPor = 'preco'
  if (tetoCaixa < tetoFinanciado) {
    maximoPor = reserva > 0 ? 'reserva' : 'disponivel'
  }

  const minBanco =
    entradaMinimaPct > 0 ? arredondarCimaCentavo(preco * entradaMinimaPct) : 0
  const comParcelaMax = Number.isFinite(parcelaMaxima) && parcelaMaxima > 0
  let minimo = minBanco
  let minimoPor = minBanco > 0 ? 'banco' : 'nenhuma'
  if (comParcelaMax && minBanco <= tetoFinanciado) {
    const minParcela = buscarEntradaParaParcela({
      inicioCentavos: Math.round(minBanco * 100),
      maxCentavos: Math.round(tetoFinanciado * 100),
      parcelaMaxima,
      limiarDegrau,
      busca,
    })
    if (minParcela === null || minParcela > minBanco) {
      minimo = minParcela
      minimoPor = 'parcela'
    }
  }

  return {
    tetoCaixa,
    minimo,
    maximo: maximoFinanciado,
    minimoPor,
    maximoPor,
  }
}

function gerarEntradasGrade(minimo, maximo, limiarDegrau) {
  const valores = new Set([Math.round(minimo * 100), Math.round(maximo * 100)])
  if (
    limiarDegrau !== null &&
    limiarDegrau >= minimo &&
    limiarDegrau <= maximo
  ) {
    valores.add(Math.round(limiarDegrau * 100))
    const antes = arredondarReais(limiarDegrau - 0.01)
    if (antes >= minimo) valores.add(Math.round(antes * 100))
  }

  const span = maximo - minimo
  if (span > 0) {
    const passo = Math.max(100, Math.ceil(span / 400 / 100) * 100)
    const inicio = Math.ceil(minimo / passo) * passo
    for (let e = inicio; e < maximo; e += passo) {
      valores.add(Math.round(e * 100))
    }
  }

  return [...valores].toSorted((a, b) => a - b).map((c) => c / 100)
}

function maiorEntradaQueCabe(limites, piso, avaliar, cabe) {
  const fim = Math.round(piso.entrada * 100)
  for (let c = Math.round(limites.maximo * 100); c > fim; c--) {
    const opcao = avaliar(c / 100)
    if (cabe(opcao)) return opcao
  }
  return piso
}

function escolherMelhor(candidatos) {
  let menorCusto = Infinity
  for (const c of candidatos) {
    if (c.custoHoje < menorCusto) menorCusto = c.custoHoje
  }
  const empatados = candidatos.filter((c) => c.custoHoje - menorCusto < 1)
  return empatados.reduce((melhor, atual) =>
    atual.entrada < melhor.entrada ? atual : melhor,
  )
}

function montarPontosTabela({
  preco,
  minimo,
  maximo,
  limiarDegrau,
  recomendada,
  aVista,
  avaliar,
  financiamentoViavel,
  cabe,
}) {
  const mapa = new Map()
  const adicionar = (opcao) => {
    if (!opcao) return
    const chave = `${opcao.aVista ? 'V' : 'F'}:${Math.round(opcao.entrada * 100)}`
    if (!mapa.has(chave)) mapa.set(chave, opcao)
  }

  if (financiamentoViavel) {
    adicionar(avaliar(minimo))
    for (const pct of [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]) {
      const e = arredondarReais(preco * pct)
      if (e >= minimo && e <= maximo) adicionar(avaliar(e))
    }
    if (
      limiarDegrau !== null &&
      limiarDegrau >= minimo &&
      limiarDegrau <= maximo
    ) {
      adicionar(avaliar(limiarDegrau))
    }
    adicionar(avaliar(maximo))
  }
  adicionar(recomendada)
  adicionar(aVista)

  return [...mapa.values()].filter(cabe).toSorted((a, b) => {
    if (a.aVista !== b.aVista) return a.aVista ? 1 : -1
    return a.entrada - b.entrada
  })
}

function resolverLimiarDegrau(preco, degrau) {
  const valido =
    Boolean(degrau) &&
    Number.isFinite(degrau.aPartirDePct) &&
    degrau.aPartirDePct > 0 &&
    degrau.aPartirDePct < 1 &&
    Number.isFinite(degrau.taxaMensal) &&
    degrau.taxaMensal >= 0
  return valido ? arredondarCimaCentavo(preco * degrau.aPartirDePct) : null
}

function criarOpcaoAVista(preco, disponivel, descontoAVista, tetoCaixa) {
  const valorAVista = arredondarReais(preco * (1 - descontoAVista))
  if (valorAVista > tetoCaixa) return null
  return {
    entrada: valorAVista,
    entradaPct: 1,
    financiado: 0,
    iof: 0,
    principal: 0,
    parcela: 0,
    parcelaMaior: 0,
    totalPago: valorAVista,
    juros: 0,
    custoHoje: valorAVista,
    sobraInvestida: arredondarReais(disponivel - valorAVista),
    taxaMensal: 0,
    cetAnual: 0,
    aVista: true,
  }
}

function motivoInviavel(minimoPor) {
  if (minimoPor === 'parcela') {
    return 'Com essa parcela máxima, a entrada necessária passa do dinheiro disponível além da reserva.'
  }
  if (minimoPor === 'banco') {
    return 'O dinheiro disponível além da reserva não cobre a entrada mínima exigida.'
  }
  return 'Não há combinação viável com os limites informados.'
}

function criarAvaliadorFinanciado(
  motor,
  {
    preco,
    disponivel,
    prazo,
    tarifas,
    taxaParaEntrada,
    taxaAplicacao,
    isento,
    dataCompra,
    incluirIOF,
  },
) {
  const cache = new Map()
  const descontoPorMes = Array.from({ length: prazo + 1 }, (_, mes) =>
    motor.valorPresenteLiquido([{ valor: 1, mes }], taxaAplicacao, {
      isento,
      dataAplicacao: dataCompra,
    }),
  )
  return (entrada) => {
    const chave = Math.round(entrada * 100)
    if (cache.has(chave)) return cache.get(chave)
    const e = chave / 100
    const financiado = arredondarReais(preco - e)
    const taxa = taxaParaEntrada(e)
    const emp = motor.simularEmprestimo({
      valor: financiado,
      prazo,
      taxaMensal: taxa,
      tarifas,
      cobranca: 'financiado',
      iof: incluirIOF ? null : 0,
    })
    const vplParcelas = fluxosDoEmprestimo(emp).reduce(
      (soma, { valor, mes }) => soma + valor * descontoPorMes[mes],
      0,
    )
    const opcao = {
      entrada: e,
      entradaPct: e / preco,
      financiado,
      iof: emp.iof,
      principal: emp.principal,
      parcela: emp.parcela,
      parcelaMaior: Math.max(emp.parcela, emp.ultimaParcela),
      totalPago: arredondarReais(e + emp.totalPago),
      juros: arredondarReais(emp.totalPago - emp.principal),
      custoHoje: arredondarReais(e + vplParcelas),
      sobraInvestida: arredondarReais(disponivel - e),
      taxaMensal: taxa,
      cetAnual: emp.cet.anual,
      aVista: false,
    }
    cache.set(chave, opcao)
    return opcao
  }
}

function resultadoInviavel(motivo, extras = {}) {
  return {
    viavel: false,
    motivo,
    limites: null,
    recomendada: null,
    minima: null,
    maxima: null,
    aVista: null,
    taxaReferenciaMensal: null,
    economiaPorMil: 0,
    taxaEquilibrioMensal: null,
    pontos: [],
    ...extras,
  }
}

function normalizarOpcoes(params) {
  return {
    preco: params.preco,
    disponivel: params.disponivel,
    reserva: params.reserva ?? 0,
    parcelaMaxima: params.parcelaMaxima,
    entradaMinimaPct: params.entradaMinimaPct ?? 0,
    taxaMensal: params.taxaMensal,
    prazo: params.prazo,
    degrau: params.degrau ?? null,
    tarifas: params.tarifas ?? 0,
    descontoAVista: params.descontoAVista ?? 0,
    cdiAnual: params.cdiAnual,
    percentualCDI: params.percentualCDI ?? 1,
    cdiPorMes: params.cdiPorMes,
    isento: params.isento ?? false,
    dataCompra: params.dataCompra ?? new Date(),
    incluirIOF: params.incluirIOF ?? true,
  }
}

function simularEntrada(params) {
  const {
    preco,
    disponivel,
    reserva,
    parcelaMaxima,
    entradaMinimaPct,
    taxaMensal,
    prazo,
    degrau,
    tarifas,
    descontoAVista,
    cdiAnual,
    percentualCDI,
    cdiPorMes,
    isento,
    dataCompra,
    incluirIOF,
  } = normalizarOpcoes(params)
  const erro = validarParametrosEntrada({
    preco,
    disponivel,
    reserva,
    taxaMensal,
    prazo,
    entradaMinimaPct,
    tarifas,
    descontoAVista,
  })
  if (erro) return resultadoInviavel(erro)

  const motor = motorEntrada()
  const taxaAplicacao = Array.isArray(cdiPorMes)
    ? cdiPorMes.map((cdi) => motor.taxaMensalDoCDI(cdi, percentualCDI))
    : motor.taxaMensalDoCDI(cdiAnual, percentualCDI)

  const limiarDegrau = resolverLimiarDegrau(preco, degrau)
  if (limiarDegrau !== null && degrau.taxaMensal > taxaMensal) {
    return resultadoInviavel(
      'A taxa com entrada maior precisa ser menor ou igual à taxa principal.',
    )
  }
  const taxaParaEntrada = (entrada) =>
    limiarDegrau !== null && entrada >= limiarDegrau
      ? degrau.taxaMensal
      : taxaMensal

  const avaliar = criarAvaliadorFinanciado(motor, {
    preco,
    disponivel,
    prazo,
    tarifas,
    taxaParaEntrada,
    taxaAplicacao,
    isento,
    dataCompra,
    incluirIOF,
  })

  const parcelasPorCentavo = new Map()
  const parcelaMaiorEm = (entrada) => {
    const chave = Math.round(entrada * 100)
    if (!parcelasPorCentavo.has(chave)) {
      const emp = motor.simularEmprestimo({
        valor: arredondarReais(preco - chave / 100),
        prazo,
        taxaMensal: taxaParaEntrada(chave / 100),
        tarifas,
        cobranca: 'financiado',
        iof: incluirIOF ? null : 0,
      })
      parcelasPorCentavo.set(chave, Math.max(emp.parcela, emp.ultimaParcela))
    }
    return parcelasPorCentavo.get(chave)
  }
  const limites = resolverLimites({
    preco,
    disponivel,
    reserva,
    parcelaMaxima,
    entradaMinimaPct,
    limiarDegrau,
    busca: {
      parcelaEm: parcelaMaiorEm,
      estimativaEm: (entrada) =>
        estimarParcela(motor, {
          financiado: preco - entrada,
          tarifas,
          taxaMensal: taxaParaEntrada(entrada),
          prazo,
          incluirIOF,
        }),
    },
  })
  const resumoLimites = {
    minimo: limites.minimo,
    maximo: limites.maximo,
    minimoPor: limites.minimoPor,
    maximoPor: limites.maximoPor,
  }

  const aVista = criarOpcaoAVista(
    preco,
    disponivel,
    descontoAVista,
    limites.tetoCaixa,
  )
  const financiamentoViavel =
    limites.minimo !== null && limites.minimo <= limites.maximo
  const economiaNaTaxa = (taxa) =>
    calcularEconomiaPorMil(motor, {
      prazo,
      taxaMensal: taxa,
      taxaAplicacao,
      isento,
      dataCompra,
      incluirIOF,
    })
  const taxaEquilibrioMensal = calcularTaxaEquilibrioMensal(motor, {
    prazo,
    taxaAplicacao,
    isento,
    dataCompra,
    incluirIOF,
  })

  if (!financiamentoViavel && !aVista) {
    return resultadoInviavel(motivoInviavel(limites.minimoPor), {
      limites: resumoLimites,
      taxaReferenciaMensal: taxaMensal,
      economiaPorMil: economiaNaTaxa(taxaMensal),
      taxaEquilibrioMensal,
    })
  }

  const comTeto = Number.isFinite(parcelaMaxima) && parcelaMaxima > 0
  const cabe = (o) => !comTeto || o.aVista || o.parcelaMaior <= parcelaMaxima
  const candidatos = financiamentoViavel
    ? gerarEntradasGrade(limites.minimo, limites.maximo, limiarDegrau)
        .map(avaliar)
        .filter(cabe)
    : []
  if (aVista) candidatos.push(aVista)

  const financiados = candidatos.filter((c) => !c.aVista)
  if (candidatos.length === 0) {
    return resultadoInviavel(motivoInviavel('parcela'), {
      limites: resumoLimites,
      taxaReferenciaMensal: taxaMensal,
      economiaPorMil: economiaNaTaxa(taxaMensal),
      taxaEquilibrioMensal,
    })
  }
  const recomendada = escolherMelhor(candidatos)
  const minima = financiados[0] ?? aVista
  const maxima =
    financiados.length > 0
      ? maiorEntradaQueCabe(limites, financiados.at(-1), avaliar, cabe)
      : aVista
  let taxaReferenciaMensal = taxaMensal
  if (!recomendada.aVista) taxaReferenciaMensal = recomendada.taxaMensal
  else if (financiados.length > 0) taxaReferenciaMensal = maxima.taxaMensal
  const pontos = montarPontosTabela({
    preco,
    minimo: limites.minimo,
    maximo: limites.maximo,
    limiarDegrau,
    recomendada,
    aVista,
    avaliar,
    financiamentoViavel,
    cabe,
  })

  return {
    viavel: true,
    motivo: null,
    limites: resumoLimites,
    recomendada,
    minima,
    maxima,
    aVista,
    taxaReferenciaMensal,
    economiaPorMil: economiaNaTaxa(taxaReferenciaMensal),
    taxaEquilibrioMensal,
    pontos,
  }
}

const entradaIdeal = {
  simularEntrada,
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = entradaIdeal
}

if (typeof window !== 'undefined') {
  Object.assign(window, entradaIdeal)
}

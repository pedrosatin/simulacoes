// tabelaSAC e tabelaPrice como estavam antes da opção amortizacoesExtras,
// copiadas da master. Os testes comparam a versão atual, sem extras, com
// esta: a calculadora de financiamento depende de a saída não mudar.
// Só para testes; não vai para o site.

function emCentavos(valor) {
  return Math.round(valor * 100)
}

/** Lança RangeError para entradas que não formam um financiamento. */
function validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal) {
  const naoNegativo = (x) => Number.isFinite(x) && x >= 0
  if (!naoNegativo(principal)) throw new RangeError('principal inválido')
  if (!naoNegativo(taxaMensal)) throw new RangeError('taxa mensal inválida')
  if (!(Number.isInteger(n) && n >= 1)) throw new RangeError('prazo inválido')
  if (!naoNegativo(custoMensal)) throw new RangeError('custo mensal inválido')
  if (!naoNegativo(trMensal)) throw new RangeError('TR mensal inválida')
}

/**
 * Monta a tabela mês a mês. `passo(mes, saldo)` devolve, em centavos, os
 * juros e a amortização do mês a partir do saldo anterior, já corrigido pela
 * TR quando houver.
 */
function montarTabela(principal, n, custoMensal, trMensal, passo) {
  const custo = emCentavos(custoMensal)
  let saldo = emCentavos(principal)
  let totalJuros = 0
  let totalAmortizado = 0
  let totalCorrecao = 0
  const parcelas = []

  for (let mes = 1; mes <= n; mes++) {
    const correcao = Math.round(saldo * trMensal)
    saldo += correcao
    totalCorrecao += correcao
    const { juros, amortizacao } = passo(mes, saldo)
    saldo -= amortizacao
    totalJuros += juros
    totalAmortizado += amortizacao
    parcelas.push({
      mes,
      juros: juros / 100,
      amortizacao: amortizacao / 100,
      prestacao: (juros + amortizacao) / 100,
      custo: custo / 100,
      parcela: (juros + amortizacao + custo) / 100,
      saldo: saldo / 100,
      ...(trMensal > 0 && { correcao: correcao / 100 }),
    })
  }

  const totalCustos = custo * n
  return {
    parcelas,
    totalJuros: totalJuros / 100,
    totalAmortizado: totalAmortizado / 100,
    totalCustos: totalCustos / 100,
    totalPago: (totalAmortizado + totalJuros + totalCustos) / 100,
    ...(trMensal > 0 && { totalCorrecao: totalCorrecao / 100 }),
  }
}

/**
 * SAC (Sistema de Amortização Constante): amortização P / n todo mês, juros
 * sobre o saldo devedor e prestação decrescente.
 * A amortização é P / n arredondada ao centavo; a última quita o que sobrar.
 * Com TR, é o saldo corrigido dividido pelas parcelas que faltam.
 */
function tabelaSAC(
  principal,
  taxaMensal,
  n,
  { custoMensal = 0, trMensal = 0 } = {},
) {
  validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal)
  const fixa = Math.round(emCentavos(principal) / n)
  return montarTabela(principal, n, custoMensal, trMensal, (mes, saldo) => {
    const quota = trMensal > 0 ? Math.round(saldo / (n - mes + 1)) : fixa
    return {
      juros: Math.round(saldo * taxaMensal),
      amortizacao: mes === n ? saldo : Math.min(quota, saldo),
    }
  })
}

/**
 * Prestação da Tabela Price, sem arredondar: P × i / (1 − (1 + i)^−n).
 * Com taxa zero, P / n.
 */
function prestacaoPrice(principal, taxaMensal, n) {
  if (taxaMensal === 0) return principal / n
  return (principal * taxaMensal) / -Math.expm1(-n * Math.log1p(taxaMensal))
}

/**
 * Tabela Price (sistema francês): prestação constante e amortização
 * crescente.
 * O saldo de cada mês sai da fórmula fechada (valor presente das prestações
 * que faltam), arredondado ao centavo, e os juros são a prestação menos a
 * queda do saldo. Assim o arredondamento da prestação não se acumula em
 * prazos longos (a recorrência mês a mês amplia meio centavo por
 * ((1 + i)^n − 1) / i). Os juros de cada linha ficam a menos de 2 centavos
 * de saldo × taxa.
 * Com TR não há fórmula fechada para o saldo: a cada mês a prestação é
 * recalculada pelo saldo corrigido e pelo prazo restante, o que também
 * absorve o arredondamento.
 */
function tabelaPrice(
  principal,
  taxaMensal,
  n,
  { custoMensal = 0, trMensal = 0 } = {},
) {
  validarFinanciamento(principal, taxaMensal, n, custoMensal, trMensal)
  // Sem juros, os dois sistemas são o mesmo parcelamento.
  if (taxaMensal === 0) {
    return tabelaSAC(principal, 0, n, { custoMensal, trMensal })
  }

  if (trMensal > 0) {
    return montarTabela(principal, n, custoMensal, trMensal, (mes, saldo) => {
      const juros = Math.round(saldo * taxaMensal)
      if (mes === n) return { juros, amortizacao: saldo }
      const prestacao = Math.round(
        prestacaoPrice(saldo, taxaMensal, n - mes + 1),
      )
      return { juros, amortizacao: Math.min(prestacao - juros, saldo) }
    })
  }

  const inicial = emCentavos(principal)
  const prestacao = Math.round(prestacaoPrice(inicial, taxaMensal, n))
  const fator = (meses) => -Math.expm1(-meses * Math.log1p(taxaMensal))
  const total = fator(n)

  return montarTabela(principal, n, custoMensal, 0, (mes, saldo) => {
    if (mes === n) {
      return { juros: Math.round(saldo * taxaMensal), amortizacao: saldo }
    }
    const novoSaldo = Math.round((inicial * fator(n - mes)) / total)
    const amortizacao = saldo - novoSaldo
    return { juros: Math.max(0, prestacao - amortizacao), amortizacao }
  })
}

module.exports = { tabelaSAC, tabelaPrice }

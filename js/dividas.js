// Quitação de várias dívidas com um orçamento fixo por mês: avalanche e bola
// de neve. Funções puras, no navegador (globais via <script>) e no Jest
// (module.exports), como js/financeiro.js.
//
// Convenções:
// - Entradas em reais e juros em fração ao mês (0,12 é 12% a.m.). As contas
//   são feitas em centavos inteiros e os juros de cada dívida são
//   arredondados ao centavo todo mês.
// - A cada mês: (1) o saldo de cada dívida recebe os juros; (2) cada uma
//   recebe o pagamento mínimo, limitado ao saldo; (3) o que resta do
//   orçamento vai para a dívida-alvo e, se ela quitar, o restante segue para
//   o próximo alvo no mesmo mês. O mínimo de uma dívida quitada passa a fazer
//   parte da sobra.
// - Avalanche: o alvo é a dívida de maior juros; no empate, a de menor saldo.
// - Bola de neve: o alvo é a dívida de menor saldo e continua sendo até
//   quitar; no empate, a de maior juros.
// - O saldo que decide o alvo é o do começo do mês, antes dos juros: no
//   primeiro mês, o saldo informado.
// - Empate nos dois critérios: vale a ordem da lista.

const ESTRATEGIAS = ['avalanche', 'bola-de-neve']
const MESES_MAXIMOS = 600 // 50 anos

// Saldo (em centavos) a partir do qual a simulação para antes do teto: a
// dívida já cresceu sem controle e os centavos perderiam a exatidão.
const SALDO_LIMITE = 1e14

const emCentavos = (reais) => Math.round(reais * 100)
const emReais = (centavos) => centavos / 100
// toFixed(6) tira o ruído binário antes de arredondar: 10.625 centavos a
// 0,24% dão 25,5 centavos, que viram 26, e não 25 por ser 25,4999... na memória.
const jurosDoMes = (saldo, taxa) =>
  Math.round(Number((saldo * taxa).toFixed(6)))

/**
 * Quanto os mínimos pedem no primeiro mês: cada um limitado ao saldo já com
 * os juros. Nos meses seguintes essa soma nunca aumenta.
 */
function somaDosMinimos(dividas) {
  return emReais(
    dividas.reduce((soma, { saldo, juros, minimo }) => {
      const centavos = emCentavos(saldo)
      const devido = centavos + jurosDoMes(centavos, juros)
      return soma + Math.min(emCentavos(minimo), devido)
    }, 0),
  )
}

/** Índices das dívidas cujo mínimo não cobre nem os juros do primeiro mês. */
function minimosAbaixoDosJuros(dividas) {
  return dividas.flatMap(({ saldo, juros, minimo }, indice) =>
    emCentavos(minimo) < jurosDoMes(emCentavos(saldo), juros) ? [indice] : [],
  )
}

function escolherAlvo(abertas, estrategia) {
  const comparar =
    estrategia === 'avalanche'
      ? (a, b) => b.juros - a.juros || a.saldoInicial - b.saldoInicial
      : (a, b) => a.saldoInicial - b.saldoInicial || b.juros - a.juros
  // toSorted é estável: no empate total fica a ordem da lista.
  return abertas.toSorted(comparar)[0]
}

/**
 * Simula mês a mês a quitação de `dividas` ([{ nome, saldo, juros, minimo }])
 * pagando `orcamento` por mês, pela estratégia 'avalanche' ou 'bola-de-neve'.
 *
 * Devolve:
 * - `quitado`: se tudo foi quitado em até `maxMeses` meses;
 * - `meses`: em quantos meses, ou null se não quitou;
 * - `mesesSimulados`, `totalJuros` e `totalPago` do período simulado;
 * - `ordem`: [{ indice, nome, mes, juros, pago }] na ordem de quitação;
 * - `abertas`: [{ indice, nome, saldo }] que sobraram sem quitar;
 * - `linhaDoTempo`: [{ mes, pago, juros, saldo, quitadas: [nome] }].
 *
 * Lança RangeError se o orçamento não cobrir os mínimos.
 */
function simularQuitacao(
  dividas,
  orcamento,
  estrategia,
  { maxMeses = MESES_MAXIMOS } = {},
) {
  if (!ESTRATEGIAS.includes(estrategia)) {
    throw new RangeError(`Estratégia desconhecida: ${estrategia}`)
  }
  const disponivelPorMes = emCentavos(orcamento)
  if (disponivelPorMes < emCentavos(somaDosMinimos(dividas))) {
    throw new RangeError('O orçamento não cobre os mínimos')
  }

  const contas = dividas.map((divida, indice) => ({
    indice,
    nome: divida.nome,
    juros: divida.juros,
    saldo: emCentavos(divida.saldo),
    minimo: emCentavos(divida.minimo),
    totalJuros: 0,
    totalPago: 0,
  }))
  const ordem = []
  const linhaDoTempo = []
  let totalJuros = 0
  let totalPago = 0
  let abertas = contas.filter((conta) => conta.saldo > 0)
  let alvo = null
  let mes = 0

  while (
    abertas.length > 0 &&
    mes < maxMeses &&
    abertas.every((conta) => conta.saldo < SALDO_LIMITE)
  ) {
    mes += 1
    let jurosNoMes = 0
    let pagoNoMes = 0
    let disponivel = disponivelPorMes
    const quitadas = []

    const pagar = (conta, valor) => {
      const pagamento = Math.min(valor, conta.saldo)
      if (pagamento <= 0) return 0
      conta.saldo -= pagamento
      conta.totalPago += pagamento
      pagoNoMes += pagamento
      if (!(conta.saldo > 0)) {
        quitadas.push(conta.nome)
        ordem.push({
          indice: conta.indice,
          nome: conta.nome,
          mes,
          juros: emReais(conta.totalJuros),
          pago: emReais(conta.totalPago),
        })
      }
      return pagamento
    }

    for (const conta of abertas) {
      conta.saldoInicial = conta.saldo
      const juros = jurosDoMes(conta.saldo, conta.juros)
      conta.saldo += juros
      conta.totalJuros += juros
      jurosNoMes += juros
    }
    for (const conta of abertas) disponivel -= pagar(conta, conta.minimo)

    let restantes = abertas.filter((conta) => conta.saldo > 0)
    while (disponivel > 0 && restantes.length > 0) {
      if (!alvo || alvo.saldo === 0) alvo = escolherAlvo(restantes, estrategia)
      disponivel -= pagar(alvo, disponivel)
      restantes = restantes.filter((conta) => conta.saldo > 0)
    }
    abertas = restantes

    totalJuros += jurosNoMes
    totalPago += pagoNoMes
    linhaDoTempo.push({
      mes,
      pago: emReais(pagoNoMes),
      juros: emReais(jurosNoMes),
      saldo: emReais(abertas.reduce((soma, conta) => soma + conta.saldo, 0)),
      quitadas,
    })
  }

  const quitado = abertas.length === 0
  return {
    estrategia,
    quitado,
    meses: quitado ? mes : null,
    mesesSimulados: mes,
    totalJuros: emReais(totalJuros),
    totalPago: emReais(totalPago),
    ordem,
    abertas: abertas.map(({ indice, nome, saldo }) => ({
      indice,
      nome,
      saldo: emReais(saldo),
    })),
    linhaDoTempo,
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    ESTRATEGIAS,
    MESES_MAXIMOS,
    somaDosMinimos,
    minimosAbaixoDosJuros,
    simularQuitacao,
  }
}

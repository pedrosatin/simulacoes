// FGTS: depósito mensal, saque-aniversário e projeção do saldo nas duas
// sistemáticas de saque (Lei 8.036/1990). Funções puras, no navegador
// (globais via <script>) e no Jest (module.exports), como js/financeiro.js.
//
// Convenções:
// - Valores em reais; as contas são feitas em centavos inteiros e os juros
//   de cada mês são arredondados ao centavo.
// - Taxas em fração: a TR de 0,17% a.m. é 0,0017.
// - O mês 0 é o mês de hoje, e o saldo informado é o saldo de hoje. O mês k
//   é o mês de calendário k meses depois. A cada mês, nesta ordem:
//   (1) no mês de aniversário, o saque-aniversário sai do saldo do começo do
//       mês (art. 20-D: saldo "apurado na data do débito");
//   (2) o saldo recebe TR + 3% a.a. (art. 13), sem o valor sacado;
//   (3) entra o depósito do mês (art. 15) e, em dezembro, o do 13º;
//   (4) em agosto entra a distribuição de resultados, se informada, sobre o
//       saldo de 31 de dezembro do ano anterior (art. 13, § 5º).
// - São duas contas: a do emprego atual, que recebe os depósitos, e as de
//   empregos anteriores. O saque-aniversário incide sobre a soma delas (art.
//   20-D, I); a demissão no saque-rescisão libera só a do contrato atual (art.
//   20, I).
// - A multa rescisória é de 40% de todos os depósitos do contrato atual,
//   corrigidos e com juros, sem descontar os saques e sem a distribuição de
//   resultados (art. 18, § 1º, e art. 13, § 7º). Parte do "valor para fins
//   rescisórios" do extrato; sem ele, do saldo da conta atual.

/** Percentual do depósito mensal sobre a remuneração, por tipo de vínculo. */
const VINCULOS = {
  // Lei 8.036/1990, art. 15.
  clt: { fgts: 0.08, indenizacao: 0 },
  // Lei 8.036/1990, art. 15, § 7º.
  aprendiz: { fgts: 0.02, indenizacao: 0 },
  // LC 150/2015, art. 34, IV e V: 8% de FGTS e 3,2% de indenização
  // compensatória, que substitui a multa de 40% (art. 22).
  domestico: { fgts: 0.08, indenizacao: 0.032 },
}

const MULTA_RESCISORIA = 0.4 // Lei 8.036/1990, art. 18, § 1º
const JUROS_ANUAIS = 0.03 // Lei 8.036/1990, art. 13
const JUROS_MENSAIS = Math.pow(1 + JUROS_ANUAIS, 1 / 12) - 1 // 0,2466% a.m.

/**
 * Anexo da Lei 8.036/1990 (Lei 13.932/2019): faixas de saldo, alíquota e
 * parcela adicional do saque-aniversário. `ate` é o limite superior da
 * faixa, em reais, inclusive.
 */
const FAIXAS_SAQUE_ANIVERSARIO = [
  { ate: 500, aliquota: 0.5, adicional: 0 },
  { ate: 1000, aliquota: 0.4, adicional: 50 },
  { ate: 5000, aliquota: 0.3, adicional: 150 },
  { ate: 10000, aliquota: 0.2, adicional: 650 },
  { ate: 15000, aliquota: 0.15, adicional: 1150 },
  { ate: 20000, aliquota: 0.1, adicional: 1900 },
  { ate: Infinity, aliquota: 0.05, adicional: 2900 },
]

// Volta ao saque-rescisão: no 1º dia do 25º mês após o pedido (art. 20-C,
// § 1º, I).
const MESES_PARA_VOLTAR = 25

const SEM_SAQUE = { saque: 0, aliquota: 0, adicional: 0 }

const centavosFGTS = (reais) => Math.round(reais * 100)
const reaisFGTS = (centavos) => centavos / 100
// toFixed(6) tira o ruído binário antes de arredondarFGTS o meio centavo.
const arredondarFGTS = (centavos) => Math.round(Number(centavos.toFixed(6)))

/**
 * Depósito mensal sobre `salario` para o vínculo: { fgts, indenizacao,
 * total }, em reais. A indenização compensatória só existe para o
 * doméstico e vai para uma subconta separada do saldo do FGTS.
 */
function depositoMensal(salario, vinculo = 'clt') {
  const regra = VINCULOS[vinculo]
  if (!regra) throw new Error(`Vínculo desconhecido: ${vinculo}`)
  const base = centavosFGTS(salario)
  const fgts = arredondarFGTS(base * regra.fgts)
  const indenizacao = arredondarFGTS(base * regra.indenizacao)
  return {
    fgts: reaisFGTS(fgts),
    indenizacao: reaisFGTS(indenizacao),
    total: reaisFGTS(fgts + indenizacao),
  }
}

/** Faixa do Anexo para um saldo em centavos. */
function faixaDoSaldo(centavos) {
  return FAIXAS_SAQUE_ANIVERSARIO.find(({ ate }) => centavos <= ate * 100)
}

/**
 * Saque-aniversário de um saldo (art. 20-D): alíquota da faixa sobre o
 * saldo, mais a parcela adicional. { aliquota, adicional, valor }, com
 * o valor em reais. Saldo zero não saca nada.
 */
function saqueAniversario(saldo) {
  const centavos = centavosFGTS(saldo)
  if (!(centavos > 0)) return { aliquota: 0, adicional: 0, valor: 0 }
  const { aliquota, adicional } = faixaDoSaldo(centavos)
  const valor = arredondarFGTS(centavos * aliquota) + adicional * 100
  return { aliquota, adicional, valor: reaisFGTS(Math.min(valor, centavos)) }
}

/** Taxa de um mês de FGTS: (1 + TR) × (1 + 3% a.a. ao mês) − 1. */
function taxaMensalFGTS(trMensal = 0) {
  return (1 + trMensal) * (1 + JUROS_MENSAIS) - 1
}

/** Mês e ano de calendário `k` meses depois de (mes, ano). Mês de 1 a 12. */
function somarMeses(mes, ano, k) {
  const indice = ano * 12 + (mes - 1) + k
  return { mes: (indice % 12) + 1, ano: Math.floor(indice / 12) }
}

/**
 * Projeta o saldo mês a mês.
 *
 * entrada: { saldo, salario, vinculo, meses, mesAtual, anoAtual,
 *   trMensal, distribuicao (fração ao ano, 0 se não houver),
 *   mesAniversario (só no saque-aniversário; null no saque-rescisão),
 *   sacaNoMesAtual (true se o saque deste mês ainda não saiu) }
 *
 * Devolve { linhas, saldo, totalSacado }, com uma linha por mês (o mês 0 só
 * aparece se houver saque nele): { k, mes, ano, saque, juros, deposito,
 * distribuicao, saldo }.
 */
function projetarSaldo({
  saldo,
  salario,
  vinculo = 'clt',
  meses,
  mesAtual,
  anoAtual,
  trMensal = 0,
  distribuicao = 0,
  mesAniversario = null,
  sacaNoMesAtual = false,
}) {
  const taxa = taxaMensalFGTS(trMensal)
  const deposito = centavosFGTS(depositoMensal(salario, vinculo).fgts)
  let atual = centavosFGTS(saldo)
  // Saldo de 31/12 para a distribuição. Antes do primeiro dezembro
  // projetado, vale o saldo de hoje.
  let saldoDezembro = atual
  let totalSacado = 0
  const linhas = []

  const sacar = () => {
    const { valor, aliquota, adicional } = saqueAniversario(reaisFGTS(atual))
    const centavos = centavosFGTS(valor)
    atual -= centavos
    totalSacado += centavos
    return { saque: centavos, aliquota, adicional }
  }

  if (mesAniversario === mesAtual && sacaNoMesAtual) {
    const { saque, aliquota, adicional } = sacar()
    linhas.push({
      k: 0,
      mes: mesAtual,
      ano: anoAtual,
      saque: reaisFGTS(saque),
      aliquota,
      adicional,
      juros: 0,
      deposito: 0,
      distribuicao: 0,
      saldo: reaisFGTS(atual),
    })
    // Adesão em dezembro: o saldo de 31/12 já é o de depois do saque.
    if (mesAtual === 12) saldoDezembro = atual
  }

  for (let k = 1; k <= meses; k += 1) {
    const { mes, ano } = somarMeses(mesAtual, anoAtual, k)
    const { saque, aliquota, adicional } =
      mes === mesAniversario ? sacar() : SEM_SAQUE
    const juros = arredondarFGTS(atual * taxa)
    const depositado = mes === 12 ? 2 * deposito : deposito
    atual += juros + depositado
    let credito = 0
    if (mes === 8 && distribuicao > 0) {
      credito = arredondarFGTS(saldoDezembro * distribuicao)
      atual += credito
    }
    if (mes === 12) saldoDezembro = atual
    linhas.push({
      k,
      mes,
      ano,
      saque: reaisFGTS(saque),
      aliquota,
      adicional,
      juros: reaisFGTS(juros),
      deposito: reaisFGTS(depositado),
      distribuicao: reaisFGTS(credito),
      saldo: reaisFGTS(atual),
    })
  }

  return {
    linhas,
    saldo: reaisFGTS(atual),
    totalSacado: reaisFGTS(totalSacado),
  }
}

/**
 * Mês e ano em que vale a volta ao saque-rescisão pedida em (mes, ano):
 * o 1º dia do 25º mês seguinte (art. 20-C, § 1º, I).
 */
function retornoAoSaqueRescisao(mes, ano) {
  return somarMeses(mes, ano, MESES_PARA_VOLTAR)
}

/**
 * O que cada sistemática libera numa demissão sem justa causa. `saldoAtual` e
 * `saldoOutras` são as contas no saque-rescisão (emprego atual e anteriores);
 * `saldoAniversario`, a soma das contas do optante; `base`, o valor para fins
 * rescisórios.
 */
function demissaoSemJustaCausa({
  saldoAtual,
  saldoOutras = 0,
  saldoAniversario,
  base,
}) {
  const multa = arredondarFGTS(centavosFGTS(base) * MULTA_RESCISORIA)
  const atual = centavosFGTS(saldoAtual)
  const outras = centavosFGTS(saldoOutras)
  const aniversario = centavosFGTS(saldoAniversario)
  return {
    multa: reaisFGTS(multa),
    // Sai a conta do contrato atual; as anteriores continuam retidas
    // (art. 20, I).
    rescisao: {
      saldo: reaisFGTS(atual + outras),
      sacavel: reaisFGTS(atual + multa),
      retido: reaisFGTS(outras),
    },
    // Optante: só a multa (art. 20-D, § 7º); o saldo fica nas contas.
    aniversario: {
      saldo: reaisFGTS(aniversario),
      sacavel: reaisFGTS(multa),
      retido: reaisFGTS(aniversario),
    },
  }
}

const somarReais = (a, b) => reaisFGTS(centavosFGTS(a) + centavosFGTS(b))

/**
 * Compara as duas sistemáticas no mesmo horizonte.
 *
 * entrada: { salario, vinculo, saldo (conta do emprego atual), saldoOutras
 *   (contas de empregos anteriores), baseRescisoria (valor para fins
 *   rescisórios; null usa `saldo`), mesAtual, anoAtual, mesAniversario,
 *   anos, optante, trMensal, distribuicao }
 *
 * `optante` diz se a pessoa já está no saque-aniversário: nesse caso, o saque
 * do mês atual, se for o do aniversário, já saiu. Quem adere ainda no mês do
 * aniversário saca neste mesmo mês.
 *
 * Devolve { deposito, rescisao, aniversario, adesao, porAno, final,
 * proximoSaque, retorno }:
 * - rescisao: as projeções { atual, outras } e o saldo somado no fim;
 * - aniversario: a projeção da soma das contas (projetarSaldo);
 * - adesao: o saque feito hoje, com a situação logo depois dele, ou null;
 * - porAno: [{ ano, mes, anoCalendario, saque, sacadoAcumulado,
 *   saldoAniversario, saldoRescisao, demissao }] no fim de cada ano. O saque
 *   da adesão fica fora do 1º ano e entra no acumulado;
 * - final: a demissão no fim do horizonte, com o total sacado antes;
 * - proximoSaque: o primeiro saque projetado, com o prazo para sacar;
 * - retorno: quando vale a volta ao saque-rescisão pedida hoje.
 */
function compararModalidades({
  salario,
  vinculo = 'clt',
  saldo,
  saldoOutras = 0,
  baseRescisoria = null,
  mesAtual,
  anoAtual,
  mesAniversario,
  anos,
  optante = false,
  trMensal = 0,
  distribuicao = 0,
}) {
  const meses = anos * 12
  const comum = { salario, vinculo, meses, mesAtual, anoAtual, trMensal }
  const saldoBase = baseRescisoria ?? saldo
  const atual = projetarSaldo({ ...comum, saldo, distribuicao })
  // As contas anteriores rendem e recebem lucro, mas não recebem depósitos.
  const outras = projetarSaldo({
    ...comum,
    salario: 0,
    saldo: saldoOutras,
    distribuicao,
  })
  const rescisao = {
    atual,
    outras,
    saldo: somarReais(atual.saldo, outras.saldo),
  }
  const aniversario = projetarSaldo({
    ...comum,
    saldo: somarReais(saldo, saldoOutras),
    distribuicao,
    mesAniversario,
    sacaNoMesAtual: !optante,
  })
  // Base da multa: os depósitos corrigidos, sem saques e sem distribuição.
  const base = projetarSaldo({ ...comum, saldo: saldoBase })

  const linhaDoMes = (projecao, k) => projecao.linhas.find((l) => l.k === k)

  const imediato = linhaDoMes(aniversario, 0)
  const adesao =
    imediato && imediato.saque > 0
      ? {
          mes: imediato.mes,
          ano: imediato.ano,
          saque: imediato.saque,
          saldoAniversario: imediato.saldo,
          saldoRescisao: somarReais(saldo, saldoOutras),
          demissao: demissaoSemJustaCausa({
            saldoAtual: saldo,
            saldoOutras,
            saldoAniversario: imediato.saldo,
            base: saldoBase,
          }),
        }
      : null

  const porAno = []
  let sacadoAcumulado = adesao ? centavosFGTS(adesao.saque) : 0
  for (let ano = 1; ano <= anos; ano += 1) {
    const k = ano * 12
    const saque = aniversario.linhas
      .filter((l) => l.k > k - 12 && l.k <= k)
      .reduce((soma, l) => soma + centavosFGTS(l.saque), 0)
    sacadoAcumulado += saque
    const fim = linhaDoMes(atual, k)
    const saldoOutrasNoFim = linhaDoMes(outras, k).saldo
    const saldoAniversario = linhaDoMes(aniversario, k).saldo
    porAno.push({
      ano,
      mes: fim.mes,
      anoCalendario: fim.ano,
      saque: reaisFGTS(saque),
      sacadoAcumulado: reaisFGTS(sacadoAcumulado),
      saldoAniversario,
      saldoRescisao: somarReais(fim.saldo, saldoOutrasNoFim),
      demissao: demissaoSemJustaCausa({
        saldoAtual: fim.saldo,
        saldoOutras: saldoOutrasNoFim,
        saldoAniversario,
        base: linhaDoMes(base, k).saldo,
      }),
    })
  }

  const ultimo = porAno[porAno.length - 1]
  const primeiro = aniversario.linhas.find((l) => l.saque > 0)
  const proximoSaque = primeiro
    ? {
        mes: primeiro.mes,
        ano: primeiro.ano,
        valor: primeiro.saque,
        aliquota: primeiro.aliquota,
        adicional: primeiro.adicional,
        // Prazo: até o último dia útil do 2º mês seguinte (art. 20, § 24).
        prazo: somarMeses(primeiro.mes, primeiro.ano, 2),
      }
    : null

  return {
    deposito: depositoMensal(salario, vinculo),
    rescisao,
    aniversario,
    adesao,
    porAno,
    final: {
      mes: ultimo.mes,
      ano: ultimo.anoCalendario,
      sacadoAntes: ultimo.sacadoAcumulado,
      ...ultimo.demissao,
    },
    proximoSaque,
    retorno: retornoAoSaqueRescisao(mesAtual, anoAtual),
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    VINCULOS,
    MULTA_RESCISORIA,
    JUROS_MENSAIS,
    FAIXAS_SAQUE_ANIVERSARIO,
    MESES_PARA_VOLTAR,
    depositoMensal,
    saqueAniversario,
    taxaMensalFGTS,
    somarMeses,
    projetarSaldo,
    retornoAoSaqueRescisao,
    demissaoSemJustaCausa,
    compararModalidades,
  }
}

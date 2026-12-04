const {
  JUROS_MENSAIS,
  FAIXAS_SAQUE_ANIVERSARIO,
  depositoMensal,
  saqueAniversario,
  taxaMensalFGTS,
  somarMeses,
  projetarSaldo,
  retornoAoSaqueRescisao,
  demissaoSemJustaCausa,
  compararModalidades,
} = require('./fgts.js')

describe('depositoMensal', () => {
  it('CLT: 8% da remuneração (Lei 8.036, art. 15)', () => {
    expect(depositoMensal(3000, 'clt')).toEqual({
      fgts: 240,
      indenizacao: 0,
      total: 240,
    })
  })

  it('aprendiz: 2% (art. 15, § 7º)', () => {
    expect(depositoMensal(3000, 'aprendiz')).toEqual({
      fgts: 60,
      indenizacao: 0,
      total: 60,
    })
  })

  it('doméstico: 8% de FGTS e 3,2% de indenização (LC 150, art. 34)', () => {
    expect(depositoMensal(3000, 'domestico')).toEqual({
      fgts: 240,
      indenizacao: 96,
      total: 336,
    })
  })

  it('arredonda ao centavo', () => {
    // 8% de 1.518,33 = 121,4664; 3,2% = 48,58656
    expect(depositoMensal(1518.33, 'domestico')).toEqual({
      fgts: 121.47,
      indenizacao: 48.59,
      total: 170.06,
    })
  })

  it('o padrão é CLT e vínculo desconhecido lança', () => {
    expect(depositoMensal(1000).fgts).toBe(80)
    expect(() => depositoMensal(1000, 'pj')).toThrow('Vínculo desconhecido')
  })
})

describe('saqueAniversario: faixas do Anexo da Lei 8.036', () => {
  it('tem sete faixas, com alíquota mínima de 5%', () => {
    expect(FAIXAS_SAQUE_ANIVERSARIO).toHaveLength(7)
    expect(FAIXAS_SAQUE_ANIVERSARIO.at(-1)).toMatchObject({
      aliquota: 0.05,
      adicional: 2900,
    })
  })

  // [saldo, alíquota, adicional, valor]
  it.each([
    [0.01, 0.5, 0, 0.01],
    [500, 0.5, 0, 250],
    [500.01, 0.4, 50, 250],
    [1000, 0.4, 50, 450],
    [1000.01, 0.3, 150, 450],
    [5000, 0.3, 150, 1650],
    [5000.01, 0.2, 650, 1650],
    [10000, 0.2, 650, 2650],
    [10000.01, 0.15, 1150, 2650],
    [15000, 0.15, 1150, 3400],
    [15000.01, 0.1, 1900, 3400],
    [20000, 0.1, 1900, 3900],
    [20000.01, 0.05, 2900, 3900],
    [100000, 0.05, 2900, 7900],
  ])(
    'saldo de R$ %p: %p + R$ %p = R$ %p',
    (saldo, aliquota, adicional, valor) => {
      expect(saqueAniversario(saldo)).toEqual({ aliquota, adicional, valor })
    },
  )

  it('arredonda a alíquota ao centavo antes do adicional', () => {
    // 30% de 1.082,47 = 324,741 → 324,74 + 150
    expect(saqueAniversario(1082.47).valor).toBe(474.74)
    // 20% de 7.777,77 = 1.555,554 → 1.555,55 + 650
    expect(saqueAniversario(7777.77).valor).toBe(2205.55)
  })

  it('saldo zero não saca nada', () => {
    expect(saqueAniversario(0)).toEqual({ aliquota: 0, adicional: 0, valor: 0 })
  })
})

describe('taxaMensalFGTS', () => {
  it('3% a.a. capitalizados mês a mês: 0,2466% a.m.', () => {
    expect(JUROS_MENSAIS).toBeCloseTo(0.0024663, 7)
    expect(taxaMensalFGTS(0)).toBe(JUROS_MENSAIS)
  })

  it('compõe a TR com os juros', () => {
    expect(taxaMensalFGTS(0.0017)).toBeCloseTo(
      1.0017 * (1 + JUROS_MENSAIS) - 1,
      12,
    )
  })
})

describe('somarMeses e retornoAoSaqueRescisao', () => {
  it('vira o ano', () => {
    expect(somarMeses(11, 2026, 1)).toEqual({ mes: 12, ano: 2026 })
    expect(somarMeses(12, 2026, 1)).toEqual({ mes: 1, ano: 2027 })
    expect(somarMeses(3, 2027, 2)).toEqual({ mes: 5, ano: 2027 })
  })

  it('a volta vale no 1º dia do 25º mês após o pedido (art. 20-C)', () => {
    expect(retornoAoSaqueRescisao(12, 2026)).toEqual({ mes: 1, ano: 2029 })
    expect(retornoAoSaqueRescisao(1, 2027)).toEqual({ mes: 2, ano: 2029 })
    expect(retornoAoSaqueRescisao(6, 2027)).toEqual({ mes: 7, ano: 2029 })
  })
})

describe('projetarSaldo com TR zero, conta à mão', () => {
  // Saldo de R$ 1.000, salário de R$ 1.000 (depósito de R$ 80), janeiro de
  // 2027, juros de 0,246627% a.m.
  // fev: juros 1.000,00 × 0,246627% = 2,466 → 2,47; saldo 1.082,47
  // mar: juros 1.082,47 × 0,246627% = 2,670 → 2,67; saldo 1.165,14
  const BASE = {
    saldo: 1000,
    salario: 1000,
    meses: 2,
    mesAtual: 1,
    anoAtual: 2027,
  }

  it('saque-rescisão: juros e depósito, sem saque', () => {
    const r = projetarSaldo(BASE)
    expect(r.linhas).toEqual([
      expect.objectContaining({ k: 1, mes: 2, ano: 2027, juros: 2.47 }),
      expect.objectContaining({ k: 2, mes: 3, ano: 2027, juros: 2.67 }),
    ])
    expect(r.linhas.map((l) => l.saldo)).toEqual([1082.47, 1165.14])
    expect(r.totalSacado).toBe(0)
  })

  it('saque-aniversário em março: sai do saldo do começo do mês', () => {
    // mar: saque de 1.082,47 = 324,74 + 150 = 474,74; restam 607,73;
    //      juros 607,73 × 0,246627% = 1,499 → 1,50; saldo 689,23
    const r = projetarSaldo({ ...BASE, mesAniversario: 3 })
    expect(r.linhas[1]).toMatchObject({
      saque: 474.74,
      aliquota: 0.3,
      adicional: 150,
      juros: 1.5,
      deposito: 80,
      saldo: 689.23,
    })
    expect(r.totalSacado).toBe(474.74)
  })

  it('em dezembro entra também o depósito do 13º', () => {
    const r = projetarSaldo({ ...BASE, saldo: 0, mesAtual: 11, meses: 2 })
    expect(r.linhas.map((l) => l.deposito)).toEqual([160, 80])
  })

  it('o saque do mês atual só sai quando pedido', () => {
    const entrada = { ...BASE, mesAniversario: 1, meses: 0 }
    expect(projetarSaldo(entrada).linhas).toEqual([])
    const r = projetarSaldo({ ...entrada, sacaNoMesAtual: true })
    // 40% de 1.000 + 50 = 450
    expect(r.linhas).toEqual([expect.objectContaining({ k: 0, saque: 450 })])
    expect(r.saldo).toBe(550)
  })

  it('distribuição de resultados em agosto, sobre o saldo de 31/12', () => {
    // Antes do primeiro dezembro projetado vale o saldo de hoje.
    // ago: juros 2,47 e distribuição de 5% de 1.000 = 50
    const r = projetarSaldo({
      ...BASE,
      salario: 0,
      mesAtual: 7,
      meses: 1,
      distribuicao: 0.05,
    })
    expect(r.linhas[0]).toMatchObject({ juros: 2.47, distribuicao: 50 })
    expect(r.saldo).toBe(1052.47)
  })

  it('a distribuição seguinte usa o saldo de dezembro projetado', () => {
    const r = projetarSaldo({
      ...BASE,
      salario: 0,
      mesAtual: 7,
      meses: 13,
      distribuicao: 0.05,
    })
    const dezembro = r.linhas.find((l) => l.mes === 12).saldo
    const agosto = r.linhas.filter((l) => l.mes === 8)[1]
    expect(agosto.distribuicao).toBe(Math.round(dezembro * 5) / 100)
  })
})

describe('demissaoSemJustaCausa', () => {
  it('saque-rescisão libera a conta atual e a multa; optante, só a multa', () => {
    expect(
      demissaoSemJustaCausa({
        saldoAtual: 12000,
        saldoOutras: 3000,
        saldoAniversario: 7000,
        base: 10000,
      }),
    ).toEqual({
      multa: 4000,
      rescisao: { saldo: 15000, sacavel: 16000, retido: 3000 },
      aniversario: { saldo: 7000, sacavel: 4000, retido: 7000 },
    })
  })

  it('sem outras contas, nada fica retido no saque-rescisão', () => {
    const r = demissaoSemJustaCausa({
      saldoAtual: 12000,
      saldoAniversario: 7000,
      base: 10000,
    })
    expect(r.rescisao).toEqual({ saldo: 12000, sacavel: 16000, retido: 0 })
  })
})

describe('compararModalidades', () => {
  const ENTRADA = {
    salario: 3000,
    vinculo: 'clt',
    saldo: 10000,
    mesAtual: 12,
    anoAtual: 2026,
    mesAniversario: 3,
    anos: 2,
    trMensal: 0,
  }

  it('a multa é igual nas duas e ignora os saques (art. 18, § 1º)', () => {
    const r = compararModalidades(ENTRADA)
    const rescisao = r.rescisao.saldo
    expect(r.final.rescisao.saldo).toBe(rescisao)
    expect(r.final.multa).toBe(Math.round(rescisao * 40) / 100)
    expect(r.final.aniversario.sacavel).toBe(r.final.multa)
    expect(r.final.aniversario.retido).toBe(r.aniversario.saldo)
    expect(r.final.rescisao.sacavel).toBeCloseTo(rescisao + r.final.multa, 2)
  })

  it('a distribuição de resultados fica fora da base da multa', () => {
    const sem = compararModalidades(ENTRADA)
    const com = compararModalidades({ ...ENTRADA, distribuicao: 0.02 })
    expect(com.final.rescisao.saldo).toBeGreaterThan(sem.final.rescisao.saldo)
    expect(com.final.multa).toBe(sem.final.multa)
  })

  it('soma os saques por ano e no total', () => {
    const r = compararModalidades(ENTRADA)
    expect(r.porAno).toHaveLength(2)
    expect(r.porAno.map((a) => [a.mes, a.anoCalendario])).toEqual([
      [12, 2027],
      [12, 2028],
    ])
    const [primeiro, segundo] = r.porAno
    expect(primeiro.sacadoAcumulado).toBe(primeiro.saque)
    expect(segundo.sacadoAcumulado).toBeCloseTo(
      primeiro.saque + segundo.saque,
      2,
    )
    expect(r.final.sacadoAntes).toBe(r.aniversario.totalSacado)
  })

  it('o primeiro saque vem com faixa e prazo de dois meses', () => {
    const { proximoSaque } = compararModalidades(ENTRADA)
    expect(proximoSaque).toMatchObject({
      mes: 3,
      ano: 2027,
      aliquota: 0.15,
      adicional: 1150,
      prazo: { mes: 5, ano: 2027 },
    })
  })

  it('quem adere no mês do aniversário saca no mesmo mês', () => {
    const entrada = { ...ENTRADA, mesAniversario: 12 }
    const adesao = compararModalidades(entrada)
    expect(adesao.proximoSaque).toMatchObject({
      mes: 12,
      ano: 2026,
      valor: 2650,
    })
    const optante = compararModalidades({ ...entrada, optante: true })
    expect(optante.proximoSaque).toMatchObject({ mes: 12, ano: 2027 })
  })

  it('o saque da adesão fica fora do 1º ano e entra no acumulado', () => {
    const r = compararModalidades({ ...ENTRADA, mesAniversario: 12 })
    const [hoje, anoUm] = r.aniversario.linhas.filter((l) => l.saque > 0)
    expect(r.adesao).toMatchObject({
      mes: 12,
      ano: 2026,
      saque: hoje.saque,
      saldoAniversario: 7350,
      saldoRescisao: 10000,
      demissao: { multa: 4000 },
    })
    expect(r.porAno[0].saque).toBe(anoUm.saque)
    expect(r.porAno[0].sacadoAcumulado).toBeCloseTo(hoje.saque + anoUm.saque, 2)
    expect(r.final.sacadoAntes).toBe(r.aniversario.totalSacado)
  })

  it('sem saque hoje não há linha de adesão', () => {
    expect(compararModalidades(ENTRADA).adesao).toBeNull()
    const entrada = { ...ENTRADA, mesAniversario: 12 }
    expect(compararModalidades({ ...entrada, optante: true }).adesao).toBeNull()
    expect(compararModalidades({ ...entrada, saldo: 0 }).adesao).toBeNull()
  })

  it('a volta ao saque-rescisão pedida hoje vale 25 meses depois', () => {
    expect(compararModalidades(ENTRADA).retorno).toEqual({ mes: 1, ano: 2029 })
  })

  it('doméstico: a indenização entra no depósito, não no saldo', () => {
    const clt = compararModalidades(ENTRADA)
    const domestico = compararModalidades({ ...ENTRADA, vinculo: 'domestico' })
    expect(domestico.deposito.total).toBe(336)
    expect(domestico.rescisao.saldo).toBe(clt.rescisao.saldo)
  })

  it('aprendiz deposita um quarto do CLT', () => {
    const r = compararModalidades({ ...ENTRADA, saldo: 0, vinculo: 'aprendiz' })
    expect(r.deposito.fgts).toBe(60)
    expect(r.rescisao.atual.linhas[0].deposito).toBe(60)
  })
})

// Exemplo da página: CLT, salário de R$ 3.000, aniversário em março, 5 anos a
// partir de dezembro de 2026, TR de 0,1705% a.m. (série 7811).
describe('compararModalidades com TR e contas separadas', () => {
  const EXEMPLO = {
    salario: 3000,
    vinculo: 'clt',
    saldo: 10000,
    mesAtual: 12,
    anoAtual: 2026,
    mesAniversario: 3,
    anos: 5,
    trMensal: 0.001705,
  }

  it('só a conta atual', () => {
    const r = compararModalidades(EXEMPLO)
    expect(r.proximoSaque.valor).toBe(2734.7)
    expect(
      r.porAno.map((a) => [
        a.saque,
        a.saldoAniversario,
        a.saldoRescisao,
        a.demissao.multa,
      ]),
    ).toEqual([
      [2734.7, 10848.72, 13699.79, 5479.92],
      [2863.08, 11607.14, 17589.28, 7035.71],
      [2977.79, 12284.87, 21678.19, 8671.28],
      [3080.3, 12890.43, 25976.75, 10390.7],
      [3171.9, 13431.57, 30495.72, 12198.29],
    ])
    expect(r.final.sacadoAntes).toBe(14827.77)
    expect(r.final.rescisao.sacavel).toBe(42694.01)
    expect(r.final.aniversario.sacavel).toBe(12198.29)
  })

  it('contas antigas: saque sobre a soma, multa e demissão só na atual', () => {
    const r = compararModalidades({ ...EXEMPLO, saldoOutras: 30000 })
    // 5% de 40.000 e pouco + 2.900
    expect(r.proximoSaque).toMatchObject({ valor: 4940.79, aliquota: 0.05 })
    expect(r.final.multa).toBe(12198.29)
    expect(r.final.rescisao).toEqual({
      saldo: 69016.73,
      sacavel: 42694.01,
      retido: 38521.01,
    })
    expect(r.final.aniversario).toEqual({
      saldo: 40433.7,
      sacavel: 12198.29,
      retido: 40433.7,
    })
    expect(r.final.sacadoAntes).toBe(24747.72)
  })

  it('as contas antigas rendem e recebem lucro, sem depósitos', () => {
    const r = compararModalidades({
      ...EXEMPLO,
      saldoOutras: 30000,
      distribuicao: 0.05,
    })
    const { linhas } = r.rescisao.outras
    expect(linhas.every((l) => l.deposito === 0)).toBe(true)
    expect(linhas.find((l) => l.mes === 8).distribuicao).toBe(1500)
    expect(r.final.multa).toBe(12198.29)
  })

  it('quem já sacou: a multa parte do valor para fins rescisórios', () => {
    const r = compararModalidades({ ...EXEMPLO, baseRescisoria: 20000 })
    expect(r.final.multa).toBe(17334.42)
    expect(r.final.rescisao.saldo).toBe(30495.72)
    expect(r.final.rescisao.sacavel).toBe(47830.14)
    expect(r.final.aniversario.sacavel).toBe(17334.42)
  })

  it('valor para fins rescisórios zero zera só o saldo de partida', () => {
    const zero = compararModalidades({ ...EXEMPLO, baseRescisoria: 0 })
    const semSaldo = compararModalidades({ ...EXEMPLO, saldo: 0 })
    expect(zero.final.multa).toBe(semSaldo.final.multa)
  })
})

describe('distribuição com adesão em dezembro', () => {
  it('o saldo de 31/12 é o de depois do saque', () => {
    // Saque de 2.650,00 hoje; 5% de 7.350,00 em agosto.
    const r = projetarSaldo({
      saldo: 10000,
      salario: 3000,
      meses: 12,
      mesAtual: 12,
      anoAtual: 2026,
      mesAniversario: 12,
      sacaNoMesAtual: true,
      distribuicao: 0.05,
    })
    expect(r.linhas.find((l) => l.mes === 8).distribuicao).toBe(367.5)
  })
})

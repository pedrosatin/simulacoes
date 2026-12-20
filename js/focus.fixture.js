const reuniao = (Reuniao, Mediana, Data = '2026-12-11') => ({
  Data,
  Reuniao,
  Mediana,
})
const anual = (Indicador, ano, Mediana, Data = '2026-12-11') => ({
  Indicador,
  Data,
  DataReferencia: String(ano),
  Mediana,
})

const REUNIOES = [
  reuniao('R1/2027', 13.75),
  reuniao('R2/2027', 12),
  reuniao('R8/2027', 10),
  reuniao('R1/2027', 99, '2026-12-10'),
]

const ANUAIS = [
  anual('Selic', 2027, 10),
  anual('Selic', 2028, 8),
  anual('IPCA', 2026, 5),
  anual('IPCA', 2027, 4),
  anual('IPCA', 2027, 50, '2026-12-10'),
]

const json = (corpo) =>
  Promise.resolve({ ok: true, json: () => Promise.resolve(corpo) })

function respostaFocus(url) {
  if (url.includes('ExpectativasMercadoSelic')) {
    return json({ value: REUNIOES })
  }
  if (url.includes('ExpectativasMercadoAnuais')) return json({ value: ANUAIS })
  return null
}

module.exports = { REUNIOES, ANUAIS, respostaFocus, json }

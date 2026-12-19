// As datas dependem do fuso. Sem TZ definido, a suíte roda no horário do
// Brasil, onde os erros de parse aparecem. `npm run test:tz` repete em UTC só os
// testes que lidam com datas: teste novo desse tipo entra na lista `test:utc`.
process.env.TZ = process.env.TZ || 'America/Sao_Paulo'

module.exports = {
  testEnvironment: 'jsdom',
  testMatch: ['**/?(*.)+(spec|test).js'],
  setupFiles: ['<rootDir>/jest.setup.js'],
}

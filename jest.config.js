// As datas dependem do fuso. Sem TZ definido, a suíte roda no horário do
// Brasil, onde os erros de parse aparecem; `npm run test:tz` cobre também UTC.
process.env.TZ = process.env.TZ || 'America/Sao_Paulo'

module.exports = {
  testEnvironment: 'jsdom',
  testMatch: ['**/?(*.)+(spec|test).js'],
  setupFiles: ['<rootDir>/jest.setup.js'],
}

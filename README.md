# Simulações

Twenty free calculators for money decisions in Brazil: net salary, termination pay, loans, installments, investments and taxes. No sign-up, and the math runs in your browser.

**[Open the calculators](https://pedrosatin.github.io/simulacoes/)**. The site is in Brazilian Portuguese.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/home-dark.png">
  <img src="docs/img/home-light.png" alt="Home page with the calculators grouped by topic">
</picture>
</p>

- **Built around a decision.** Pages compare the options side by side: prepay or invest, employee or company, cash or installments.
- **Accepts a plain sentence.** In Salário Líquido, "ganho 6 mil, 2 filhos, plano de 300" fills in the form and runs the calculation.
- **Uses current rates.** CDI, Selic, TR and inflation come from Banco Central. Tax and payroll tables follow the 2026 rules.
- **Keeps your numbers local.** What you type is calculated on your device. Requests to Banco Central carry the name of the rate, never your values.
- **Works with AI agents in the browser.** Calculations are also registered as read-only WebMCP tools.

The results are estimates. They do not replace a payslip, a contract or professional advice.

## Calculators

| Topic | Calculators |
| --- | --- |
| **Work** | [Salário Líquido](https://pedrosatin.github.io/simulacoes/salario-liquido/): Net salary from gross pay, and the reverse<br>[Férias](https://pedrosatin.github.io/simulacoes/ferias/): Vacation pay with the one-third bonus<br>[13º Salário](https://pedrosatin.github.io/simulacoes/decimo-terceiro/): 13th salary and its two installments<br>[Rescisão Trabalhista](https://pedrosatin.github.io/simulacoes/rescisao-trabalhista/): Termination pay without just cause<br>[Seguro-Desemprego](https://pedrosatin.github.io/simulacoes/seguro-desemprego/): Unemployment insurance: eligibility and installments<br>[FGTS](https://pedrosatin.github.io/simulacoes/fgts/): FGTS balance and the two withdrawal regimes<br>[CLT ou PJ](https://pedrosatin.github.io/simulacoes/clt-ou-pj/): Employee, company or MEI: what is left in a year<br>[IRPF](https://pedrosatin.github.io/simulacoes/irpf/): Full or simplified income tax return |
| **Loans and debt** | [Financiamento SAC × Price](https://pedrosatin.github.io/simulacoes/financiamento/): SAC and Price side by side<br>[Quanto dar de entrada](https://pedrosatin.github.io/simulacoes/entrada-ideal/): Down payment with the lowest total cost<br>[Amortizar ou Investir](https://pedrosatin.github.io/simulacoes/amortizar-ou-investir/): Prepay the loan or invest the money<br>[CET de Empréstimo](https://pedrosatin.github.io/simulacoes/cet-emprestimo/): Real cost of a loan, or of two offers<br>[Quitar Dívidas](https://pedrosatin.github.io/simulacoes/quitar-dividas/): Payoff plan for up to ten debts |
| **Buying and investing** | [À Vista vs Parcelado](https://pedrosatin.github.io/simulacoes/a-vista-vs-parcelado/): Cash or installments<br>[Comparar parcelamentos](https://pedrosatin.github.io/simulacoes/comparar-parcelamentos/): Two or three store offers<br>[Renda Fixa Líquida](https://pedrosatin.github.io/simulacoes/renda-fixa/): CDB, LCI, Tesouro Selic and savings after tax<br>[Juros Compostos](https://pedrosatin.github.io/simulacoes/juros-compostos/): Growth with monthly contributions |
| **Everyday** | [Correção pela Inflação](https://pedrosatin.github.io/simulacoes/correcao-inflacao/): Correct an amount by IPCA, INPC or IGP-M<br>[Álcool ou Gasolina](https://pedrosatin.github.io/simulacoes/alcool-ou-gasolina/): Ethanol or gasoline, per km<br>[Regra de Três](https://pedrosatin.github.io/simulacoes/regra-de-tres/): Rule of three |

<details>
<summary>What each calculator takes into account</summary>

The two pages missing from this list, [Férias](https://pedrosatin.github.io/simulacoes/ferias/) and [13º Salário](https://pedrosatin.github.io/simulacoes/decimo-terceiro/), explain their rules on the page.

- **Rescisão Trabalhista** (`rescisao-trabalhista/`): estimates termination pay for a Brazilian employee dismissed without just cause, covering notice period, proportional vacation with the one-third bonus, 13th salary, and FGTS penalty.
- **Seguro-Desemprego** (`seguro-desemprego/`): says whether a formally employed worker is entitled to unemployment insurance (exit type and waiting period per request), how many installments (3 to 5) and how much each one is, from the 2026 Ministry of Labor table.
- **FGTS** (`fgts/`): shows the monthly FGTS deposit by type of employment (8%, 2% for apprentices, 8% + 3.2% for domestic workers), projects the balance at TR (Banco Central series 7811) + 3% a year with an optional profit distribution, and compares the two withdrawal regimes: the yearly birthday withdrawal (saque-aniversário) by the bands in Law 8.036/1990, and what each regime releases or holds back on a dismissal without just cause, plus the 25-month wait to switch back.
- **CLT ou PJ** (`clt-ou-pj/`): compares what is left in a year as a CLT employee (11 net salaries, paid vacation plus one third, 13th salary, PLR, benefits and FGTS shown apart), as a PJ under the Simples Nacional (Annex III or V by the factor R, with the employer contribution paid inside the DAS counted in the payroll, partner INSS and IRRF on the pro-labore, profit distribution with the 10% withholding above R$ 50,000 a month from Lei 15.270/2025) and as a MEI (2026 limit and fixed DAS), and finds the break-even PJ revenue.
- **Salário Líquido** (`salario-liquido/`): computes net salary from gross pay, applying INSS and progressive IRRF deductions, and the reverse (the gross pay needed for a desired net). A sentence such as "ganho 6 mil, 2 filhos, plano de 300" fills in the form and runs the calculation; when a word is ambiguous ("vale" alone, "recebo 4 mil", a meal voucher with no hint of who pays), the page asks with buttons and rewrites the sentence with the answer. When Chrome exposes Gemini Nano through the Prompt API (`LanguageModel`), the model reads the sentence instead and settles the ambiguity itself; the page validates its JSON, asks before using a value the rules did not also find, and falls back to the rules on any error or timeout.
- **IRPF: Completa ou Simplificada** (`irpf/`): compares the two models of the 2027 annual income tax return (calendar year 2026), with the annual reduction of Lei 15.270/2025, recommends the cheaper one, and shows the refund or the tax still due after the tax withheld at source.
- **Regra de Três** (`regra-de-tres/`): a simple/compound rule-of-three (cross-multiplication) calculator for proportions and percentages.
- **Juros Compostos** (`juros-compostos/`): projects compound interest and investment growth over time, with optional monthly contributions.
- **À Vista vs Parcelado** (`a-vista-vs-parcelado/`): compares paying in cash versus in installments, assuming the money stays invested at a percentage of the CDI and pays each installment on its due date, net of the regressive income tax. Accepts instant card cashback on each option and checks whether an early-payment discount on the last installments is worth it.
- **Comparar parcelamentos** (`comparar-parcelamentos/`): compares two or three store offers with different total prices, installment counts, first-installment timing (at purchase or in 30 days) and instant cashback by their present cost at a percentage of the CDI net of regressive income tax, showing the ranking, the tax-free break-even yield and the Focus scenario.
- **Renda Fixa Líquida** (`renda-fixa/`): compares, for the same amount and term, what a CDI-linked CDB, a fixed-rate CDB, an IPCA+ CDB, LCI/LCA, Tesouro Selic and the savings account (poupança) pay after IOF, regressive income tax and B3 custody, and shows which CDB rate matches a tax-exempt LCI.
- **Financiamento SAC × Price** (`financiamento/`): compares the two amortization systems for a home or car loan, with first and last installment, total interest, an approximate total effective cost (CET), and the amortization table. Annual rates can be entered as effective or nominal, and an optional assumed monthly TR indexes the balance.
- **Quanto dar de entrada** (`entrada-ideal/`): finds the down payment that minimizes the present cost of a Price car loan (with personal-credit IOF and fees financed), comparing the installments against leaving the money invested at a percentage of the CDI net of regressive income tax, respecting reserve, maximum installment, bank minimum, cash discount and an optional lower rate tier above a down-payment threshold.
- **Amortizar ou Investir** (`amortizar-ou-investir/`): for a loan already running (SAC or Price, optional TR), compares three uses of extra money (a one-off amount such as the 13th salary, PLR or FGTS, a monthly amount, or both): prepaying to shorten the term, prepaying to lower the installment, or investing at a percentage of the CDI net of regressive income tax. All three paths spend the same cash each month until the original end of the loan, so the comparison is the net investment balance at that date, alongside interest saved and the new term and installment.
- **CET de Empréstimo** (`cet-emprestimo/`): computes the total effective cost (CET, Resolução CMN 4.881/2020) of a Price loan with personal-credit IOF (Decreto 6.306/2007, art. 7º), fees and credit insurance, financed or deducted from the released amount, and compares two offers side by side.
- **Correção pela Inflação** (`correcao-inflacao/`): carries an amount from one month to another by IPCA, INPC or IGP-M (Banco Central series 433, 188 and 28655), and measures the real gain or loss of a salary or rent adjustment. The months after the initial one up to the final one are compounded.
- **Quitar Dívidas** (`quitar-dividas/`): simulates paying up to ten debts month by month with a fixed budget, comparing the avalanche (highest rate first) and snowball (smallest balance first) strategies: months to payoff, total interest, payoff order and a timeline.
- **Álcool ou Gasolina** (`alcool-ou-gasolina/`): from the pump prices and the car's fuel economy, shows the cost per km of ethanol and gasoline, the break-even ethanol price and the savings per tank and per month; without the fuel economy it falls back to the 70% price-parity rule of thumb cited by ANP.

</details>

<details>
<summary>WebMCP tools: names, inputs and what leaves the browser</summary>

The calculator pages listed below register their calculations as [WebMCP](https://webmachinelearning.github.io/webmcp/) tools (`document.modelContext.registerTool`), so an AI agent running in the browser can call them and get structured JSON back instead of reading the screen:

- `calcular_salario_liquido`: gross salary (plus dependents and optional payroll deductions) to net salary, with INSS and IRRF broken down.
- `calcular_salario_bruto_necessario`: the reverse, the lowest gross salary that reaches a desired net.
- `calcular_ferias`: gross and net vacation pay, the constitutional one-third bonus, sold days, INSS and IRRF, and the optional 13th salary advance.
- `calcular_decimo_terceiro`: proportional 13th salary, both installments, INSS and IRRF, with months worked or a 2026 admission date.
- `calcular_rescisao_trabalhista`: gross termination pay, with notice, vacation pay, proportional 13th salary, and the FGTS penalty. Dates use `YYYY-MM-DD`.
- `calcular_seguro_desemprego`: unemployment insurance eligibility, installment count and value, using the last three salaries or their average.
- `calcular_fgts`: monthly deposit and projection by withdrawal type, with the TR rate used and its reference date when available.
- `calcular_clt_ou_pj`: annual comparison of CLT, PJ under Simples Nacional, and MEI, with the PJ break-even revenue.
- `calcular_irpf`: comparison of the full and simplified 2027 income tax returns (2026 income), with the tax due and the amount to pay or receive.
- `calcular_cet_emprestimo`: upfront costs, installments, and the monthly and annual CET for one loan offer or a comparison of two offers.
- `calcular_quitacao_dividas`: compares avalanche and snowball repayment for up to ten debts on the same monthly budget.
- `calcular_alcool_ou_gasolina`: compares ethanol and gasoline by the car’s fuel economy or the 70% price reference.
- `calcular_financiamento`: SAC and Price installments, CET, and a monthly or annual amortization summary.
- `calcular_entrada_ideal`: optimal down payment, installment, present cost, break-even rate and scenario table for a Price loan against a CDI-linked investment.
- `calcular_amortizar_ou_investir`: net wealth from reducing the term, reducing the installment, or investing the extra amount.
- `calcular_juros_compostos`: final balance, contributions, interest, and yearly balances in reais, with monthly contributions and a monthly or annual rate.
- `calcular_regra_de_tres_simples`: finds X in the proportion A/B = C/X.
- `calcular_regra_de_tres_composta`: finds X from a known value and two or more quantities that vary directly or inversely with X. This calculation is available through WebMCP.
- `calcular_renda_fixa`: net returns for six fixed-income products after tax and custody fees, with the CDI, Selic, TR, and projected IPCA rates used.
- `calcular_a_vista_ou_parcelado`: compares paying upfront with the present cost of paying in installments, with optional card cashback and early payment of the last installments.
- `comparar_parcelamentos`: compares 2 or 3 installment offers with different prices, installment counts, first-installment timing and cashback by present cost, returning the ranking and tax-free break-even yields.
- `calcular_correcao_inflacao`: corrects an amount or measures a real pay or rent adjustment using IPCA, INPC, IGP-M, or a supplied cumulative rate.

Tools reuse the calculations from their forms where applicable. They are marked read-only and keep form and tool inputs local. The FGTS, financing, and amortization tools look up TR if the caller omits that rate. The amortization tool also looks up CDI when omitted. Fixed income and installment tools use the page’s reference rates when a lookup fails and report which rates came from that fallback. The inflation tool requires an available monthly history or a supplied cumulative rate. Its public request uses the series identifier and a fixed date range from July 1994 through today. Other Banco Central requests send only the series identifier. The pages also request the Focus expectations with fixed filters; the WebMCP tools calculate with today's rate only. Registration lives in `js/webmcp.js`, and in browsers without WebMCP it does nothing. As of December 2026, Chrome exposes the API only behind `chrome://flags/#enable-webmcp-testing` or on origins registered in the origin trial; the Chrome DevTools can list and run the tools.

</details>

## Run it locally

It is plain HTML, CSS and JavaScript, with no build step and no backend. Serve the folder and open it:

```bash
git clone https://github.com/pedrosatin/simulacoes.git
cd simulacoes && npx serve .
```

<details>
<summary>Tests, lint and other scripts</summary>

Run `npm install` first.

```bash
npm test              # run the Jest test suite (America/Sao_Paulo unless TZ is set)
npm run test:tz       # full suite in America/Sao_Paulo, date-sensitive tests in UTC (CI)
npm run lint           # lint with oxlint
npm run lint:fix       # lint and auto-fix
npm run lint:dead-code # find orphan files and unused dependencies
npm run format          # format JS/CSS with oxfmt
npm run format:check    # check formatting without writing
npm run build:nav       # regenerate the shared nav from scripts/build-nav.js
npm run check:nav       # verify the nav is in sync (used in CI)
```

</details>

<details>
<summary>Stack and where each rule lives in the code</summary>

- Vanilla HTML/CSS/JS (`type: commonjs`, no build step for the site itself)
- Jest + jest-environment-jsdom for unit tests
- oxlint for linting, oxfmt for formatting
- Knip for orphan files and unused dependencies (`npm run lint:dead-code`); exports are left out because pages use shared functions as `<script>` globals, which Knip cannot see
- Node.js 24 (see `.nvmrc`)
- GitHub Actions for CI (tests, lint, dead code, format check, nav check) and deployment to GitHub Pages

Shared logic (currency formatting, parsing, masking, and DOM helpers) lives in `js/utils.js` and is imported by each calculator; component behavior that needs JavaScript (the stepper) lives in `js/ui.js`; financial math (regressive income tax and IOF, monthly rates, poupança yield, calendar terms, present value net of tax, implied rate, SAC and Price tables with optional extra prepayments, total effective cost) and the Banco Central series lookups (latest rate and monthly history) live in `js/financeiro.js`; the market expectations from the Banco Central's weekly Focus report, and the month-by-month Selic, CDI and IPCA path built from them, live in `js/focus.js` (Fixed income, installment and prepay-or-invest pages show that scenario next to today's rate; CDI is taken as Selic minus 0.10 point, Copom meetings are placed in their usual months, and if the report cannot be fetched only today's rate is shown); the debt payoff simulation lives in `js/dividas.js`; the prepay-or-invest comparison lives in `js/amortizar.js`; the optimal down-payment simulation lives in `js/entrada.js`; the multi-offer installment comparison lives in `js/parcelamentos.js`. The FGTS rules (deposit rates, birthday-withdrawal bands, balance projection) live in `js/fgts.js`. The unemployment insurance rules and the yearly benefit table live in `js/seguro-desemprego.js`. The annual income tax tables, the annual reduction and the deduction limits live in `js/irpf.js`. The personal-credit IOF and the loan total effective cost live in `js/cet.js`. The Simples Nacional annexes, the MEI limits, the PLR table and the CLT versus PJ comparison live in `js/clt-pj.js`. Design tokens (light and dark themes, type, spacing, motion) live in `assets/tokens.css`, and `assets/global.css` holds the shared components and reads only the semantic tokens. The header shared across the home and the calculators is generated from a single source by `scripts/build-nav.js`. Reading a Portuguese sentence into form values ("6 mil", "R$ 6.000,00", "seis mil e quinhentos", "2 filhos", "sem filhos") lives in `js/frase.js`: it is rule-based, with no language model and no network, and each page lists its own keywords. It also reports where each value came from in the sentence, leaves out yearly values, and keeps out a benefit the person receives (a field marked `pago`) when the clause has a "tenho" or "recebo" and no "pago" or "descontado". The optional in-browser language model lives in `js/frase-ia.js`: it uses Chrome's Gemini Nano (Prompt API, `LanguageModel`), takes each page's instructions, examples and JSON schema, and returns the parsed object with a timeout; the sentence never leaves the device.

</details>

<details>
<summary>Deployment and pull request previews</summary>

Pushes to `master` trigger a GitHub Actions workflow (`.github/workflows/deploy.yml`) that runs tests, lint, and format checks, then publishes the site to GitHub Pages. Only the production files (HTML, CSS, JS, and static assets) are copied into the published directory; test files, configs, and dev-only artifacts are excluded.

GitHub Pages only serves `master`, so pull requests get a preview link instead: `.github/workflows/preview.yml` comments on each PR opened from a branch of this repository with a [raw.githack](https://raw.githack.com/) link to the homepage and to every calculator folder the PR changes, pinned to the latest commit, and updates that comment on each push. A PR that only changes shared files such as `js/` or `assets/` gets the homepage link alone. Fork PRs get no comment, because their token cannot write. The preview serves the repository files as committed, so it does not catch a new file missing from the deploy copy list.

</details>

<details>
<summary>Como atualizar as tabelas trabalhistas quando a lei muda</summary>

- Para a folha mensal, confira a portaria do INSS e a tabela da Receita em `js/folha.js`. Mude `VIGENCIA_FOLHA` em `js/utils.js` apenas depois de conferir as duas. Preserve o ano-calendário da declaração em `js/irpf.js`.
- Confira o decreto do mínimo separadamente. Revise o piso em Rescisão, o DAS em `js/clt-pj.js` e o piso do seguro antes de mudar a referência.
- Para o seguro, atualize `TABELA_SEGURO_DESEMPREGO` em `js/seguro-desemprego.js` conforme a publicação do MTE. A data das faixas pode diferir da data do piso.
- Registre a fonte oficial junto aos valores, confira os textos das páginas e rode `npm run test:tz` nas duas margens da vigência. Projeções ficam fora da conta.

</details>

## Contributing

Found a bug or have an idea for a new calculator? Open an issue at [github.com/pedrosatin/simulacoes/issues](https://github.com/pedrosatin/simulacoes/issues).

Made by [@pedrosatin](https://github.com/pedrosatin). MIT, see [LICENSE](LICENSE).

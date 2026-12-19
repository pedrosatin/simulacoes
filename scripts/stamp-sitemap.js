const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')

const ROOT = path.join(__dirname, '..')
const BASE = 'https://pedrosatin.github.io/simulacoes/'

const sourcesOf = (url) => {
  const dir = url.slice(BASE.length).replace(/\/$/, '')
  return dir ? [`${dir}/index.html`, `${dir}/${dir}.js`] : ['index.html']
}

const git = (...args) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()

const lastCommitDate = (files) =>
  git('log', '-1', '--format=%cs', '--', ...files)

const stampSitemap = (xml, dateOf) =>
  xml.replace(/^([ \t]*)<loc>([^<]+)<\/loc>/gm, (line, indent, url) => {
    const date = dateOf(sourcesOf(url))
    if (!date) throw new Error(`Sem commit para ${url}`)
    return `${line}\n${indent}<lastmod>${date}</lastmod>`
  })

if (require.main === module) {
  if (git('rev-parse', '--is-shallow-repository') === 'true') {
    throw new Error(
      'Clone raso dataria todas as páginas igual: use fetch-depth: 0',
    )
  }
  const target = process.argv[2]
  fs.writeFileSync(
    target,
    stampSitemap(fs.readFileSync(target, 'utf8'), lastCommitDate),
  )
}

module.exports = { sourcesOf, stampSitemap }

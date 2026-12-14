const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const { rollup } = require('rollup')

function configuredPlugins() {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../vite.config.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  vm.runInNewContext(code, { exports, process: { env: {} }, require(name) {
    if (name === 'vite') return { defineConfig: value => value }
    if (name === '@dcloudio/vite-plugin-uni') return { default: () => [] }
    return require(name)
  } })
  return exports.default.plugins.flat()
}

async function compileNativePage(native) {
  const root = path.resolve(__dirname, '..')
  const page = path.join(root, 'src/pages/location/picker.nvue').replace(/\\/g, '/')
  const plugins = configuredPlugins()
  for (const plugin of plugins) plugin.configResolved?.({ root, plugins: native ? [{ name: 'uni:app-nvue' }] : [] })
  const bundle = await rollup({
    input: 'main',
    plugins: [
      { name: 'virtual-nvue-regression', resolveId: id => id, load(id) {
        return id === 'main' ? `import(${JSON.stringify(page)}).then(()=>{})` : "import 'vue';export default {data(){return {selected:null}},methods:{confirmLocation(){return true}}}"
      } },
      ...plugins,
    ],
    external: ['vue'],
  })
  try { return (await bundle.generate({ format: 'es' })).output }
  finally { await bundle.close() }
}

test('native page default export survives uni unused dynamic import for esbuild bootstrap', async () => {
  const output = await compileNativePage(true)
  const page = output.find(chunk => chunk.facadeModuleId?.endsWith('.nvue'))
  assert.ok(page, 'native page chunk exists')
  assert.ok(page.exports.includes('default'), 'esbuild bootstraps the page through its default export')
  assert.equal(page.fileName, 'pages/location/picker.js')
  assert.match(page.code, /confirmLocation/)
})

test('H5 build keeps normal tree shaking unchanged', async () => {
  const output = await compileNativePage(false)
  const page = output.find(chunk => chunk.facadeModuleId?.endsWith('.nvue'))
  assert.equal(page.exports.includes('default'), false)
})

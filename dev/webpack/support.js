const path = require('path')
const fs = require('fs').promises
const esbuild = require('esbuild')
const less = require('less')
const { RawSource } = require('webpack-sources')

const root = path.resolve(__dirname, '../../client/support')

// 客服使用 React / TSX 和 Less Modules，保留 Wiki 其他入口原有的 Vue 编译配置。
module.exports = class SupportPlugin {
  apply (compiler) {
    compiler.hooks.emit.tapPromise('WikiSupport', async compilation => {
      const outdir = path.join(compiler.options.output.path, 'support')
      const build = await esbuild.build({
        entryPoints: [path.join(root, 'entry.tsx')],
        tsconfig: path.join(root, 'tsconfig.json'),
        outdir,
        bundle: true,
        write: false,
        metafile: true,
        splitting: true,
        format: 'esm',
        target: 'es2020',
        minify: compiler.options.mode === 'production',
        define: { 'process.env.NODE_ENV': JSON.stringify(compiler.options.mode) },
        entryNames: '[name]-[hash]',
        loader: { '.png': 'dataurl', '.svg': 'dataurl', '.woff2': 'file' },
        plugins: [{
          name: 'support-less',
          setup (builder) {
            builder.onLoad({ filter: /\.less$/ }, async ({ path: filename }) => {
              const source = await fs.readFile(filename, 'utf8')
              // CSS Modules 在生产环境会生成单字母类名，限制在客服挂载点和弹窗内。
              const scoped = ':global(.wiki-support) {\n' + source + '\n}'
              const { css, imports } = await less.render(scoped, { filename })
              imports.forEach(file => compilation.fileDependencies.add(file))
              return { contents: css, loader: 'local-css' }
            })
          }
        }]
      })
      for (const input of Object.keys(build.metafile.inputs)) {
        const file = path.resolve(input)
        if (file.startsWith(root + path.sep)) compilation.fileDependencies.add(file)
      }
      compilation.support = {}
      for (const output of build.outputFiles) {
        const name = path.basename(output.path)
        // 入口 CSS 已包含动态模块的样式，浏览器只加载这一个样式文件。
        if (name.endsWith('.css') && !name.startsWith('entry-')) continue
        compilation.assets['support/' + name] = new RawSource(Buffer.from(output.contents))
        if (name.startsWith('entry-')) compilation.support[path.extname(name).slice(1)] = name
      }
    })
  }
}

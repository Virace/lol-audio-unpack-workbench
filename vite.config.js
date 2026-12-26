import { defineConfig } from 'vite';
import { productionPackages } from './tools/dependencies.mjs';
import project from './package.json' with { type: 'json' };

process.env.VITE_WEB_VERSION = project.version;

export default defineConfig({
  base: './',
  define: {
    __LAU_PACKAGES__: JSON.stringify(
      productionPackages().map(({ name, version, license }) => [name, version, license]),
    ),
  },
  build: {
    outDir: 'dist',
    // 本机服务只提供 dist 顶层的页面、脚本、样式和 SVG。
    assetsDir: '',
    emptyOutDir: true,
    target: 'es2022',
    rolldownOptions: {
      input: { main: 'index.html', 'audio-history': 'src/audio-history/index.ts' },
      preserveEntrySignatures: 'strict',
      // 单机浏览器运行，依赖中的 React Server Components 指令不参与构建。
      checks: { moduleLevelDirective: false },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: '[name].js',
        assetFileNames: '[name][extname]',
        codeSplitting: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
});

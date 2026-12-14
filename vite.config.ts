import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          // 引擎、字典和战役数据独立缓存，舞台数据由动态导入自动分包。
          groups: [
            { name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ },
            { name: 'opencc', test: /node_modules[\\/]opencc-js[\\/]/ },
            { name: 'campaign', test: /[\\/]src[\\/]data[\\/]game\.json$/ },
          ],
        },
      },
    },
  },
});

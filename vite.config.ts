import { defineConfig } from 'vite';

// Keep the renderer cacheable across changes to game logic and chart data.
export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'three-core', test: 'three.core.js', priority: 2 },
            { name: 'three-webgl', test: 'three.module.js', priority: 1 },
          ],
        },
      },
    },
  },
});

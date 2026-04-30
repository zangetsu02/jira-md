import { defineConfig } from 'wxt'
import ui from '@nuxt/ui/vite'

// See https://wxt.dev/api/config.html
export default defineConfig({
  modules: ['@wxt-dev/module-vue'],
  manifest: {
    name: 'Jira ↔ Markdown',
    description: 'Convert between Jira wiki markup and Markdown. Bidirectional, with one-click copy.',
    permissions: ['contextMenus', 'scripting', 'activeTab', 'storage'],
  },
  vite: () => ({
    plugins: [
      ui({
        ui: {
          colors: {
            neutral: 'neutral'
          }
        },
      })
    ],
  }),
})

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forward /api and the SignalR hub (incl. WebSockets) to the ASP.NET Core API during development.
    proxy: {
      '/api': 'http://localhost:5070',
      '/hubs': { target: 'http://localhost:5070', ws: true },
    },
  },
})

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forward /api and the SignalR hubs (incl. WebSockets; the admin hub is below /api) to the ASP.NET Core API during development.
    proxy: {
      '/api': { target: 'http://localhost:5070', ws: true },
      '/hubs': { target: 'http://localhost:5070', ws: true },
    },
  },
})

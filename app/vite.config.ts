import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
	root: 'src/web',
	plugins: [react()],
	build: { outDir: '../../dist/web', emptyOutDir: true },
	server: {
		port: 4701,
		proxy: { '/api': { target: 'http://127.0.0.1:4700', changeOrigin: true } },
	},
})

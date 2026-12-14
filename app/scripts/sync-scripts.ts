// Copies the check scripts from the companion-module-review plugin into scripts/pwsh.
import { copyFileSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const plugin = process.argv[2]
const files = ['validate-template.ps1', 'module-facts.ps1', 'api-scan.ps1', 'update-templates.ps1', 'lib/ReviewState.ps1']
if (!plugin || !existsSync(join(plugin, 'scripts/validate-template.ps1'))) {
	console.error('Usage: npm run sync-scripts -- <path to plugins/companion-module-review>')
	process.exit(2)
}
for (const file of files) {
	copyFileSync(join(plugin, 'scripts', file), join(import.meta.dirname, 'pwsh', file))
	console.log(`copied ${file}`)
}
const version = JSON.parse(readFileSync(join(plugin, '.claude-plugin/plugin.json'), 'utf8')).version
console.log(`Now at plugin version ${version}. Update the version in scripts/pwsh/README.md.`)

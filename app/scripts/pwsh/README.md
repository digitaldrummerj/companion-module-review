# Check scripts

Copied from the `companion-module-review` plugin (version 1.15.0, skills repo commit `d402377`), so
the app runs without installing any plugin:

- `validate-template.ps1`: compares a module with the official template
- `module-facts.ps1`: works out the language, API level and protocols
- `api-scan.ps1`: finds code that may use the wrong API version
- `update-templates.ps1`: refreshes the template clones
- `lib/ReviewState.ps1`: shared helpers

Their tests live in the plugin. Make a change there first, then copy it here with
`npm run sync-scripts -- <path to the companion-module-review plugin>`.

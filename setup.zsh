#!/usr/bin/env zsh
# setup.zsh — one-time workspace setup after cloning (zsh port of setup.ps1)
# Run this once per clone:  zsh setup.zsh      (or ./setup.zsh)
#
# This repo is a thin WORKSPACE: reviews/, the module clones under review, and the template
# clones. Everything that does the reviewing — the review skills, the three review subagents,
# /review-module, and the PowerShell pipeline scripts — ships as the `companion-module-review`
# plugin in the bitfocus-companion-skills marketplace, alongside the companion knowledge
# plugins the reviewers consult. .claude/settings.json declares the marketplace and the plugins
# (Claude Code prompts for them when the folder is trusted); this script installs whatever is
# still missing so the pipeline works the first time.
#
#   --skip-plugin-install  don't call `claude plugin ...` (offline / development). The plugin is
#                          then located from COMPANION_REVIEW_PLUGIN_DIR or an existing install.
#   -h, --help             show this help.
#
# Every language (js, ts) gets three template folders, even when the plugin or the `claude` CLI
# is missing:
#   companion-module-template-<lang>          latest — main, API 2.1+ (never pulled here)
#   companion-module-template-<lang>-v2.0.4   API 2.0, pinned
#   companion-module-template-<lang>-v1       API 1.x, pinned
# The pinned commits come from the copy below, overridden by the plugin's Get-TemplatePins when
# it can be read. A pinned clone is made from the main clone when that exists, else from GitHub.
# The run ends by checking all of them and listing any that are missing.
#
# Exit status: 0 when everything is in place, 1 when something could not be installed, cloned
# or pinned (the messages above say what), 2 for a usage error.
#
# Development against a local checkout of the skills repo:
#   export COMPANION_REVIEW_PLUGIN_DIR=~/Development/bitfocus-companion-skills/plugins/companion-module-review
#   claude --plugin-dir $COMPANION_REVIEW_PLUGIN_DIR

# Started from sh/bash? Re-run under zsh.
if [ -z "$ZSH_VERSION" ]; then exec zsh "$0" "$@"; fi

# Sourced? `exit` would close the caller's shell, and the options below would leak into it.
if [[ $ZSH_EVAL_CONTEXT == *:file* ]]; then
    print -u2 -- "setup.zsh: run it (zsh setup.zsh), don't source it."
    return 1
fi

emulate -R zsh
setopt pipe_fail extended_glob

script_dir=${0:A:h}

marketplace_name='bitfocus-companion-skills'
marketplace_repo='digitaldrummerj/bitfocus-companion-skills'
review_plugin='companion-module-review'
template_upstream='https://github.com/bitfocus/companion-module-template'   # + "-js" / "-ts"

# Fallback copy of Get-TemplatePins (plugin scripts/lib/ReviewState.ps1): "suffix lang sha".
# The plugin's copy wins whenever it can be read; this one only lets a fresh workspace clone
# every template before the plugin is installed.
default_pins=(
    '-v1'     js 9e222b4d0b1a68b2acda7d8adb52c9f90ee4c3d1
    '-v1'     ts 42609d8dab515a25ec2f3b3c7adafe57aa41b7be
    '-v2.0.4' js e4caa76231c0d73599e8163858d995e3e79335f0
    '-v2.0.4' ts d62230e88bf8aec4ea6db407106bff2a96c0fdb9
)

# ── Output ────────────────────────────────────────────────────────────────────
typeset -A C
if [[ -t 1 && -z ${NO_COLOR:-} ]]; then
    C=(green $'\e[32m' red $'\e[31m' yellow $'\e[33m' cyan $'\e[36m' gray $'\e[90m' reset $'\e[0m')
else
    C=(green '' red '' yellow '' cyan '' gray '' reset '')
fi
say() { local color=$1; shift; print -r -- "${C[$color]}$*${C[reset]}" }

problems=0   # anything that leaves the workspace unable to run a review
fail() { say red "$@"; (( ++problems )) }

usage() {
    print -r -- "Usage: zsh setup.zsh [--skip-plugin-install]"
    print -r -- ""
    print -r -- "  --skip-plugin-install  don't call 'claude plugin ...' (offline / development)"
    print -r -- "  -h, --help             show this help"
}

skip_plugin_install=0
for arg in "$@"; do
    case $arg in
        --skip-plugin-install|-SkipPluginInstall) skip_plugin_install=1 ;;
        -h|--help) usage; exit 0 ;;
        *) print -u2 -- "setup.zsh: unknown option: $arg"; usage >&2; exit 2 ;;
    esac
done

# ── JSON (jq, else python3) ───────────────────────────────────────────────────
json_tool=''
if (( $+commands[jq] )); then json_tool=jq
elif (( $+commands[python3] )); then json_tool=python3
fi

# The plugin ids under enabledPlugins whose value is true, sorted.
json_enabled_plugins() {
    [[ -r $1 ]] || return 0
    case $json_tool in
        jq) jq -r '(.enabledPlugins // {}) | to_entries[] | select(.value == true) | .key' $1 2>/dev/null | sort ;;
        python3) python3 -I -c '
import json, sys
d = json.load(open(sys.argv[1]))
for k, v in sorted((d.get("enabledPlugins") or {}).items()):
    if v is True: print(k)' $1 2>/dev/null ;;
    esac
}

# installed_plugins.json keys look like "companion-module-review@bitfocus-companion-skills";
# values are a list of install records with an installPath. Missing file = nothing installed.
installed_plugins_path=$HOME/.claude/plugins/installed_plugins.json

json_installed_plugin_ids() {
    [[ -r $installed_plugins_path ]] || return 0
    case $json_tool in
        jq) jq -r '(if type == "object" and has("plugins") then .plugins else . end) | keys[]' $installed_plugins_path 2>/dev/null ;;
        python3) python3 -I -c '
import json, sys
d = json.load(open(sys.argv[1]))
p = d.get("plugins", d) if isinstance(d, dict) else {}
for k in (p if isinstance(p, dict) else {}): print(k)' $installed_plugins_path 2>/dev/null ;;
    esac
}

json_installed_plugin_paths() {
    [[ -r $installed_plugins_path ]] || return 0
    case $json_tool in
        jq) jq -r --arg k $1 '(if type == "object" and has("plugins") then .plugins else . end)[$k] // empty
                | (if type == "array" then .[] else . end) | .installPath? // empty' $installed_plugins_path 2>/dev/null ;;
        python3) python3 -I -c '
import json, sys
d = json.load(open(sys.argv[1]))
p = d.get("plugins", d) if isinstance(d, dict) else {}
recs = p.get(sys.argv[2], []) if isinstance(p, dict) else []
for r in (recs if isinstance(recs, list) else [recs]):
    if isinstance(r, dict) and r.get("installPath"): print(r["installPath"])' $installed_plugins_path $1 2>/dev/null ;;
    esac
}

# ── Git helpers ───────────────────────────────────────────────────────────────
# True only when $1 is the top of its own work tree. The template folders sit inside this
# repo, so a plain `git -C <folder>` on a folder that isn't a clone would answer for the
# workspace repo instead.
is_git_root() {
    local top
    top=$(git -C $1 rev-parse --show-toplevel 2>/dev/null) || return 1
    [[ ${top:A} == ${1:A} ]]
}

# Read-only, never prompts for credentials, gives up on a dead connection.
git_remote_sha() {   # url branch
    GIT_TERMINAL_PROMPT=0 GIT_HTTP_LOW_SPEED_LIMIT=1000 GIT_HTTP_LOW_SPEED_TIME=10 \
        git ls-remote -- $1 refs/heads/$2 2>/dev/null | head -n 1 | cut -f 1
}

print
say cyan "=== companion-module-review workspace setup ==="
print

if (( ! $+commands[git] )); then
    say red "[!!] git is not on PATH — install it, then re-run: zsh setup.zsh"
    exit 1
fi

# 1. Activate the committed pre-commit hook so companion-module-* dirs
#    can't be accidentally staged and committed.
if [[ $(git -C $script_dir config --local core.hooksPath 2>/dev/null) == .githooks ]]; then
    say green "[OK] Git hooks already configured (.githooks)"
elif git -C $script_dir config --local core.hooksPath .githooks; then
    say green "[OK] Git hooks configured -> .githooks"
else
    fail "[!!] Could not set core.hooksPath — is $script_dir a git clone?"
fi

# 2. Make the hook executable.
hook_file=$script_dir/.githooks/pre-commit
if [[ -f $hook_file ]]; then
    chmod +x $hook_file
    say green "[OK] pre-commit hook is ready"
fi

# 3. Marketplace + plugins. The list of plugins comes from .claude/settings.json
#    (enabledPlugins), so there is one place to edit when the set changes.
settings_path=$script_dir/.claude/settings.json

if (( skip_plugin_install )); then
    say yellow "[--] Skipping marketplace/plugin install (--skip-plugin-install)"
elif (( ! $+commands[claude] )); then
    fail "[!!] The 'claude' CLI is not on PATH — plugins not installed."
    say red  "     Install Claude Code (https://claude.com/claude-code), then re-run: zsh setup.zsh"
    say gray "     (or pass --skip-plugin-install if the plugins are already installed)"
elif [[ -z $json_tool ]]; then
    fail "[!!] Need jq or python3 to read .claude/settings.json — plugins not installed."
    say gray "     Install one (brew install jq), then re-run: zsh setup.zsh"
else
    wanted=( ${(f)"$(json_enabled_plugins $settings_path)"} )
    marketplace_ok=1
    if [[ $(claude plugin marketplace list 2>&1) != *$marketplace_name* ]]; then
        say gray "[..] Adding marketplace $marketplace_name ($marketplace_repo) ..."
        if ! claude plugin marketplace add $marketplace_repo; then
            fail "[!!] Could not add marketplace $marketplace_repo — plugins not installed."
            marketplace_ok=0
        fi
    fi
    if (( marketplace_ok )); then
        say gray "[..] Updating marketplace $marketplace_name ..."
        if ! claude plugin marketplace update $marketplace_name >/dev/null 2>&1; then
            say yellow "[!!] Marketplace update failed — continuing with the cached catalog"
        fi

        installed=( ${(f)"$(json_installed_plugin_ids)"} )
        (( ${#wanted} )) || say yellow "[!!] No enabledPlugins found in $settings_path"
        for id in $wanted; do
            if (( ${installed[(Ie)$id]} )); then
                say green "[OK] Plugin installed: $id"
                continue
            fi
            say gray "[..] Installing plugin $id ..."
            if claude plugin install $id; then
                say green "[OK] Installed $id"
            else
                fail "[!!] Install FAILED for $id"
            fi
        done
    fi
fi

# 4. Locate the companion-module-review plugin: a dev override first, then the recorded
#    install path, then the newest version in the plugin cache.
resolve_review_plugin_dir() {
    local p ipath
    if [[ -n ${COMPANION_REVIEW_PLUGIN_DIR:-} ]]; then
        p=${COMPANION_REVIEW_PLUGIN_DIR/#\~/$HOME}
        if [[ -d $p/scripts ]]; then print -r -- ${p:A}; return 0; fi
    fi
    for ipath in ${(f)"$(json_installed_plugin_paths "$review_plugin@$marketplace_name")"}; do
        if [[ -d $ipath/scripts ]]; then print -r -- $ipath; return 0; fi
    done
    # Version folders, newest first (n = numeric sort, so 1.14.0 sorts above 1.9.0).
    for p in $HOME/.claude/plugins/cache/$marketplace_name/$review_plugin/*(N/nOn); do
        if [[ -d $p/scripts ]]; then print -r -- $p; return 0; fi
    done
    return 1
}

plugin_dir=$(resolve_review_plugin_dir)
if [[ -n $plugin_dir && -f $plugin_dir/scripts/lib/ReviewState.ps1 ]]; then
    say green "[OK] $review_plugin plugin: $plugin_dir"
else
    fail "[!!] Could not find the $review_plugin plugin's scripts."
    say red  "     Install it (claude plugin install $review_plugin@$marketplace_name) or set"
    say red  "     COMPANION_REVIEW_PLUGIN_DIR to a local checkout, then re-run setup."
    plugin_dir=''
fi

if (( ! $+commands[pwsh] )); then
    say yellow "[!!] PowerShell 7 (pwsh) is not on PATH — the review pipeline scripts need it."
    say gray   "     macOS: brew install powershell/tap/powershell"
fi

# 5. Create the companion-modules-reviewing directory if it doesn't exist.
#    This is where module git repos are cloned. It lives INSIDE the repo and is
#    gitignored (see .gitignore + .githooks/pre-commit); each clone keeps its own
#    independent git context. Honors COMPANION_MODULES_DIR.
modules_dir=${COMPANION_MODULES_DIR:-$script_dir/companion-modules-reviewing}
if [[ -d $modules_dir ]]; then
    say green "[OK] Modules directory already exists: $modules_dir"
elif mkdir -p -- $modules_dir; then
    say green "[OK] Created modules directory: $modules_dir"
else
    fail "[!!] Could not create modules directory: $modules_dir"
fi

# 6. Clone the official module templates into companion-module-templates/ (gitignored).
#    validate-template.ps1 / module-facts.ps1 diff each module against these: main (API 2.1+)
#    from GitHub, plus the pinned "-v1" (API 1.x) and "-v2.0.4" (API 2.0) folders, checked out
#    at their pinned commits in detached HEAD.
#
#    This step CLONES but never PULLS. Existing clones are only reported on, because several
#    review sessions share them and a pull here would move the reference underneath a review
#    in progress. Refreshing is a separate, deliberate command: the plugin's
#    scripts/update-templates.ps1. Honors COMPANION_TEMPLATES_DIR.
templates_dir=${COMPANION_TEMPLATES_DIR:-$script_dir/companion-module-templates}
if [[ ! -d $templates_dir ]] && ! mkdir -p -- $templates_dir; then
    fail "[!!] Could not create templates directory: $templates_dir"
fi

if [[ -n $plugin_dir ]]; then
    update_templates_cmd="pwsh \"$plugin_dir/scripts/update-templates.ps1\""
else
    update_templates_cmd="pwsh <plugin>/scripts/update-templates.ps1"
fi

# Pins. Every language always gets three folders: latest (the un-suffixed main clone), -v1 and
# -v2.0.4. default_pins guarantees the two pinned ones even when the plugin is missing or older
# (old plugins only know -v1). Get-TemplatePins in the plugin's ReviewState.ps1 is then merged
# on top: it overrides a built-in commit and adds any pinned folder introduced after this script.
typeset -A pins            # "<suffix>:<lang>" -> sha
typeset -a pin_suffixes    # in declaration order
typeset -a plugin_pin_suffixes

for suffix lang sha in $default_pins; do
    pins[${suffix}:${lang}]=$sha
    (( ${pin_suffixes[(Ie)$suffix]} )) || pin_suffixes+=($suffix)
done

read_plugin_pins() {
    local lib=$1 line suffix='' in_fn=0
    local -A found
    local -a order
    [[ -r $lib ]] || return 1
    while IFS= read -r line; do
        if (( ! in_fn )); then
            [[ $line == 'function Get-TemplatePins'* ]] && in_fn=1
            continue
        fi
        [[ $line == '}'* ]] && break    # the function's closing brace, at column 0
        if [[ $line =~ "^[[:space:]]*'(-[^']+)'[[:space:]]*=[[:space:]]*@\{" ]]; then
            suffix=$match[1]
            order+=($suffix)
        elif [[ -n $suffix && $line =~ "^[[:space:]]*(js|ts)[[:space:]]*=[[:space:]]*'([0-9a-f]{40})'" ]]; then
            found[${suffix}:${match[1]}]=$match[2]
        fi
    done < $lib
    (( ${#order} )) || return 1
    for suffix in $order; do
        [[ -n ${found[${suffix}:js]:-} && -n ${found[${suffix}:ts]:-} ]] || return 1
    done
    local key
    for key in ${(k)found}; do pins[$key]=${found[$key]}; done
    for suffix in $order; do
        (( ${pin_suffixes[(Ie)$suffix]} )) || pin_suffixes+=($suffix)
    done
    plugin_pin_suffixes=( $order )
}

if [[ -n $plugin_dir ]] && read_plugin_pins $plugin_dir/scripts/lib/ReviewState.ps1; then
    builtin_only=( ${pin_suffixes:|plugin_pin_suffixes} )
    if (( ${#builtin_only} )); then
        say yellow "[--] Template pins from the plugin: ${(j:, :)plugin_pin_suffixes}; not in the plugin, using this script's copy: ${(j:, :)builtin_only}"
    else
        say green "[OK] Template pins from the plugin: ${(j:, :)pin_suffixes}"
    fi
else
    say yellow "[--] Template pins: using this script's built-in copy (${(j:, :)pin_suffixes}) — plugin pins not readable"
fi

# Report on an existing main clone: up to date with upstream, behind, or unknown. Read-only.
check_main_template() {   # dir name
    local dir=$1 name=$2 branch remote url sha short date remote_sha
    sha=$(git -C $dir rev-parse HEAD 2>/dev/null)
    short=${sha[1,7]}
    date=$(git -C $dir log -1 --format=%cs HEAD 2>/dev/null)
    branch=$(git -C $dir symbolic-ref -q --short HEAD 2>/dev/null)
    if [[ -z $branch ]]; then
        say yellow "[??] $name - freshness unknown at $short ($date)"
        say gray   "     Detached HEAD — the main template should be on its branch (git -C \"$dir\" switch main)"
        return
    fi
    remote=$(git -C $dir config --get branch.$branch.remote 2>/dev/null)
    url=$(git -C $dir remote get-url ${remote:-origin} 2>/dev/null)
    if [[ -z $url ]]; then
        say yellow "[??] $name - freshness unknown at $short ($date)"
        say gray   "     No '${remote:-origin}' remote configured — cannot verify against upstream."
        return
    fi
    remote_sha=$(git_remote_sha $url $branch)
    if [[ -z $remote_sha ]]; then
        say yellow "[??] $name - freshness unknown at $short ($date)"
        say gray   "     git ls-remote failed for $url"
    elif [[ $remote_sha == $sha ]]; then
        say green "[OK] $name - up to date ($short, $date)"
    else
        say red  "[!!] $name - BEHIND UPSTREAM"
        say red  "     local $short ($date)   upstream ${remote_sha[1,7]}"
        say red  "     Refresh with:  $update_templates_cmd"
        say gray "     (never auto-updated - concurrent review sessions would fight over them)"
    fi
}

# Create one pinned clone: from the local main clone when there is one (fast, offline), else
# from GitHub. If the pin isn't in the source (a shallow main clone), fetch it from GitHub.
create_pinned_clone() {   # dest name pin main_dir upstream
    local dest=$1 name=$2 pin=$3 main_dir=$4 upstream=$5 source from
    if is_git_root $main_dir; then source=$main_dir from='the main clone'; else source=$upstream from='GitHub'; fi
    say gray "[..] Creating $name (pinned at ${pin[1,7]}) from $from ..."
    if ! GIT_TERMINAL_PROMPT=0 git clone --quiet --no-checkout -- $source $dest; then
        fail "[!!] Clone FAILED for $name"
        return 1
    fi
    if ! git -C $dest checkout --quiet --detach $pin 2>/dev/null; then
        if ! { GIT_TERMINAL_PROMPT=0 git -C $dest fetch --quiet -- $upstream $pin &&
               git -C $dest checkout --quiet --detach $pin; }; then
            fail "[!!] Could not check out the pinned commit ${pin[1,7]} in $name"
            rm -rf -- $dest    # created just above; remove it so the next run retries cleanly
            return 1
        fi
    fi
    say green "[OK] Created $name"
}

if [[ -d $templates_dir ]]; then
    for lang in js ts; do
        main_name=companion-module-template-$lang
        main_dir=$templates_dir/$main_name
        upstream=$template_upstream-$lang

        if is_git_root $main_dir; then
            check_main_template $main_dir $main_name
        elif [[ -e $main_dir ]]; then
            fail "[!!] $main_name exists but is not a git clone: $main_dir"
            say red "     Move it aside, then re-run setup to clone it."
        else
            say gray "[..] Cloning $main_name ..."
            if GIT_TERMINAL_PROMPT=0 git clone --quiet -- $upstream $main_dir; then
                say green "[OK] Cloned $main_name"
            else
                fail "[!!] Clone FAILED for $main_name - reviews cannot run without it"
            fi
        fi

        # Each pinned clone sits in detached HEAD at the last commit of its API generation, so
        # modules on an older API level are judged against the template of their own era rather
        # than against main. Pinned clones are never fetched; setup only creates them, and
        # update-templates.ps1 only asserts they haven't moved.
        for suffix in $pin_suffixes; do
            name=$main_name$suffix
            pin=${pins[${suffix}:${lang}]}
            pinned=$templates_dir/$name
            if is_git_root $pinned; then
                head_sha=$(git -C $pinned rev-parse HEAD 2>/dev/null)
                if [[ $head_sha == $pin ]] && ! git -C $pinned symbolic-ref -q HEAD >/dev/null 2>&1; then
                    say green "[OK] $name - pinned at ${head_sha[1,7]} (detached, intentional)"
                else
                    fail "[!!] $name - HEAD ${head_sha[1,7]} is not the pinned commit ${pin[1,7]}"
                    say red "     Re-pin:  git -C \"$pinned\" checkout --detach $pin"
                fi
            elif [[ -e $pinned ]]; then
                fail "[!!] $name exists but is not a git clone: $pinned"
                say red "     Move it aside, then re-run setup to clone it."
            else
                create_pinned_clone $pinned $name $pin $main_dir $upstream
            fi
        done
    done
fi

# Final check: one folder per template — latest, -v1 and -v2.0.4 (plus any newer plugin pin)
# for each language — each a real git clone, the pinned ones at their pinned commit.
print
say cyan "Templates in $templates_dir:"
missing_templates=0
for lang in js ts; do
    for suffix in '' $pin_suffixes; do
        name=companion-module-template-$lang$suffix
        dir=$templates_dir/$name
        if [[ -z $suffix ]]; then
            label=latest
            want=''
        else
            label=${suffix#-}
            want=${pins[${suffix}:${lang}]}
        fi
        if ! is_git_root $dir; then
            say red   "  [!!] $lang ${(r:6:)label}  $name — missing"
            (( ++missing_templates ))
        elif [[ -n $want && $(git -C $dir rev-parse HEAD 2>/dev/null) != $want ]]; then
            say red   "  [!!] $lang ${(r:6:)label}  $name — not at the pinned commit ${want[1,7]}"
            (( ++missing_templates ))
        else
            say green "  [OK] $lang ${(r:6:)label}  $name"
        fi
    done
done
# Problems that left a folder missing were already counted above; this only catches a gap
# nothing else reported.
(( missing_templates && ! problems )) && problems=$missing_templates

print
say cyan "Workspace structure:"
print -r -- "  companion-module-review/              <- this repo (the workspace)"
print -r -- "  ├── reviews/                          <- review reports + TRACKER.md"
print -r -- "  ├── companion-modules-reviewing/      <- module checkouts go here (gitignored)"
print -r -- "  └── companion-module-templates/       <- js/ts templates: latest (main, API 2.1+), -v2.0.4, -v1 (gitignored)"
print
say cyan "Run a review in Claude Code: /review-module"
if [[ -n $plugin_dir ]]; then
    say cyan "Run scripts with: pwsh $plugin_dir/scripts/<name>.ps1"
    say gray "  e.g. pwsh $plugin_dir/scripts/bitfocus-setup-module.ps1"
fi
print

if (( problems )); then
    say red "Setup finished with $problems problem(s) — see the [!!] lines above."
    exit 1
fi
say green "Setup complete."

#!/usr/bin/env bash
set -euo pipefail

if [[ ${1:-} != --enable ]]; then
    printf '%s\n' 'C# XML pilot is OFF. Usage: bash run.sh --enable <production.csproj> <base-commit> [--generate-xml]'
    exit 0
fi
if [[ $# -lt 3 || $# -gt 4 || (${4:-} != '' && ${4:-} != --generate-xml) ]]; then
    printf '%s\n' 'Usage: bash run.sh --enable <production.csproj> <base-commit> [--generate-xml]' >&2
    exit 2
fi
if [[ $(uname -s) != Linux ]]; then
    printf '%s\n' 'This pilot is verified only on Linux.' >&2
    exit 2
fi

pilot=$(cd "$(dirname "$0")" && pwd -P)
project=$(realpath -- "$2")
[[ -f "$project" && "$project" == *.csproj ]] || { printf '%s\n' 'Choose an existing C# project.' >&2; exit 2; }
root=$(git -C "$(dirname "$project")" rev-parse --show-toplevel)
check_path() {
    case "$1" in
        *';'*|*'%'*|*','*|*"'"*|*'?'*|*'*'*|*$'\t'*|*$'\n'*)
            printf '%s\n' 'An MSBuild path contains an unsupported special character.' >&2
            exit 2
            ;;
    esac
}
check_path "$project$pilot${TMPDIR:-/tmp}"
base=$(git -C "$root" rev-parse --verify --end-of-options "$3^{commit}")
dotnet=${DOTNET:-dotnet}
cd "$root"

scratch=$(mktemp -d "${TMPDIR:-/tmp}/codexskill-xml-pilot.XXXXXXXX")
shim='' installed=''
trap 'if [[ -n "$installed" ]]; then rm -f -- "$installed"; fi; if [[ -n "$shim" ]]; then rm -f -- "$shim"; fi; rm -rf -- "$scratch"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s\n' "XML pilot: comparing the working tree to $base (tracked code only)."
status="$scratch/status"
manifest="$scratch/kcs0042-changed-sources.tsv"
git --no-pager diff --no-ext-diff --no-textconv --find-renames --diff-filter=ACMR --name-status -z "$base" -- '*.cs' > "$status"
: > "$manifest"
while IFS= read -r -d '' kind && IFS= read -r -d '' old; do
    new=$old
    if [[ "$kind" == R* || "$kind" == C* ]]; then
        IFS= read -r -d '' new
    fi
    if [[ "$new" == *$'\t'* || "$new" == *$'\n'* ]]; then
        printf '%s\n' 'The pilot cannot encode tabs or newlines in a source path.' >&2
        exit 2
    fi
    printf '%s\t' "$root/$new" >> "$manifest"
    if [[ "$kind" != A ]]; then
        git cat-file blob "$base:$old" | base64 -w0 >> "$manifest"
    fi
    printf '\n' >> "$manifest"
done < "$status"

if [[ ! -s "$manifest" ]]; then
    printf '%s\n' 'No tracked C# sources changed. No project was built.'
    exit 0
fi

extensions=$("$dotnet" msbuild "$project" -nologo -getProperty:MSBuildProjectExtensionsPath)
if [[ -z "$extensions" ]] || ! extensions=$(realpath -e -- "$extensions") ||
    [[ ! -d "$extensions" || "$extensions" != "$root/"* ]]; then
    printf '%s\n' 'Restore the selected project first. The pilot needs its generated MSBuild imports inside the working tree.' >&2
    exit 2
fi
check_path "$extensions"
"$dotnet" build "$pilot/Pilot.csproj" --configfile "$pilot/NuGet.Config" --artifacts-path "$scratch/build" --disable-build-servers -v:q

generate=false sarif='' sarif_dir='' frameworks=''
if [[ ${4:-} == --generate-xml ]]; then generate=true; fi
if [[ -n ${KCS_XML_PILOT_SARIF:-} ]]; then
    sarif=$(realpath -m -- "$KCS_XML_PILOT_SARIF")
    if [[ -e "$sarif" || ! -d "$(dirname "$sarif")" ]]; then
        printf '%s\n' 'Choose a new SARIF file within an existing directory.' >&2
        exit 2
    fi
    check_path "$sarif"
    cross_targeting=$("$dotnet" msbuild "$project" -nologo -getProperty:IsCrossTargetingBuild)
    if [[ "$cross_targeting" == true ]]; then
        frameworks=$("$dotnet" msbuild "$project" -nologo -getProperty:TargetFrameworks)
    else
        frameworks=$("$dotnet" msbuild "$project" -nologo -getProperty:TargetFramework)
        frameworks=${frameworks:-project}
    fi
    sarif_dir="$scratch/sarif"
    mkdir -- "$sarif_dir"
fi

# Publish a complete, run-scoped import in this project's existing generated directory.
shim=$(mktemp "$extensions/${project##*/}.kcsxml.XXXXXXXX")
session=${shim##*.}
cat > "$shim" <<XML
<Project>
  <Import Project="\$(KcsXmlPilotTargets)"
    Condition="'\$(KcsXmlPilotSession)' == '$session' and '\$(KcsXmlPilotProject)' == '\$(MSBuildProjectFullPath)'" />
</Project>
XML
ln -- "$shim" "$shim.targets"
installed="$shim.targets"
analyzer="$scratch/build/bin/Pilot/debug/CodexSkill.CSharpXmlContractPilot.dll"
args=(env "KcsXmlPilotSession=$session" "KcsXmlPilotProject=$project" "KcsXmlPilotTargets=$pilot/Pilot.targets"
    "KcsXmlPilotAnalyzer=$analyzer" "KcsXmlPilotManifest=$manifest"
    "KcsXmlPilotGenerateXml=$generate" "KcsXmlPilotSarif=$sarif" "KcsXmlPilotSarifDirectory=$sarif_dir")
loaded=$("${args[@]}" "$dotnet" msbuild "$project" -nologo -getProperty:KcsXmlPilotLoaded)
if [[ "$loaded" != "$session" ]]; then
    printf '%s\n' 'The selected project did not import the pilot. The selected project was not built.' >&2
    exit 2
fi
status=0
"${args[@]}" "$dotnet" build "$project" --no-restore || status=$?
if [[ -n "$sarif_dir" ]]; then
    # Some projects dispatch only selected inner builds, so their test targets may not reach PrepareForBuild.
    declare -A seen=()
    while IFS= read -r -d ';' framework; do
        framework=${framework#"${framework%%[![:space:]]*}"}
        framework=${framework%"${framework##*[![:space:]]}"}
        [[ "$framework" =~ ^[a-zA-Z0-9][a-zA-Z0-9._-]*$ ]] || continue
        key=${framework,,}
        [[ ! ${seen[$key]+checked} ]] || continue
        seen[$key]=1
        [[ ! -f "$sarif_dir/$framework.sarif" && ! -f "$sarif_dir/$framework.test-project" &&
            ! -f "$sarif_dir/$framework.product-project" ]] || continue
        test_args=()
        if [[ "$cross_targeting" == true ]]; then test_args+=("-p:TargetFramework=$framework"); fi
        if is_test=$("${args[@]}" "$dotnet" msbuild "$project" -nologo "${test_args[@]}" -getProperty:IsTestProject) &&
            [[ ${is_test,,} == true ]]; then
            touch -- "$sarif_dir/$framework.test-project" || :
        fi
    done < <(printf '%s;' "$frameworks")
    if ! "$dotnet" "$analyzer" "$sarif" "$sarif_dir" "$frameworks"; then
        if (( status == 0 )); then status=2; fi
    fi
fi
exit "$status"

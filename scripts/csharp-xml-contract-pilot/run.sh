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
case "$project$pilot${TMPDIR:-/tmp}" in
    *';'*|*'%'*|*','*|*"'"*|*$'\t'*|*$'\n'*)
        printf '%s\n' 'An MSBuild path contains an unsupported special character.' >&2
        exit 2
        ;;
esac
base=$(git -C "$root" rev-parse --verify --end-of-options "$3^{commit}")
dotnet=${DOTNET:-dotnet}
cd "$root"

after=$("$dotnet" msbuild "$project" -nologo -getProperty:CustomAfterMicrosoftCommonTargets)
if [[ -n "$after" && ("$after" != */Custom.After.Microsoft.Common.targets || -e "$after") ]]; then
    printf '%s\n' 'The project already uses an MSBuild after-targets import. The pilot did not replace it.' >&2
    exit 2
fi

scratch=$(mktemp -d "${TMPDIR:-/tmp}/codexskill-xml-pilot.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
printf '%s\n' "XML pilot: comparing the working tree to $base (tracked code only)."
status="$scratch/status"
ranges="$scratch/kcs0042-changed-lines.tsv"
git --no-pager diff --no-ext-diff --no-textconv --find-renames --diff-filter=ACMR --name-status -z "$base" -- '*.cs' > "$status"
: > "$ranges"
while IFS= read -r -d '' kind && IFS= read -r -d '' old; do
    new=$old
    if [[ "$kind" == R* || "$kind" == C* ]]; then
        IFS= read -r -d '' new
    fi
    if [[ "$new" == *$'\t'* || "$new" == *$'\n'* || "$root" == *$'\t'* || "$root" == *$'\n'* ]]; then
        printf '%s\n' 'The pilot cannot encode tabs or newlines in a source path.' >&2
        exit 2
    fi
    git --no-pager --literal-pathspecs diff --no-ext-diff --no-textconv --no-color --find-renames --unified=0 "$base" -- "$old" "$new" |
        KCS_XML_SOURCE="$root/$new" awk '/^@@ / { split(substr($3,2), a, ","); print ENVIRON["KCS_XML_SOURCE"] "\t" a[1] "\t" (a[2]=="" ? 1 : a[2]) }' >> "$ranges"
done < "$status"

if [[ ! -s "$ranges" ]]; then
    printf '%s\n' 'No tracked C# line changes to check. No project was built.'
    exit 0
fi

"$dotnet" build "$pilot/Pilot.csproj" --configfile "$pilot/NuGet.Config" --artifacts-path "$scratch/build" --disable-build-servers -v:q
args=()
if [[ ${4:-} == --generate-xml ]]; then args+=(-p:KcsXmlPilotGenerateXml=true); fi
if [[ -n ${KCS_XML_PILOT_SARIF:-} ]]; then
    sarif=$(realpath -m -- "$KCS_XML_PILOT_SARIF")
    if [[ -e "$sarif" || ! -d "$(dirname "$sarif")" ]]; then
        printf '%s\n' 'Choose a new SARIF file within an existing directory.' >&2
        exit 2
    fi
    case "$sarif" in
        *';'*|*'%'*|*','*|*"'"*|*$'\t'*|*$'\n'*)
            printf '%s\n' 'The SARIF path contains an unsupported special character.' >&2
            exit 2
            ;;
    esac
    args+=(-p:KcsXmlPilotSarif="$sarif")
fi
"$dotnet" build "$project" --no-restore \
    -p:CustomAfterMicrosoftCommonTargets="$pilot/Pilot.targets" \
    -p:KcsXmlPilotEnabled=true -p:KcsXmlPilotProject="$project" \
    -p:KcsXmlPilotAnalyzer="$scratch/build/bin/Pilot/debug/CodexSkill.CSharpXmlContractPilot.dll" \
    -p:KcsXmlPilotRanges="$ranges" "${args[@]}"

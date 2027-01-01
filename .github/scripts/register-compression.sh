set -euo pipefail

listing=https://vpm.kiba.red/index.json
adapter=com.kibalab.tsmp.compression.andc
library=com.kibalab.andc

download() {
  local repo=$1 id=$2 version=$3
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]]
  local url="https://github.com/kibalab/$repo/releases/download/v$version/$id-$version.zip"
  curl -fsSL --retry 3 --max-time 60 "$url" -o "$id.zip"
  unzip -p "$id.zip" package.json > "$id.json"
  jq -e --arg id "$id" --arg version "$version" '.name == $id and .version == $version' "$id.json" >/dev/null
  jq --arg repo "kibalab/$repo" --arg url "$url" \
    '{repo:$repo, download_url:$url, package_id:.name, version:.version, package_json:.}' \
    "$id.json" > "$id-release.json"
}

register() {
  local id=$1 version url hash entry
  version=$(jq -er .version "$id.json")
  url=$(jq -er .download_url "$id-release.json")
  hash=$(sha256sum "$id.zip" | cut -d' ' -f1)
  for attempt in {1..12}; do
    entry=$(curl -fsS --retry 3 --max-time 20 "$listing?check=$GITHUB_RUN_ID-$id-$attempt" |
      jq -c --arg id "$id" --arg v "$version" '.packages[$id].versions[$v]')
    if [[ "$entry" != null ]]; then
      jq -e --arg hash "$hash" --arg url "$url" \
        '.url == $url and (.zipSHA256 | ascii_downcase) == $hash' <<< "$entry" >/dev/null
      echo "Verified $id@$version ($hash)"
      return
    fi
    if [[ "$attempt" == 1 ]]; then
      curl --fail-with-body -sS --max-time 90 https://vpm.kiba.red/api/webhook/release \
        -H "X-Api-Key: ${VPM_API_KEY:?Missing VPM_API_KEY}" \
        -H 'Content-Type: application/json' --data-binary "@$id-release.json"
    fi
    sleep 5
  done
  echo "::error::Missing VPM entry for $id@$version"
  exit 1
}

version=$(jq -er --arg id "$adapter" '.dependencies[$id]' Packages/com.kibalab.tsmp.core/package.json)
cd "$RUNNER_TEMP"
download TSMPCompression-ANDC "$adapter" "$version"
download ANDC "$library" "$(jq -er --arg id "$library" '.dependencies[$id]' "$adapter.json")"
register "$library"
register "$adapter"

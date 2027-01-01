#!/usr/bin/env bash
set -euo pipefail
umask 077

VERSION="${DISAPPEAR_VERSION:-v2.0.1}"
INSTALL_DIR="${HOME}/.disappear/app"
BIN_DIR="${HOME}/.local/bin"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required. Install from https://nodejs.org" >&2
  exit 1
fi
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; then
  echo "Error: Node.js 20+ is required (found $(node -v))." >&2
  exit 1
fi

STAGE_DIR="$(mktemp -d)"
trap 'rm -rf "${STAGE_DIR}"' EXIT

echo "Installing Disappear (${VERSION}, 0 dependencies) into ${INSTALL_DIR}..."
TARBALL_URL="https://github.com/agavish/disappear/archive/refs/heads/main.tar.gz"
if [[ "${VERSION}" != "main" ]]; then
  # Fall back cleanly to main if tag has not been pushed yet
  if curl -fsSLI "https://github.com/agavish/disappear/archive/refs/tags/${VERSION}.tar.gz" >/dev/null 2>&1; then
    TARBALL_URL="https://github.com/agavish/disappear/archive/refs/tags/${VERSION}.tar.gz"
  fi
fi

curl -fsSL "${TARBALL_URL}" | tar -xz -C "${STAGE_DIR}" --strip-components=1
chmod +x "${STAGE_DIR}/cli/disappear.js"

mkdir -p "$(dirname "${INSTALL_DIR}")" "${BIN_DIR}"
rm -rf "${INSTALL_DIR}.prev"
[[ -d "${INSTALL_DIR}" ]] && mv "${INSTALL_DIR}" "${INSTALL_DIR}.prev"
mv "${STAGE_DIR}" "${INSTALL_DIR}"
rm -rf "${INSTALL_DIR}.prev"
ln -sf "${INSTALL_DIR}/cli/disappear.js" "${BIN_DIR}/disappear"

echo ""
echo "Disappear installed cleanly!"
echo "  Run: disappear"
if [[ ":${PATH}:" != *":${BIN_DIR}:"* ]]; then
  echo "  Add to PATH: export PATH=\"\$HOME/.local/bin:\$PATH\""
fi

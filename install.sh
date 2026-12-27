#!/usr/bin/env bash
set -euo pipefail

REPO_TARBALL="https://github.com/agavish/disappear/archive/refs/heads/main.tar.gz"
INSTALL_DIR="${HOME}/.disappear/app"
BIN_DIR="${HOME}/.local/bin"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 20+ is required. Install from https://nodejs.org" >&2
  exit 1
fi

echo "Installing Disappear into ${INSTALL_DIR}..."
rm -rf "${INSTALL_DIR}"
mkdir -p "${INSTALL_DIR}" "${BIN_DIR}"

curl -fsSL "${REPO_TARBALL}" | tar -xz --strip-components=1 -C "${INSTALL_DIR}"
(cd "${INSTALL_DIR}" && npm install --no-audit --no-fund && npm run build)

chmod +x "${INSTALL_DIR}/cli/disappear.js"
ln -sf "${INSTALL_DIR}/cli/disappear.js" "${BIN_DIR}/disappear"

echo ""
echo "Disappear installed!"
if [[ ":${PATH}:" != *":${BIN_DIR}:"* ]]; then
  echo "Add to your PATH if needed: export PATH=\"\$HOME/.local/bin:\$PATH\""
fi
echo "Run: ${BIN_DIR}/disappear"

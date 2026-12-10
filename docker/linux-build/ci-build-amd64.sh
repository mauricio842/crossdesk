#!/usr/bin/env bash
# Runs inside the crossdesk/ubuntu20.04 build image (custom-linux.yml, amd64 job).
# The job runs on the host so the runner disk can be freed before the large
# image is pulled; this script repeats the steps of the container job.
set -euo pipefail

: "${VERSION_NUM:?VERSION_NUM is required}"
: "${XMAKE_MIN_VERSION:?XMAKE_MIN_VERSION is required}"
ARCH=amd64

git config --global --add safe.directory '*'

echo "::group::Apply minirtc security patch"
(
  cd deps/submodules/minirtc
  git apply --ignore-whitespace --verbose ../../patches/minirtc-security.patch
  grep -q "never fall back to plaintext" src/transport/ice_transport.cpp
  grep -q "check the server name on every platform" src/ws/ws_client.cpp
)
echo "::endgroup::"

echo "::group::Ensure minimum Xmake version"
curl -fsSL --retry 5 -o /usr/local/bin/xmake-new \
  "https://github.com/xmake-io/xmake/releases/download/v${XMAKE_MIN_VERSION}/xmake-bundle-v${XMAKE_MIN_VERSION}.linux.x86_64"
chmod +x /usr/local/bin/xmake-new
mv -f /usr/local/bin/xmake-new /usr/local/bin/xmake
export PATH="/usr/local/bin:${PATH}"
hash -r
command -v xmake
XMAKE_MIN_VERSION="$XMAKE_MIN_VERSION" bash .github/actions/ensure-xmake/check-version.sh --verify
echo "::endgroup::"

echo "::group::Verify Linux build image"
EXPECTED_ARCH="$ARCH" bash docker/linux-build/verify-build-image.sh
echo "::endgroup::"

echo "::group::Ensure Linux desktop build dependencies"
if ! pkg-config --exists dbus-1 fribidi libdrm fuse fuse3; then
  apt-get update
  apt-get install -y --no-install-recommends \
    libdbus-1-dev libfribidi-dev libdrm-dev libfuse-dev libfuse3-dev
  rm -rf /var/lib/apt/lists/*
fi
if [[ ! -f /opt/crossdesk-pipewire-sdk/include/pipewire-0.3/pipewire/pipewire.h ||
      ! -f /opt/crossdesk-pipewire-sdk/include/spa-0.2/spa/param/video/format-utils.h ]]; then
  install-crossdesk-pipewire-sdk
fi
pkg-config --exists dbus-1 fribidi libdrm fuse fuse3
echo "::endgroup::"

echo "::group::Build CrossDesk"
export CUDA_PATH=/usr/local/cuda
export XMAKE_GLOBALDIR=/data
( while true; do
    echo "[res] $(date -u +%T) disk=$(df -h / | awk 'NR==2{print $4" free"}') mem=$(free -m | awk '/Mem/{print $3"/"$2"MB"}')"
    sleep 60
  done ) &
MONITOR=$!
trap 'kill $MONITOR 2>/dev/null || true' EXIT
xmake f -v --CROSSDESK_VERSION="${VERSION_NUM}" --USE_CUDA=true --USE_WAYLAND=true \
  --cc=gcc-10 --cxx=g++-10 --root -y
xmake b -vy -j2 --root crossdesk
echo "::endgroup::"

echo "::group::Package"
bash "./apps/desktop/scripts/linux/pkg_${ARCH}.sh" "${VERSION_NUM}"
echo "::endgroup::"

echo "::group::Verify packages"
apt-get update
for PACKAGE in crossdesk crossdesk-virtual-desktop-xfce; do
  FILE="${GITHUB_WORKSPACE}/${PACKAGE}-linux-${ARCH}-${VERSION_NUM}.deb"
  test -s "$FILE"
  apt-get install --simulate "$FILE"
  VERIFY_DIR="$(mktemp -d)"
  dpkg-deb --extract "$FILE" "$VERIFY_DIR"
  verify-crossdesk-glibc-baseline "$VERIFY_DIR" 2.31
  # The compiler may split this short string into 8-byte constants.
  BIN="$VERIFY_DIR/usr/lib/crossdesk/crossdesk-bin"
  if ! grep -qaF "api.techbench.net" "$BIN"; then
    grep -qaF "api.tech" "$BIN"
    grep -qaF "bench.ne" "$BIN"
  fi
done
echo "::endgroup::"

#!/bin/sh
# A release's own Linux tarballs, checked against its SHA256SUMS.txt, laid out as image.sh wants them:
#   scripts/ci/released-linux.sh <folder> <tag> <version>    (GH_TOKEN, GITHUB_REPOSITORY)
set -eu
mkdir -p "$1" && cd "$1"
gh release download "$2" --repo "$GITHUB_REPOSITORY" --pattern "ducter-$3-linux-*.tar.gz" --pattern SHA256SUMS.txt
for arch in arm64 x64; do
  name="ducter-$3-linux-$arch"
  grep "  $name.tar.gz\$" SHA256SUMS.txt | sha256sum -c -
  tar -xzf "$name.tar.gz"
  mv "$name" "linux-$arch"
done

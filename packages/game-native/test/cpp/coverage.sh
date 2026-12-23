#!/bin/bash
# Prints the coverage of the renderer and fails when it drops. Needs Clang and llvm-cov.
set -euo pipefail
cd "$(dirname "$0")/../.."
build=build/cpp-coverage
if command -v xcrun >/dev/null; then llvm=(xcrun); else llvm=(); fi
cmake -S test/cpp -B $build -DCOVERAGE=ON -DCMAKE_CXX_COMPILER="${CXX:-clang++}"
cmake --build $build --parallel
LLVM_PROFILE_FILE=$build/tests.profraw $build/renderer-tests
"${llvm[@]}" "${LLVM_PROFDATA:-llvm-profdata}" merge -sparse $build/tests.profraw -o $build/tests.profdata
cov=("${llvm[@]}" "${LLVM_COV:-llvm-cov}")
options=($build/renderer-tests -instr-profile=$build/tests.profdata "-ignore-filename-regex=test/cpp|doctest")
"${cov[@]}" report "${options[@]}"
"${cov[@]}" export -summary-only "${options[@]}" | node -e '
  const { lines, branches } = JSON.parse(require("node:fs").readFileSync(0)).data[0].totals;
  if (lines.percent < 97 || branches.percent < 94) {
    console.error("The coverage is below 97% of lines or 94% of branches");
    process.exit(1);
  }'

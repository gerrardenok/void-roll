#!/bin/bash
# Prints the coverage of the renderer and fails when it drops. Needs Clang and llvm-cov.
set -euo pipefail
cd "$(dirname "$0")/../.."
build=build/cpp-coverage
if command -v xcrun >/dev/null; then
  profdata=(xcrun llvm-profdata) cov=(xcrun llvm-cov)
else
  # The tools have to be of the same version as the compiler.
  llvm=$(dirname "$(readlink -f "$(command -v clang++)")")
  profdata=("$llvm/llvm-profdata") cov=("$llvm/llvm-cov")
fi
cmake -S test/cpp -B $build -DCOVERAGE=ON -DCMAKE_CXX_COMPILER=clang++
cmake --build $build --parallel
LLVM_PROFILE_FILE=$build/tests.profraw $build/renderer-tests
"${profdata[@]}" merge -sparse $build/tests.profraw -o $build/tests.profdata
options=($build/renderer-tests -instr-profile=$build/tests.profdata "-ignore-filename-regex=test/cpp|doctest")
"${cov[@]}" report "${options[@]}"
"${cov[@]}" export -summary-only "${options[@]}" | node -e '
  const { lines, branches } = JSON.parse(require("node:fs").readFileSync(0)).data[0].totals;
  if (lines.percent < 97 || branches.percent < 94) {
    console.error("The coverage is below 97% of lines or 94% of branches");
    process.exit(1);
  }'

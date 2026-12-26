// Renders scenes from the standard input. Used by the tests and the preview.
// Input: columns, rows, cell width, cell height, 256 shades, then scenes, each after its length.
// Output: the last grid and its detail.
// A negative length is a burst of particles: -(1 + burst), count.
#include <cstdio>
#include <vector>

#include "../cpp/AsciiRenderer.h"

namespace {
bool read(double* to, size_t count) {
  return std::fread(to, sizeof(double), count, stdin) == count;
}
} // namespace

int main() {
  double size[4];
  uint8_t shades[256];
  if (!read(size, 4) || std::fread(shades, 1, 256, stdin) != 256) return 2;
  voidroll::AsciiRenderer renderer;
  const int columns = static_cast<int>(size[0]), rows = static_cast<int>(size[1]);
  renderer.resize(columns, rows, size[2], size[3], shades);
  std::vector<uint8_t> grid(static_cast<size_t>(columns) * static_cast<size_t>(rows) * 4);
  std::vector<uint8_t> detail(grid.size() * voidroll::kDetail * voidroll::kDetail);
  double length;
  bool ok = false;
  while (read(&length, 1)) {
    if (length < 0) {
      double count;
      if (!read(&count, 1)) return 2;
      renderer.emit(static_cast<voidroll::Burst>(static_cast<int>(-length) - 1), static_cast<int>(count));
      continue;
    }
    std::vector<double> scene(static_cast<size_t>(length));
    if (!read(scene.data(), scene.size())) return 2;
    ok = renderer.render(scene.data(), scene.size(), grid.data(), grid.size(), detail.data(), detail.size());
  }
  if (!ok) return 3;
  std::fwrite(grid.data(), 1, grid.size(), stdout);
  std::fwrite(detail.data(), 1, detail.size(), stdout);
  return 0;
}

#include <doctest.h>

#include <algorithm>
#include <map>
#include <string>

#include "Scene.h"

using namespace voidroll;
using test::Scene;
using test::Screen;

namespace {

Screen shown(const Scene& scene) {
  Screen screen;
  REQUIRE(screen.draw(scene));
  return screen;
}

/** From the top to the bottom of one column: is the sky covered. */
std::string columnOf(const Scene& scene, const Scene& empty, int column) {
  const auto with = shown(scene).cells(), without = shown(empty).cells();
  std::string text;
  for (size_t i = 0; i < with.size(); i++) {
    if (with[i].column != column) continue;
    const bool same = with[i].light == without[i].light && with[i].drawn == without[i].drawn;
    text += same ? '.' : with[i].drawn == '=' ? '=' : '#';
  }
  return text;
}

} // namespace

TEST_CASE("every location looks different, from both views") {
  for (const double firstPerson : {0.0, 1.0}) {
    std::map<std::vector<uint8_t>, int> pictures;
    for (int biome = Wasteland; biome <= Void; biome++) {
      Scene scene(static_cast<Biome>(biome));
      scene[scene::FirstPerson] = firstPerson;
      scene[scene::Distance] = 400;
      scene.from = 388;
      pictures[shown(scene).grid] = biome;
    }
    CHECK(pictures.size() == 8);
  }
}

TEST_CASE("locations follow each other") {
  Scene scene(Forest);
  const auto forest = shown(scene).grid;
  scene.biomes = {Forest, -100, 40, City, 40, 90, Void, 90, 5000};
  CHECK(shown(scene).grid != forest);
  // The void glows from far away, but not for ever, and not for long after it.
  scene.biomes = {Forest, -100, 300, Void, 300, 5000};
  const auto near = shown(scene).grid;
  CHECK(near != forest);
  scene.biomes = {Forest, -100, 900, Void, 900, 5000};
  CHECK(shown(scene).grid == forest);
  scene.biomes = {Void, -900, -500, Forest, -500, 5000};
  CHECK(shown(scene).grid == forest);
}

TEST_CASE("obstacles are painted in the danger color") {
  const int nothing = shown(Scene()).danger();
  for (const ObstacleType type : {Wall, SlidingWall, Riser, Boulder, Beam, Pit, Trapdoor}) {
    CAPTURE(int(type));
    Scene scene;
    scene.obstacles = {{type, 30, -3, 3, 2, type == Pit || type == Trapdoor ? 0 : 1.2}};
    CHECK(shown(scene).danger() > nothing + 10);
  }
}

TEST_CASE("an obstacle only covers its part of the road") {
  Scene scene;
  scene.obstacles = {{Wall, 30, 1, 4}};
  const Screen screen = shown(scene);
  const auto isDanger = [](const test::Cell& c) { return c.isDanger(); };
  CHECK(screen.count([&](const test::Cell& c) { return isDanger(c) && c.column < 36; }) == 0);
  CHECK(screen.count([&](const test::Cell& c) { return isDanger(c) && c.column > 40; }) > 10);
}

TEST_CASE("a passed wall sinks and a passed beam is gone") {
  Scene scene;
  scene.obstacles = {{Wall, 19, -4, 4, 0.5, 1.2}};
  const int near = shown(scene).danger();
  scene[scene::Distance] = 21.5;
  CHECK(shown(scene).danger() < near);
  scene.obstacles = {{Beam, 20}};
  CHECK(shown(scene).count('X') == 0);
  scene[scene::Distance] = 17;
  CHECK(shown(scene).count('X') > 0);
}

TEST_CASE("a trapdoor and a riser announce themselves") {
  Scene scene;
  const Screen plain = shown(scene);
  scene.obstacles = {{Trapdoor, 28, -4, -4, 3, 0}};
  const Screen closed = shown(scene);
  CHECK(closed.count('#') > plain.count('#'));
  scene.obstacles = {{Trapdoor, 28, -4, 2, 3, 0}};
  CHECK(shown(scene).grid != closed.grid);
  scene.obstacles = {{Riser, 25, -4, 4, 2, 0}};
  CHECK(shown(scene).danger() > plain.danger());
}

TEST_CASE("arrows show where to jump") {
  Scene scene;
  scene.obstacles = {{Wall, 30, -4, 4, 1, 1.2, true}};
  scene[scene::Speed] = 15;
  CHECK(shown(scene).count('^') > 0);
  scene.obstacles[0].full = false;
  CHECK(shown(scene).count('^') == 0);
}

TEST_CASE("a wall casts a shadow before itself") {
  Scene scene;
  scene.obstacles = {{Wall, 26, -4, 4, 1, 0.31}};
  const auto light = [](const Scene& s) {
    int sum = 0;
    for (const auto& cell : shown(s).cells()) {
      if (cell.row > 45 && cell.column > 30 && cell.column < 50 && !cell.isDanger()) sum += cell.light;
    }
    return sum;
  };
  const int shaded = light(scene);
  scene.obstacles[0].height = 0.3;
  CHECK(shaded < light(scene));
}

TEST_CASE("the floor of a pit is dark") {
  Scene scene;
  const auto dark = [&] {
    return shown(scene).count([](const test::Cell& c) { return c.light < 15 && c.row > 60; });
  };
  const int before = dark();
  scene.obstacles = {{Pit, 16, -4, 4, 12, 0}};
  CHECK(dark() > before + 200);
  // Not even the color behind the characters is the one of the road.
  const Screen screen = shown(scene);
  int floor = 0;
  for (size_t i = 0; i < screen.grid.size(); i += 4) {
    const bool low = i / 4 / 80 > 60 && screen.grid[i + 1] < 15;
    floor += low && screen.grid[i + 3] == int(Part::Sky) ? 1 : 0;
  }
  CHECK(floor > 200);
}

TEST_CASE("rails, open edges and bends") {
  Scene scene;
  const Screen rails = shown(scene);
  CHECK(rails.count('<') + rails.count('>') == 0);
  scene.rail = 0;
  const Screen open = shown(scene);
  CHECK(open.danger() > rails.danger() + 20);
  CHECK(open.count('!') > 0);
  scene.curvature = 0.02;
  CHECK(shown(scene).count('>') > 0);
  scene.curvature = -0.02;
  CHECK(shown(scene).count('<') > 0);
}

TEST_CASE("the road has rails before its start") {
  Scene scene;
  scene.rail = 0;
  scene.from = -12;
  const auto danger = [&](double distance) {
    // The edges near the ball are only seen on a wide screen.
    Screen wide(200, 50);
    scene[scene::Distance] = distance;
    wide.draw(scene);
    return wide.count([](const test::Cell& c) { return c.isDanger() && c.row > 45; });
  };
  CHECK(danger(0) == 0);
  CHECK(danger(10) > 0);
}

TEST_CASE("gates are checkered, arches are plain") {
  Scene scene;
  scene.gates = {40};
  const Screen screen = shown(scene);
  CHECK(screen.danger() > shown(Scene()).danger() + 10);
  // Arches grow out of the ground where their location begins and stand 11 metres apart.
  Scene arches(Arches);
  arches.biomes = {Arches, 0, 5000};
  const Screen later = [&] {
    arches[scene::Distance] = 100;
    arches.from = 88;
    return shown(arches);
  }();
  arches[scene::Distance] = -5;
  arches.from = -17;
  CHECK(later.count('=') > shown(arches).count('='));
}

TEST_CASE("a hill hides what is behind it") {
  Scene scene;
  scene.slope = 0.2;
  const auto up = shown(scene).grid;
  scene.slope = -0.2;
  CHECK(shown(scene).grid != up);
}

TEST_CASE("one bridge overhead has a bright edge, an underside and pillars") {
  Scene scene;
  Scene bridge;
  bridge.decks = {{40, 46, -6, 6, 9}};
  const std::string column = columnOf(bridge, scene, 40);
  CHECK(std::count(column.begin(), column.end(), '=') >= 1);
  CHECK(shown(bridge).count('|') > shown(scene).count('|'));
}

TEST_CASE("the sky is seen between two bridges of different height") {
  Scene scene;
  SUBCASE("over one another") { scene.decks = {{40, 44, -30, 30, 14}, {40, 44, -30, 30, 9}}; }
  // The second begins where the first ends.
  SUBCASE("in a row") { scene.decks = {{40, 50, -30, 30, 14}, {50, 60, -30, 30, 9}}; }
  const std::string column = columnOf(scene, Scene(), 40);
  CAPTURE(column);
  const size_t gap = column.find('.', column.find('='));
  CHECK(gap < column.find('=', gap));
  CHECK(std::count(column.begin(), column.end(), '=') == 2);
}

TEST_CASE("a long bridge has one front edge at any height") {
  Scene scene;
  for (int i = 0; i < 40; i++) scene.decks.push_back({40.0 + i, 41.0 + i, -30, 30, 11 - i * 0.12});
  int edges = 0;
  bool onEdge = false;
  for (const auto& cell : shown(scene).cells()) {
    if (cell.column != 40 || cell.row > 39) continue;
    const bool edge = cell.drawn == '=' || cell.drawn == '#';
    edges += edge && !onEdge ? 1 : 0;
    onEdge = edge;
  }
  CHECK(edges == 1);
}

TEST_CASE("more bridges than a column can remember") {
  Scene scene;
  for (int i = 0; i < 8; i++) scene.decks.push_back({40, 60, -30, 30, 6 + i * 4.0});
  CHECK(shown(scene).grid != shown(Scene()).grid);
}

TEST_CASE("a road beside is drawn with its supports") {
  // Nothing hides it in the void.
  Scene scene(Void);
  const auto plain = shown(scene).grid;
  for (const double height : {3.0, -3.0}) {
    CAPTURE(height);
    scene.decks = {{25, 70, 8, 16, height}};
    CHECK(shown(scene).grid != plain);
  }
  scene.biomes[0] = Canyon;
  scene.decks = {{25, 70, 8, 16, -60}};
  CHECK(shown(scene).grid == shown(Scene()).grid);
}

TEST_CASE("a bridge that does not reach the edge of the road needs no pillar") {
  Scene scene;
  scene.decks = {{40, 46, 9, 20, 9}};
  CHECK(shown(scene).count('|') <= shown(Scene()).count('|') + 2);
}

TEST_CASE("sparks") {
  Scene scene;
  const auto plain = shown(scene).cells();
  const auto drawnBy = [&](std::initializer_list<double> sparks) {
    scene.sparks = sparks;
    const auto cells = shown(scene).cells();
    int changed = 0;
    for (size_t i = 0; i < cells.size(); i++) changed += cells[i].light != plain[i].light ? 1 : 0;
    return changed;
  };
  SUBCASE("shine on the road") { CHECK(drawnBy({24, 2.5}) > 3); }
  SUBCASE("are cut by the edges of the screen") {
    CHECK(drawnBy({17, -1.5, 17, 1.5, 15.5, 0}) > 0);
    CHECK(drawnBy({17, 90}) == 0);
    CHECK(drawnBy({17, -90}) == 0);
  }
  SUBCASE("hide behind a wall") {
    scene.obstacles = {{Wall, 26, -4, 4, 1, 3}};
    const auto wall = shown(scene).grid;
    scene.sparks = {40, 0};
    CHECK(shown(scene).grid == wall);
  }
}

TEST_CASE("every part of the picture has its own material") {
  Scene scene(City);
  scene.obstacles = {{Wall, 30, -4, 0}};
  scene.decks = {{40, 46, -30, 30, 9}};
  const Screen screen = shown(scene);
  std::map<int, int> parts;
  for (size_t i = 3; i < screen.grid.size(); i += 4) {
    const int part = screen.grid[i] % kParts;
    // The sky belongs to no location.
    REQUIRE(screen.grid[i] / kParts == (part == int(Part::Sky) ? 0 : City));
    parts[part]++;
  }
  for (const Part part : {Part::Sky, Part::Road, Part::Edge, Part::Obstacle, Part::Land, Part::Structure, Part::Ball}) {
    CAPTURE(int(part));
    CHECK(parts[int(part)] > 10);
  }
}

// The players complained that the road flickers and melts together at speed.
TEST_CASE("the road and its edges are calm at full speed") {
  for (const double rail : {0.0, 1.0}) {
    CAPTURE(rail);
    Scene scene;
    scene.rail = rail;
    scene.metres = 220;
    scene[scene::Speed] = 28;
    Screen screen(124, 160);
    screen.draw(scene, 120);
    std::map<int, int> seen, changed;
    for (int frame = 0; frame < 60; frame++) {
      const auto before = screen.grid;
      scene[scene::Distance] += 28.0 / 60;
      screen.draw(scene);
      for (size_t i = 0; i < before.size(); i += 4) {
        if (before[i + 3] != screen.grid[i + 3]) continue;
        const int part = before[i + 3] % kParts;
        seen[part]++;
        changed[part] += before[i] != screen.grid[i] ? 1 : 0;
      }
    }
    CHECK(changed[int(Part::Road)] < seen[int(Part::Road)] * 0.12);
    CHECK(changed[int(Part::Edge)] < seen[int(Part::Edge)] * 0.12);
  }
}

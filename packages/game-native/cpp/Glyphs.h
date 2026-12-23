#pragma once

#include <string_view>

namespace voidroll {

// Characters of the atlas, in the order of their numbers. Keep in step with src/glyphs.ts.
inline constexpr std::string_view kGlyphs =
    " .'`:,;-~_=+*^\"!|/\\<>()[]{}ilcoxsevnzaXYZOQ0KNMW#%&@$8B";
constexpr int kGlyphCount = static_cast<int>(kGlyphs.size());

// A character that is not in the atlas does not compile.
consteval int glyphIndex(char c) {
  const size_t index = kGlyphs.find(c);
  if (index == std::string_view::npos) throw "The atlas has no such character";
  return static_cast<int>(index);
}

constexpr int gDash = glyphIndex('-');
constexpr int gEquals = glyphIndex('=');
constexpr int gBar = glyphIndex('|');
constexpr int gSlash = glyphIndex('/');
constexpr int gHash = glyphIndex('#');
constexpr int gRight = glyphIndex('>');
constexpr int gLeft = glyphIndex('<');
constexpr int gJump = glyphIndex('^');
constexpr int gCross = glyphIndex('X');
constexpr int gMark = glyphIndex('!');
constexpr int gStar = glyphIndex('*');
constexpr int gPlus = glyphIndex('+');
constexpr int gDot = glyphIndex('.');

} // namespace voidroll

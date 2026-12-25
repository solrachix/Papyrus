#include "PapyrusComicBalloon.h"

#include <cassert>
#include <cmath>
#include <cstdint>
#include <vector>

namespace {
constexpr int kWidth = 900;
constexpr int kHeight = 1200;
constexpr uint32_t kArt = 0xff3a6ea5;
constexpr uint32_t kPaper = 0xfffdfdfd;
constexpr uint32_t kInk = 0xff101010;

struct Page {
  std::vector<uint32_t> pixels = std::vector<uint32_t>(kWidth * kHeight, kArt);

  void rect(int left, int top, int right, int bottom, uint32_t colour) {
    for (int y = top; y < bottom; ++y)
      for (int x = left; x < right; ++x) pixels[y * kWidth + x] = colour;
  }
  void ellipse(int cx, int cy, int rx, int ry, uint32_t colour) {
    for (int y = cy - ry; y <= cy + ry; ++y)
      for (int x = cx - rx; x <= cx + rx; ++x) {
        const float dx = static_cast<float>(x - cx) / rx, dy = static_cast<float>(y - cy) / ry;
        if (dx * dx + dy * dy <= 1) pixels[y * kWidth + x] = colour;
      }
  }
  // Lines of ring-shaped letters, like an "o": the paper inside them is closed.
  void text(int cx, int cy, int lines, int letters) {
    for (int line = 0; line < lines; ++line)
      for (int i = 0; i < letters; ++i) {
        const int x = cx - letters * 7 + i * 14, y = cy - lines * 11 + line * 22;
        rect(x, y, x + 11, y + 14, kInk);
        rect(x + 3, y + 3, x + 8, y + 11, kPaper);
      }
  }
  bool find(float x, float y, float box[4]) const {
    return papyrus_comic_find_balloon(pixels.data(), kWidth, kHeight, x / kWidth, y / kHeight, box) == 1;
  }
};

bool covers(const float box[4], int left, int top, int right, int bottom) {
  return box[0] * kWidth <= left && box[1] * kHeight <= top && box[2] * kWidth >= right && box[3] * kHeight >= bottom;
}

bool smaller_than(const float box[4], int width, int height) {
  return (box[2] - box[0]) * kWidth < width && (box[3] - box[1]) * kHeight < height;
}
}  // namespace

int main() {
  float box[4] = {};

  // A plain balloon, tapped between the lines, on a letter and inside a letter.
  Page plain;
  plain.ellipse(300, 400, 130, 70, kPaper);
  plain.text(300, 400, 3, 11);
  for (const float y : {388.0f, 392.0f, 400.0f}) {
    assert(plain.find(300, y, box));
    assert(covers(box, 223, 367, 377, 429));
    assert(smaller_than(box, 320, 200));
  }

  // Art without a balloon, and paper without letters.
  assert(!plain.find(700, 900, box));
  Page empty;
  empty.ellipse(300, 400, 130, 70, kPaper);
  assert(!empty.find(300, 400, box));

  // A balloon open to the white page margin has no outline.
  Page open;
  open.rect(0, 0, kWidth, 60, kPaper);
  open.rect(200, 60, 420, 170, kPaper);
  open.text(310, 110, 3, 11);
  assert(open.find(310, 105, box));
  assert(covers(box, 233, 77, 387, 139));
  assert(smaller_than(box, 320, 200));

  // Two balloons that touch: only the one under the tap.
  Page pair;
  pair.ellipse(300, 400, 130, 60, kPaper);
  pair.ellipse(330, 505, 130, 60, kPaper);
  pair.text(300, 400, 2, 11);
  pair.text(330, 505, 2, 11);
  assert(pair.find(300, 400, box));
  assert(covers(box, 223, 378, 377, 414));
  assert(box[3] * kHeight < 483);

  // A band around the tap answers like the whole page.
  float band[4] = {};
  const int top = 20, height = 760;
  assert(papyrus_comic_find_balloon(plain.pixels.data() + top * kWidth, kWidth, height,
                                    300.0f / kWidth, (400.0f - top) / height, band));
  assert(plain.find(300, 400, box));
  assert(std::fabs(band[0] - box[0]) < 0.001f && std::fabs(band[2] - box[2]) < 0.001f);
  assert(std::fabs((band[1] * height + top) - box[1] * kHeight) < 2.5f);

  // Taps at the edges and bad input.
  plain.find(0, 0, box);
  plain.find(kWidth, kHeight, box);
  assert(!papyrus_comic_find_balloon(nullptr, kWidth, kHeight, 0.5f, 0.5f, box));
  assert(!papyrus_comic_find_balloon(plain.pixels.data(), 4, 4, 0.5f, 0.5f, box));
  assert(!papyrus_comic_find_balloon(plain.pixels.data(), kWidth, kHeight, NAN, 0.5f, box));
  return 0;
}

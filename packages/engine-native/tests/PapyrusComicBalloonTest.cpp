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
  bool find(float x, float y, float box[4], uint8_t *shape = nullptr) const {
    return papyrus_comic_find_balloon(pixels.data(), kWidth, kHeight, x / kWidth, y / kHeight, box, shape) != 0;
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
                                    300.0f / kWidth, (400.0f - top) / height, band, nullptr));
  assert(plain.find(300, 400, box));
  assert(std::fabs(band[0] - box[0]) < 0.001f && std::fabs(band[2] - box[2]) < 0.001f);
  assert(std::fabs((band[1] * height + top) - box[1] * kHeight) < 2.5f);

  // The outline of a closed balloon, letters included, and nothing around it.
  std::vector<uint8_t> shape(kWidth * kHeight, 7);
  assert(papyrus_comic_find_balloon(plain.pixels.data(), kWidth, kHeight, 300.0f / kWidth, 400.0f / kHeight, box,
                                    shape.data()) == PAPYRUS_COMIC_BALLOON_SHAPED);
  const auto inside = [&](int x, int y) { return shape[y * kWidth + x] == 255; };
  assert(covers(box, 176, 334, 424, 466) && smaller_than(box, 280, 160));
  assert(inside(300, 400) && inside(226, 372) && inside(180, 400) && inside(420, 400));
  assert(!inside(165, 400) && !inside(180, 340) && !inside(420, 460) && !inside(700, 900));

  // An open balloon keeps the rectangle and an empty shape.
  assert(papyrus_comic_find_balloon(open.pixels.data(), kWidth, kHeight, 310.0f / kWidth, 105.0f / kHeight, box,
                                    shape.data()) == 1);
  for (const uint8_t value : shape) assert(value == 0);

  // The picture cut along the outline, at twice the size of the search.
  assert(papyrus_comic_find_balloon(plain.pixels.data(), kWidth, kHeight, 300.0f / kWidth, 400.0f / kHeight, box, shape.data()) == 2);
  const int w = static_cast<int>((box[2] - box[0]) * kWidth) * 2, h = static_cast<int>((box[3] - box[1]) * kHeight) * 2;
  for (const int premultiplied : {0, 1}) {
    std::vector<uint32_t> picture(static_cast<size_t>(w) * h, 0xff804020);
    assert(papyrus_comic_cut_balloon(picture.data(), w, h, shape.data(), kWidth, kHeight, box, premultiplied) == 1);
    assert(picture[static_cast<size_t>(h / 2) * w + w / 2] == 0xff804020);
    assert(picture[0] >> 24 == 0 && picture.back() >> 24 == 0);
    if (premultiplied) assert(picture[0] == 0);
  }
  std::vector<uint32_t> untouched(4, 0xff804020);
  const float backwards[4] = {0.5f, 0.5f, 0.4f, 0.6f};
  assert(!papyrus_comic_cut_balloon(untouched.data(), 2, 2, shape.data(), kWidth, kHeight, backwards, 0));
  assert(!papyrus_comic_cut_balloon(untouched.data(), 2, 2, nullptr, kWidth, kHeight, box, 0));
  assert(untouched[0] == 0xff804020);

  // Paper that fades from green to yellow, with light letters.
  Page shaded;
  for (int y = 330; y <= 470; ++y)
    for (int x = 170; x <= 430; ++x) {
      const float dx = (x - 300) / 130.0f, dy = (y - 400) / 70.0f, d = dx * dx + dy * dy;
      if (d > 1) continue;
      const uint32_t r = static_cast<uint32_t>(150 - 110 * d), g = static_cast<uint32_t>(165 - 20 * d), b = static_cast<uint32_t>(50 + 40 * d);
      shaded.pixels[y * kWidth + x] = 0xff000000 | r << 16 | g << 8 | b;
    }
  for (int i = 0; i < 20; ++i) shaded.rect(230 + i % 10 * 14, 385 + i / 10 * 22, 239 + i % 10 * 14, 401 + i / 10 * 22, 0xfffafafa);
  assert(papyrus_comic_find_balloon(shaded.pixels.data(), kWidth, kHeight, 300.0f / kWidth, 404.0f / kHeight, box, shape.data()) == 2);
  assert(covers(box, 190, 345, 410, 455) && smaller_than(box, 290, 170));

  // Without its letters the balloon is only paper, and each row knows its room.
  assert(papyrus_comic_find_balloon(plain.pixels.data(), kWidth, kHeight, 300.0f / kWidth, 400.0f / kHeight, box, shape.data()) == 2);
  {
    const int left = static_cast<int>(box[0] * kWidth), y0 = static_cast<int>(box[1] * kHeight);
    const int bw = static_cast<int>((box[2] - box[0]) * kWidth), bh = static_cast<int>((box[3] - box[1]) * kHeight);
    std::vector<uint32_t> picture(static_cast<size_t>(bw) * bh);
    for (int y = 0; y < bh; ++y) for (int x = 0; x < bw; ++x) picture[y * bw + x] = plain.pixels[(y + y0) * kWidth + x + left];
    assert(papyrus_comic_cut_balloon(picture.data(), bw, bh, shape.data(), kWidth, kHeight, box, 0));
    float rows[64] = {};
    uint32_t paper = 0;
    assert(papyrus_comic_blank_balloon(picture.data(), bw, bh, rows, 32, &paper) == 1);
    for (int y = bh / 4; y < bh * 3 / 4; ++y)
      for (int x = bw / 5; x < bw * 4 / 5; ++x) assert((picture[y * bw + x] >> 16 & 255) > 230);
    assert((paper & 255) > 240);
    assert(rows[32] < 0.1f && rows[33] > 0.9f);
    assert(rows[2] > rows[32] + 0.1f && rows[3] < rows[33] - 0.1f);
    // Only art: nothing to write on, and the picture stays.
    std::vector<uint32_t> art(100 * 100);
    for (size_t i = 0; i < art.size(); ++i) art[i] = 0xff000000 | (static_cast<uint32_t>(i) * 2654435761u >> 8);
    const std::vector<uint32_t> before = art;
    assert(!papyrus_comic_blank_balloon(art.data(), 100, 100, rows, 32, &paper));
    assert(art == before);
    assert(!papyrus_comic_blank_balloon(nullptr, 100, 100, rows, 32, &paper));
  }

  // Taps at the edges and bad input.
  plain.find(0, 0, box);
  plain.find(kWidth, kHeight, box);
  assert(!papyrus_comic_find_balloon(nullptr, kWidth, kHeight, 0.5f, 0.5f, box, nullptr));
  assert(!papyrus_comic_find_balloon(plain.pixels.data(), 4, 4, 0.5f, 0.5f, box, nullptr));
  assert(!papyrus_comic_find_balloon(plain.pixels.data(), kWidth, kHeight, NAN, 0.5f, box, nullptr));
  return 0;
}

#include "PapyrusComicBalloon.h"

#include <algorithm>
#include <climits>
#include <cmath>
#include <cstdlib>
#include <new>
#include <vector>

// A balloon is a patch of even paper colour with small marks (letters) in it.
// The patch often leaks: into the white page margin, or into the next balloon
// through a tail. Shrinking the patch cuts those necks; it shrinks only as much
// as needed to look like a balloon. When nothing does, the balloon is open to the
// margin and the block of letters around the tap is the answer.
//
// The numbers were measured on 12 free comic pages (96 balloons), in colour and
// in greyscale. Lengths are fractions of the page width.
namespace {
constexpr int kPaperTolerance = 46;
constexpr int kInkContrast = 90;
constexpr int kDarkPaper = 140;
constexpr float kTapRadius = 0.022f;
constexpr float kNecks[] = {0.006f, 0.010f, 0.015f, 0.021f, 0.028f};

using Mask = std::vector<uint8_t>;

struct Box {
  int left, top, right, bottom;
  int width() const { return right - left + 1; }
  int height() const { return bottom - top + 1; }
};

struct Match {
  Box box;
  int letters;
};

inline int red(uint32_t p) { return static_cast<int>(p >> 16 & 255); }
inline int green(uint32_t p) { return static_cast<int>(p >> 8 & 255); }
inline int blue(uint32_t p) { return static_cast<int>(p & 255); }
inline int luma(uint32_t p) { return (red(p) * 77 + green(p) * 150 + blue(p) * 29) >> 8; }
inline int rounded(float value) { return static_cast<int>(std::floor(value + 0.5f)); }

// Letters of one font have similar heights; armour, leaves and stripes do not.
bool same_font(std::vector<int> heights, bool dark_paper) {
  const size_t count = heights.size();
  if (count < 6) return !dark_paper;
  std::sort(heights.begin(), heights.end());
  return static_cast<float>(heights[count * 3 / 4]) <= static_cast<float>(heights[count / 3]) * (dark_paper ? 2.0f : 2.6f);
}

class Finder {
 public:
  Finder(const uint32_t *page, int page_width, int page_height, float tap_x, float tap_y)
      : unit_(static_cast<float>(page_width)) {
    // Only the surroundings of the tap: no balloon is wider or taller.
    const int center_y = static_cast<int>(tap_y * static_cast<float>(page_height));
    const int reach = static_cast<int>(PAPYRUS_COMIC_BALLOON_REACH * unit_);
    x0_ = std::clamp(static_cast<int>((tap_x - PAPYRUS_COMIC_BALLOON_REACH) * unit_), 0, page_width);
    y0_ = std::clamp(center_y - reach, 0, page_height);
    w_ = std::clamp(static_cast<int>((tap_x + PAPYRUS_COMIC_BALLOON_REACH) * unit_), 0, page_width) - x0_;
    h_ = std::clamp(center_y + reach, 0, page_height) - y0_;
    if (w_ < 16 || h_ < 16) return;
    tx_ = std::clamp(static_cast<int>(tap_x * unit_) - x0_, 0, w_ - 1);
    ty_ = std::clamp(center_y - y0_, 0, h_ - 1);
    radius_ = std::max(4, rounded(unit_ * kTapRadius));
    pixels_.resize(static_cast<size_t>(w_) * h_);
    for (int y = 0; y < h_; ++y) {
      const uint32_t *row = page + static_cast<size_t>(y + y0_) * page_width + x0_;
      std::copy(row, row + w_, pixels_.begin() + static_cast<size_t>(y) * w_);
    }
    queue_.resize(pixels_.size());
  }

  // The box in page pixels.
  bool find(Box *out) {
    if (pixels_.empty()) return false;
    for (const uint32_t paper : paper_colours()) {
      Match match;
      if (!search(paper, &match)) continue;
      *out = {match.box.left + x0_, match.box.top + y0_, match.box.right + x0_, match.box.bottom + y0_};
      return true;
    }
    return false;
  }

 private:
  const float unit_;
  int x0_ = 0, y0_ = 0, w_ = 0, h_ = 0, tx_ = 0, ty_ = 0, radius_ = 0;
  std::vector<uint32_t> pixels_;
  std::vector<int> queue_;
  std::vector<Box> letters_;

  int scaled(float fraction) const { return rounded(unit_ * fraction); }

  // The two most common colours around the tap: the paper is one of them.
  std::vector<uint32_t> paper_colours() const {
    std::vector<int> count(4096), r(4096), g(4096), b(4096);
    for (int y = std::max(0, ty_ - radius_); y <= std::min(h_ - 1, ty_ + radius_); ++y) {
      for (int x = std::max(0, tx_ - radius_); x <= std::min(w_ - 1, tx_ + radius_); ++x) {
        const uint32_t p = pixels_[static_cast<size_t>(y) * w_ + x];
        const int key = (red(p) >> 4) << 8 | (green(p) >> 4) << 4 | blue(p) >> 4;
        ++count[key];
        r[key] += red(p);
        g[key] += green(p);
        b[key] += blue(p);
      }
    }
    std::vector<uint32_t> colours;
    for (int n = 0; n < 2; ++n) {
      const int best = static_cast<int>(std::max_element(count.begin(), count.end()) - count.begin());
      const int c = count[best];
      if (c == 0) break;
      colours.push_back(static_cast<uint32_t>(r[best] / c) << 16 | static_cast<uint32_t>(g[best] / c) << 8 |
                        static_cast<uint32_t>(b[best] / c));
      for (int k = 0; k < 4096; ++k) {
        if (std::abs((k >> 8) - (best >> 8)) <= 2 && std::abs((k >> 4 & 15) - (best >> 4 & 15)) <= 2 &&
            std::abs((k & 15) - (best & 15)) <= 2) count[k] = 0;
      }
    }
    return colours;
  }

  bool search(uint32_t paper, Match *out) {
    const bool dark_paper = luma(paper) < kDarkPaper;
    Mask like(pixels_.size());
    for (size_t i = 0; i < pixels_.size(); ++i) {
      const uint32_t p = pixels_[i];
      like[i] = std::abs(red(p) - red(paper)) <= kPaperTolerance && std::abs(green(p) - green(paper)) <= kPaperTolerance &&
                std::abs(blue(p) - blue(paper)) <= kPaperTolerance;
    }
    Mask patch;
    if (!widest_patch(like, &patch)) return false;
    collect_letters(luma(paper), &patch);
    if (letters_.size() < 2) return false;

    const std::vector<int> distance = distances(patch);
    Mask thick(patch.size()), core(patch.size());
    for (const float neck : kNecks) {
      const int cut = std::max(2, scaled(neck));
      for (size_t i = 0; i < thick.size(); ++i) thick[i] = distance[i] > cut * 3;
      const int start = nearest(thick, radius_ * 2);
      if (start < 0) break;
      std::fill(core.begin(), core.end(), 0);
      const int size = flood(thick, &core, start);
      if (!describe(core, cut, size, dark_paper, out)) continue;
      // Two balloons that touch are one patch: keep the block of text under the tap.
      Match block;
      if (text_block(dark_paper, &block) && out->letters - block.letters >= 4) *out = block;
      return true;
    }
    return text_block(dark_paper, out);
  }

  // The biggest patch of paper near the tap: the nearest one may be the hole of an "o".
  bool widest_patch(const Mask &like, Mask *patch) {
    Mask seen(like.size());
    int best = 0, seed = -1;
    for (int y = std::max(0, ty_ - radius_); y <= std::min(h_ - 1, ty_ + radius_); ++y) {
      for (int x = std::max(0, tx_ - radius_); x <= std::min(w_ - 1, tx_ + radius_); ++x) {
        const int i = y * w_ + x;
        if (!like[i] || seen[i] || (x - tx_) * (x - tx_) + (y - ty_) * (y - ty_) > radius_ * radius_) continue;
        const int size = flood(like, &seen, i);
        if (size > best) {
          best = size;
          seed = i;
        }
      }
    }
    if (seed < 0) return false;
    patch->assign(like.size(), 0);
    flood(like, patch, seed);
    return true;
  }

  // Small islands inside the patch are letters: keep their boxes and fill them in.
  void collect_letters(int paper_luma, Mask *patch) {
    const int max_width = std::max(3, scaled(0.10f)), max_height = std::max(3, scaled(0.045f));
    const int min_size = std::max(2, scaled(0.0035f));
    Mask outside(patch->size());
    for (size_t i = 0; i < outside.size(); ++i) outside[i] = !(*patch)[i];
    Mask seen(patch->size());
    letters_.clear();
    for (size_t i = 0; i < outside.size(); ++i) {
      if (!outside[i] || seen[i]) continue;
      const int size = flood(outside, &seen, static_cast<int>(i));
      Box box = {w_, h_, -1, -1};
      int contrast = 0;
      for (int k = 0; k < size; ++k) {
        const int x = queue_[k] % w_, y = queue_[k] / w_;
        box = {std::min(box.left, x), std::min(box.top, y), std::max(box.right, x), std::max(box.bottom, y)};
        contrast = std::max(contrast, std::abs(luma(pixels_[queue_[k]]) - paper_luma));
      }
      if (box.left == 0 || box.top == 0 || box.right == w_ - 1 || box.bottom == h_ - 1 ||
          box.width() > max_width || box.height() > max_height) continue;
      for (int k = 0; k < size; ++k) (*patch)[queue_[k]] = 1;
      if (contrast < kInkContrast || (box.height() < min_size && box.width() < min_size)) continue;
      letters_.push_back(box);
    }
  }

  // The box of a shrunk piece, when it looks like a balloon.
  bool describe(const Mask &core, int cut, int size, bool dark_paper, Match *out) const {
    Box piece = {w_, h_, -1, -1};
    for (int y = 0; y < h_; ++y) {
      for (int x = 0; x < w_; ++x) {
        if (!core[static_cast<size_t>(y) * w_ + x]) continue;
        piece = {std::min(piece.left, x), std::min(piece.top, y), std::max(piece.right, x), std::max(piece.bottom, y)};
      }
    }
    piece = {std::max(0, piece.left - cut), std::max(0, piece.top - cut), std::min(w_ - 1, piece.right + cut),
             std::min(h_ - 1, piece.bottom + cut)};
    const float bw = static_cast<float>(piece.width()), bh = static_cast<float>(piece.height());
    if (bw > unit_ * 0.46f || bh > unit_ * 0.36f || bw < unit_ * 0.025f || bh < unit_ * 0.018f) return false;

    Box text = {w_, h_, -1, -1};
    std::vector<int> heights;
    float ink = 0;
    for (const Box &letter : letters_) {
      const int cx = (letter.left + letter.right) / 2, cy = (letter.top + letter.bottom) / 2;
      if (cx < piece.left || cx > piece.right || cy < piece.top || cy > piece.bottom || !near(core, cx, cy, cut)) continue;
      heights.push_back(letter.height());
      ink += static_cast<float>(letter.width() * letter.height());
      text = join(text, letter);
    }
    if (heights.size() < 2 || !same_font(heights, dark_paper)) return false;
    // Letters fill a balloon; specks on a wall or a sky do not.
    const float share = ink / (bw * bh);
    const float solid = (static_cast<float>(size) + static_cast<float>(cut) * (bw + bh)) / (bw * bh);
    if (share < 0.05f || share > 0.9f || solid < 0.45f) return false;
    if (static_cast<float>(text.width()) < bw * 0.3f || static_cast<float>(text.height()) < bh * 0.15f) return false;
    const int pad = scaled(0.04f);
    *out = {{std::max(piece.left, text.left - pad), std::max(piece.top, text.top - pad),
             std::min(piece.right, text.right + pad), std::min(piece.bottom, text.bottom + pad)},
            static_cast<int>(heights.size())};
    return true;
  }

  // The letters around the tap, joined while the gaps look like one text.
  bool text_block(bool dark_paper, Match *out) const {
    int first = -1;
    long best = LONG_MAX;
    std::vector<int> sizes;
    for (size_t i = 0; i < letters_.size(); ++i) {
      const Box &letter = letters_[i];
      const long dx = std::max({0, letter.left - tx_, tx_ - letter.right}), dy = std::max({0, letter.top - ty_, ty_ - letter.bottom});
      if (dx * dx + dy * dy < best) {
        best = dx * dx + dy * dy;
        first = static_cast<int>(i);
      }
      sizes.push_back(letter.height());
    }
    const long reach = scaled(0.03f);
    if (first < 0 || best > reach * reach) return false;
    std::sort(sizes.begin(), sizes.end());
    const float middle = static_cast<float>(sizes[sizes.size() / 2]);
    const int gap_x = std::max(scaled(0.022f), rounded(middle * 1.6f)), gap_y = std::max(scaled(0.014f), rounded(middle * 1.2f));

    Mask taken(letters_.size());
    std::vector<int> todo = {first};
    taken[first] = 1;
    Box text = letters_[first];
    for (size_t head = 0; head < todo.size(); ++head) {
      const Box a = letters_[todo[head]];
      text = join(text, a);
      for (size_t i = 0; i < letters_.size(); ++i) {
        const Box &b = letters_[i];
        if (taken[i] || std::max(b.left - a.right, a.left - b.right) > gap_x ||
            std::max(b.top - a.bottom, a.top - b.bottom) > gap_y) continue;
        taken[i] = 1;
        todo.push_back(static_cast<int>(i));
      }
    }
    const float bw = static_cast<float>(text.width()), bh = static_cast<float>(text.height());
    if (todo.size() < 5 || bw > unit_ * 0.42f || bh > unit_ * 0.30f || bw < bh * 0.4f) return false;
    std::vector<int> heights;
    float ink = 0;
    for (const int i : todo) {
      heights.push_back(letters_[i].height());
      ink += static_cast<float>(letters_[i].width() * letters_[i].height());
    }
    if (ink < bw * bh * 0.16f || !same_font(heights, dark_paper)) return false;
    const int pad = scaled(0.018f);
    *out = {{std::max(0, text.left - pad), std::max(0, text.top - pad), std::min(w_ - 1, text.right + pad),
             std::min(h_ - 1, text.bottom + pad)},
            static_cast<int>(todo.size())};
    return true;
  }

  static Box join(const Box &a, const Box &b) {
    return {std::min(a.left, b.left), std::min(a.top, b.top), std::max(a.right, b.right), std::max(a.bottom, b.bottom)};
  }

  bool near(const Mask &mask, int cx, int cy, int reach) const {
    for (int y = std::max(0, cy - reach); y <= std::min(h_ - 1, cy + reach); ++y)
      for (int x = std::max(0, cx - reach); x <= std::min(w_ - 1, cx + reach); ++x)
        if (mask[static_cast<size_t>(y) * w_ + x]) return true;
    return false;
  }

  int nearest(const Mask &mask, int radius) const {
    int best = -1, best_distance = radius * radius + 1;
    for (int y = std::max(0, ty_ - radius); y <= std::min(h_ - 1, ty_ + radius); ++y) {
      for (int x = std::max(0, tx_ - radius); x <= std::min(w_ - 1, tx_ + radius); ++x) {
        const int d = (x - tx_) * (x - tx_) + (y - ty_) * (y - ty_);
        if (!mask[static_cast<size_t>(y) * w_ + x] || d >= best_distance) continue;
        best = y * w_ + x;
        best_distance = d;
      }
    }
    return best;
  }

  // Marks in `to` the piece of `from` that holds `seed`; its pixels are left in queue_.
  int flood(const Mask &from, Mask *to, int seed) {
    int head = 0, tail = 0;
    const auto visit = [&](int i) {
      if (!from[i] || (*to)[i]) return;
      (*to)[i] = 1;
      queue_[tail++] = i;
    };
    visit(seed);
    while (head < tail) {
      const int c = queue_[head++], x = c % w_;
      if (x > 0) visit(c - 1);
      if (x < w_ - 1) visit(c + 1);
      if (c >= w_) visit(c - w_);
      if (c + w_ < static_cast<int>(from.size())) visit(c + w_);
    }
    return tail;
  }

  // Distance to the edge of the patch, in thirds of a pixel (3-4 chamfer).
  std::vector<int> distances(const Mask &mask) const {
    std::vector<int> d(mask.size());
    for (int y = 0; y < h_; ++y) {
      for (int x = 0; x < w_; ++x) {
        const int i = y * w_ + x;
        if (!mask[i]) continue;
        int v = std::min(x > 0 ? d[i - 1] + 3 : 3, y > 0 ? d[i - w_] + 3 : 3);
        if (x > 0 && y > 0) v = std::min(v, d[i - w_ - 1] + 4);
        if (x < w_ - 1 && y > 0) v = std::min(v, d[i - w_ + 1] + 4);
        d[i] = v;
      }
    }
    for (int y = h_ - 1; y >= 0; --y) {
      for (int x = w_ - 1; x >= 0; --x) {
        const int i = y * w_ + x;
        if (!mask[i]) continue;
        int v = std::min({d[i], x < w_ - 1 ? d[i + 1] + 3 : 3, y < h_ - 1 ? d[i + w_] + 3 : 3});
        if (x < w_ - 1 && y < h_ - 1) v = std::min(v, d[i + w_ + 1] + 4);
        if (x > 0 && y < h_ - 1) v = std::min(v, d[i + w_ - 1] + 4);
        d[i] = v;
      }
    }
    return d;
  }
};
}  // namespace

extern "C" int papyrus_comic_find_balloon(const uint32_t *pixels, int width, int height,
                                          float tap_x, float tap_y, float out_box[4]) {
  if (!pixels || !out_box || width < 16 || height < 16 || !(tap_x >= 0 && tap_x <= 1) || !(tap_y >= 0 && tap_y <= 1)) return 0;
  try {
    Box box;
    if (!Finder(pixels, width, height, tap_x, tap_y).find(&box)) return 0;
    // Letters that touch the outline are not counted, so leave room around the box.
    const int room = rounded(static_cast<float>(width) * 0.012f);
    out_box[0] = static_cast<float>(std::max(0, box.left - room)) / static_cast<float>(width);
    out_box[1] = static_cast<float>(std::max(0, box.top - room)) / static_cast<float>(height);
    out_box[2] = static_cast<float>(std::min(width, box.right + 1 + room)) / static_cast<float>(width);
    out_box[3] = static_cast<float>(std::min(height, box.bottom + 1 + room)) / static_cast<float>(height);
    return 1;
  } catch (const std::bad_alloc &) {
    return 0;
  }
}

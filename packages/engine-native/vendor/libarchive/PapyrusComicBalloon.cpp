#include "PapyrusComicBalloon.h"

#include <algorithm>
#include <array>
#include <climits>
#include <cmath>
#include <cstdlib>
#include <new>
#include <utility>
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
// Paper that fades: the largest step between neighbours, and the fewest letters.
constexpr int kShadeStep = 30;
constexpr int kShadedLetters = 5;
constexpr float kRoundness = 0.918f;
constexpr float kOpenRoundness = 0.93f;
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
  // How much the patch had to shrink; 0 for a bare block of letters.
  int cut = 0;
  bool traced = false;
};

inline int red(uint32_t p) { return static_cast<int>(p >> 16 & 255); }
inline int green(uint32_t p) { return static_cast<int>(p >> 8 & 255); }
inline int blue(uint32_t p) { return static_cast<int>(p & 255); }
inline int luma(uint32_t p) { return (red(p) * 77 + green(p) * 150 + blue(p) * 29) >> 8; }
inline bool same_paper(uint32_t p, uint32_t paper) {
  return std::abs(red(p) - red(paper)) <= kPaperTolerance && std::abs(green(p) - green(paper)) <= kPaperTolerance &&
         std::abs(blue(p) - blue(paper)) <= kPaperTolerance;
}
inline int rounded(float value) { return static_cast<int>(std::floor(value + 0.5f)); }

// Letters of one font have similar heights; armour, leaves and stripes do not.
bool same_font(std::vector<int> heights, bool dark_paper) {
  const size_t count = heights.size();
  if (count < 6) return !dark_paper;
  std::sort(heights.begin(), heights.end());
  return static_cast<float>(heights[count * 3 / 4]) <= static_cast<float>(heights[count / 3]) * (dark_paper ? 2.0f : 2.6f);
}

// Distance to the edge of the mask, in thirds of a pixel (3-4 chamfer). The border
// of the picture is an edge too, unless `open`.
std::vector<int> distances(const Mask &mask, int w, int h, bool open = false) {
  std::vector<int> d(mask.size());
  const int border = open ? 1 << 20 : 3;
  for (int y = 0; y < h; ++y) {
    for (int x = 0; x < w; ++x) {
      const int i = y * w + x;
      if (!mask[i]) continue;
      int v = std::min(x > 0 ? d[i - 1] + 3 : border, y > 0 ? d[i - w] + 3 : border);
      if (x > 0 && y > 0) v = std::min(v, d[i - w - 1] + 4);
      if (x < w - 1 && y > 0) v = std::min(v, d[i - w + 1] + 4);
      d[i] = v;
    }
  }
  for (int y = h - 1; y >= 0; --y) {
    for (int x = w - 1; x >= 0; --x) {
      const int i = y * w + x;
      if (!mask[i]) continue;
      int v = std::min({d[i], x < w - 1 ? d[i + 1] + 3 : border, y < h - 1 ? d[i + w] + 3 : border});
      if (x < w - 1 && y < h - 1) v = std::min(v, d[i + w + 1] + 4);
      if (x > 0 && y < h - 1) v = std::min(v, d[i + w - 1] + 4);
      d[i] = v;
    }
  }
  return d;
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

  // The box in page pixels. `shape`, as big as the page, receives the outline when
  // it is clear (255 inside) and stays empty otherwise.
  bool find(Box *out, uint8_t *shape, int page_width) {
    if (pixels_.empty()) return false;
    for (const uint32_t paper : paper_colours()) {
      Match match;
      Mask like(pixels_.size());
      for (size_t i = 0; i < pixels_.size(); ++i) like[i] = same_paper(pixels_[i], paper);
      if (!search(like, paper, &match)) continue;
      if (shape && match.cut > 0 && trace(paper, match, &match.box)) {
        if (soft_edge()) {
          // The outline crosses the paper: this is a slice of paper that fades.
          const Mask slice = shape_;
          const int x = shape_x_, y = shape_y_, w = shape_w_, h = shape_h_;
          if (find_shaded(out, shape, page_width)) return true;
          shape_ = slice;
          shape_x_ = x;
          shape_y_ = y;
          shape_w_ = w;
          shape_h_ = h;
        }
        for (int y = 0; y < shape_h_; ++y)
          std::copy_n(shape_.begin() + static_cast<size_t>(y) * shape_w_, shape_w_,
                      shape + static_cast<size_t>(y + shape_y_ + y0_) * page_width + shape_x_ + x0_);
        match.traced = true;
      }
      *out = {match.box.left + x0_, match.box.top + y0_, match.box.right + x0_, match.box.bottom + y0_};
      traced_ = match.traced;
      return true;
    }
    return find_shaded(out, shape, page_width);
  }

  bool traced() const { return traced_; }

 private:
  const float unit_;
  int x0_ = 0, y0_ = 0, w_ = 0, h_ = 0, tx_ = 0, ty_ = 0, radius_ = 0;
  std::vector<uint32_t> pixels_;
  std::vector<int> queue_;
  std::vector<Box> letters_;
  // The accepted patch and its shrunk piece, kept to trace the outline.
  Mask patch_, core_;
  int cut_ = 0;
  Mask shape_;
  int shape_x_ = 0, shape_y_ = 0, shape_w_ = 0, shape_h_ = 0;
  bool traced_ = false;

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

  // Whether most of the outline has the same colour on both sides.
  bool soft_edge() const {
    int sides = 0, soft = 0;
    for (int y = 0; y < shape_h_; ++y)
      for (int x = 0; x < shape_w_; ++x) {
        if (!shape_[static_cast<size_t>(y) * shape_w_ + x]) continue;
        for (const auto &step : {std::array<int, 2>{1, 0}, std::array<int, 2>{-1, 0}, std::array<int, 2>{0, 1}, std::array<int, 2>{0, -1}}) {
          const int nx = x + step[0], ny = y + step[1], fx = x + step[0] * 3, fy = y + step[1] * 3;
          const int bx = x - step[0], by = y - step[1];
          if (fx < 0 || fy < 0 || fx >= shape_w_ || fy >= shape_h_ || bx < 0 || by < 0 || bx >= shape_w_ || by >= shape_h_ ||
              shape_[static_cast<size_t>(ny) * shape_w_ + nx]) continue;
          const uint32_t in = pixels_[static_cast<size_t>(by + shape_y_) * w_ + bx + shape_x_];
          const uint32_t out = pixels_[static_cast<size_t>(fy + shape_y_) * w_ + fx + shape_x_];
          ++sides;
          soft += std::abs(red(in) - red(out)) < kShadeStep && std::abs(green(in) - green(out)) < kShadeStep && std::abs(blue(in) - blue(out)) < kShadeStep;
        }
      }
    return sides > 0 && soft * 2 > sides;
  }

  // Paper that fades from one colour to another. The flat search sees only a slice
  // of it, so this one follows the colour from pixel to pixel. Skies and walls fade
  // too: it asks for a line of letters and for a clear outline.
  bool find_shaded(Box *out, uint8_t *shape, int page_width) {
    const std::vector<uint32_t> colours = paper_colours();
    for (const uint32_t paper : colours) {
      Mask like(pixels_.size());
      if (!follow(paper, &like)) continue;
      Match match;
      if (!search(like, paper, &match, true) || match.letters < kShadedLetters || match.cut == 0) continue;
      if (!trace(paper, match, &match.box)) continue;
      if (shape) {
        for (int y = 0; y < shape_h_; ++y)
          std::copy_n(shape_.begin() + static_cast<size_t>(y) * shape_w_, shape_w_,
                      shape + static_cast<size_t>(y + shape_y_ + y0_) * page_width + shape_x_ + x0_);
        traced_ = true;
      }
      *out = {match.box.left + x0_, match.box.top + y0_, match.box.right + x0_, match.box.bottom + y0_};
      return true;
    }
    return false;
  }

  // Marks what is reached from the tap without a sudden change of colour.
  bool follow(uint32_t paper, Mask *like) {
    int seed = -1, best = radius_ * radius_ + 1;
    for (int y = std::max(0, ty_ - radius_); y <= std::min(h_ - 1, ty_ + radius_); ++y)
      for (int x = std::max(0, tx_ - radius_); x <= std::min(w_ - 1, tx_ + radius_); ++x) {
        const int d = (x - tx_) * (x - tx_) + (y - ty_) * (y - ty_);
        const uint32_t p = pixels_[static_cast<size_t>(y) * w_ + x];
        if (d >= best || std::abs(red(p) - red(paper)) > 12 || std::abs(green(p) - green(paper)) > 12 ||
            std::abs(blue(p) - blue(paper)) > 12) continue;
        best = d;
        seed = y * w_ + x;
      }
    if (seed < 0) return false;
    // The colour so far, in 1/16, follows the paper slowly.
    std::vector<std::array<int16_t, 3>> so_far(pixels_.size());
    const auto channels = [](uint32_t p) { return std::array<int, 3>{red(p) * 16, green(p) * 16, blue(p) * 16}; };
    const auto first = channels(pixels_[seed]);
    for (int k = 0; k < 3; ++k) so_far[seed][k] = static_cast<int16_t>(first[k]);
    int head = 0, tail = 0;
    queue_[tail++] = seed;
    (*like)[seed] = 1;
    const auto visit = [&](int from, int i) {
      if ((*like)[i]) return;
      const auto p = channels(pixels_[i]);
      const auto &before = so_far[from];
      for (int k = 0; k < 3; ++k) if (std::abs(p[k] - before[k]) > kShadeStep * 16) return;
      for (int k = 0; k < 3; ++k) so_far[i][k] = static_cast<int16_t>(before[k] + (p[k] - before[k]) / 6);
      (*like)[i] = 1;
      queue_[tail++] = i;
    };
    while (head < tail) {
      const int c = queue_[head++], x = c % w_;
      if (x > 0) visit(c, c - 1);
      if (x < w_ - 1) visit(c, c + 1);
      if (c >= w_) visit(c, c - w_);
      if (c + w_ < static_cast<int>(pixels_.size())) visit(c, c + w_);
    }
    return true;
  }

  bool search(const Mask &like, uint32_t paper, Match *out, bool shaded = false) {
    const bool dark_paper = shaded || luma(paper) < kDarkPaper;
    Mask patch;
    if (!widest_patch(like, &patch)) return false;
    collect_letters(luma(paper), &patch);
    if (letters_.size() < 2) return false;

    const std::vector<int> distance = distances(patch, w_, h_);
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
      if (text_block(dark_paper, &block) && out->letters - block.letters >= 4) {
        *out = block;
        return true;
      }
      out->cut = cut_ = cut;
      widen_cut(distance, dark_paper, *out, &core);
      patch_.swap(patch);
      core_.swap(core);
      return true;
    }
    return !shaded && text_block(dark_paper, out);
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

  // The page margin may hang on the piece like a wing. When a stronger cut keeps the
  // letters and the piece gets much smaller, the outline starts from that one.
  void widen_cut(const std::vector<int> &distance, bool dark_paper, const Match &match, Mask *core) {
    Box current = grown_bounds(*core, cut_);
    Mask thick(distance.size()), piece(distance.size());
    for (const float neck : kNecks) {
      const int cut = std::max(2, scaled(neck));
      if (cut <= cut_) continue;
      for (size_t i = 0; i < thick.size(); ++i) thick[i] = distance[i] > cut * 3;
      const int start = nearest(thick, radius_ * 2);
      if (start < 0) return;
      std::fill(piece.begin(), piece.end(), 0);
      const int size = flood(thick, &piece, start);
      Match next;
      if (!describe(piece, cut, size, dark_paper, &next) || next.letters < match.letters) return;
      const Box box = grown_bounds(piece, cut);
      if (box.width() > current.width() * 0.88f && box.height() > current.height() * 0.88f) continue;
      current = box;
      cut_ = cut;
      *core = piece;
    }
  }

  Box grown_bounds(const Mask &mask, int by) const {
    Box box = {w_, h_, -1, -1};
    for (int y = 0; y < h_; ++y)
      for (int x = 0; x < w_; ++x)
        if (mask[static_cast<size_t>(y) * w_ + x])
          box = {std::min(box.left, x), std::min(box.top, y), std::max(box.right, x), std::max(box.bottom, y)};
    return {std::max(0, box.left - by), std::max(0, box.top - by), std::min(w_ - 1, box.right + by), std::min(h_ - 1, box.bottom + by)};
  }

  // The outline of the accepted piece. False when it is not clear enough to cut the
  // picture along it; `box` then keeps the rectangle.
  bool trace(uint32_t paper, const Match &match, Box *box) {
    drop_margins(luma(paper) < kDarkPaper, match);
    const int ring = std::max(2, scaled(0.0045f));
    const Box window = grown_bounds(core_, cut_ * 4 + ring * 3 + 2);
    shape_x_ = window.left;
    shape_y_ = window.top;
    shape_w_ = window.width();
    shape_h_ = window.height();
    Mask patch(static_cast<size_t>(shape_w_) * shape_h_), seed(patch.size());
    for (int y = 0; y < shape_h_; ++y) {
      for (int x = 0; x < shape_w_; ++x) {
        const size_t from = static_cast<size_t>(y + shape_y_) * w_ + x + shape_x_, to = static_cast<size_t>(y) * shape_w_ + x;
        patch[to] = patch_[from];
        seed[to] = core_[from];
      }
    }
    // Without the tips and the tail a balloon is nearly convex. Wings are the page
    // margin; a bite is where letters joined to the outline hid the paper.
    shape_ = seed;
    grow(cut_, &patch);
    close_bites(std::max(2, scaled(0.004f)));
    fill_holes();
    const float round = static_cast<float>(count(shape_)) / hull_area();
    // A strong cut means that it was open to the margin.
    if ((cut_ > scaled(0.012f) && round < kOpenRoundness) || text_is_a_corner()) return false;
    drop_strips(&patch);

    // Back to the size it had, tips and tail included.
    shape_ = seed;
    grow(cut_ * 2, &patch);
    const bool drawn = has_drawn_outline(luma(paper), ring);
    if (drawn && round < kRoundness) return false;
    if (!drawn) {
      // Out to the tips, unless the paper runs into the page margin.
      shape_ = seed;
      grow(cut_ + std::max(1, cut_ / 5), &patch);
      const Mask tight = shape_;
      const size_t area = count(shape_);
      grow(cut_ * 3, &patch);
      if (static_cast<float>(count(shape_)) > static_cast<float>(area) * 1.16f) shape_ = tight;
    }
    // Letters that touch the outline bite into the paper.
    close_bites(std::max(2, scaled(drawn ? 0.022f : 0.004f)));
    if (drawn) grow(ring, nullptr);
    fill_holes();
    if (cuts_letters()) return false;

    Box bounds = {shape_w_, shape_h_, -1, -1};
    for (int y = 0; y < shape_h_; ++y)
      for (int x = 0; x < shape_w_; ++x)
        if (shape_[static_cast<size_t>(y) * shape_w_ + x])
          bounds = {std::min(bounds.left, x), std::min(bounds.top, y), std::max(bounds.right, x), std::max(bounds.bottom, y)};
    const float bw = static_cast<float>(bounds.width()), bh = static_cast<float>(bounds.height());
    if (bw > unit_ * 0.5f || bh > unit_ * 0.42f || static_cast<float>(count(shape_)) < bw * bh * 0.5f) return false;
    *box = {bounds.left + shape_x_, bounds.top + shape_y_, bounds.right + shape_x_, bounds.bottom + shape_y_};
    for (uint8_t &value : shape_) value = value ? 255 : 0;
    return true;
  }

  // The page margin and the gaps between panels are long straight strips. They are
  // not part of the balloon, even when it is open to them.
  void drop_margins(bool dark_paper, const Match &match) {
    Mask inside = patch_;
    bool changed = false;
    const auto drop = [&](int length, int step, int lines, int next_line, int longest) {
      for (int line = 0; line < lines; ++line) {
        for (int from = 0; from < length;) {
          const size_t first = static_cast<size_t>(line) * next_line;
          int to = from;
          while (to < length && patch_[first + static_cast<size_t>(to) * step]) ++to;
          if (to - from > longest) {
            changed = true;
            for (int k = from; k < to; ++k) inside[first + static_cast<size_t>(k) * step] = 0;
          }
          from = to + 1;
        }
      }
    };
    drop(w_, 1, h_, w_, scaled(0.5f));
    drop(h_, w_, w_, 1, scaled(0.4f));
    if (!changed) return;
    const std::vector<int> distance = distances(inside, w_, h_);
    Mask thick(inside.size()), core(inside.size());
    for (size_t i = 0; i < thick.size(); ++i) thick[i] = distance[i] > cut_ * 3;
    const int start = nearest(thick, radius_ * 2);
    if (start < 0) return;
    const int size = flood(thick, &core, start);
    Match next;
    if (!describe(core, cut_, size, dark_paper, &next) || next.letters < match.letters) return;
    patch_.swap(inside);
    core_.swap(core);
  }

  // A tall piece with text only at one end is a balloon joined to something else.
  bool text_is_a_corner() const {
    int top = shape_h_, bottom = -1, first = h_, last = -1;
    for (int y = 0; y < shape_h_; ++y) {
      const auto row = shape_.begin() + static_cast<size_t>(y) * shape_w_;
      if (std::find_if(row, row + shape_w_, [](uint8_t v) { return v != 0; }) == row + shape_w_) continue;
      top = std::min(top, y);
      bottom = y;
    }
    for (const Box &letter : letters_) {
      const int cx = (letter.left + letter.right) / 2 - shape_x_, cy = (letter.top + letter.bottom) / 2 - shape_y_;
      if (cx < 0 || cy < 0 || cx >= shape_w_ || cy >= shape_h_ || !shape_[static_cast<size_t>(cy) * shape_w_ + cx]) continue;
      first = std::min(first, letter.top);
      last = std::max(last, letter.bottom);
    }
    const int height = bottom - top + 1;
    const int above = first - shape_y_ - top, below = bottom + shape_y_ - last;
    return height > scaled(0.15f) && std::abs(above - below) * 5 > height * 2;
  }

  // The tail may reach the page margin: do not follow it along those long strips.
  void drop_strips(Mask *patch) const {
    const int longest = scaled(0.12f);
    const auto free = [&](int x, int y) {
      const int sx = x - shape_x_, sy = y - shape_y_;
      return patch_[static_cast<size_t>(y) * w_ + x] &&
             (sx < 0 || sy < 0 || sx >= shape_w_ || sy >= shape_h_ || !shape_[static_cast<size_t>(sy) * shape_w_ + sx]);
    };
    for (int sy = 0; sy < shape_h_; ++sy) {
      for (int x = 0; x < w_;) {
        int to = x;
        while (to < w_ && free(to, sy + shape_y_)) ++to;
        if (to - x > longest)
          for (int k = std::max(x, shape_x_); k < std::min(to, shape_x_ + shape_w_); ++k) (*patch)[static_cast<size_t>(sy) * shape_w_ + k - shape_x_] = 0;
        x = to + 1;
      }
    }
    for (int sx = 0; sx < shape_w_; ++sx) {
      for (int y = 0; y < h_;) {
        int to = y;
        while (to < h_ && free(sx + shape_x_, to)) ++to;
        if (to - y > longest)
          for (int k = std::max(y, shape_y_); k < std::min(to, shape_y_ + shape_h_); ++k) (*patch)[static_cast<size_t>(k - shape_y_) * shape_w_ + sx] = 0;
        y = to + 1;
      }
    }
  }

  // Area of the convex hull of the shape (monotone chain over the row ends).
  float hull_area() const {
    std::vector<std::pair<long, long>> left, right;
    const auto turn = [](const std::pair<long, long> &a, const std::pair<long, long> &b, const std::pair<long, long> &c) {
      return (b.first - a.first) * (c.second - a.second) - (b.second - a.second) * (c.first - a.first);
    };
    const auto add = [&](std::vector<std::pair<long, long>> *side, std::pair<long, long> point, long sign) {
      while (side->size() > 1 && turn((*side)[side->size() - 2], side->back(), point) * sign >= 0) side->pop_back();
      side->push_back(point);
    };
    for (int y = 0; y < shape_h_; ++y) {
      const auto row = shape_.begin() + static_cast<size_t>(y) * shape_w_;
      const auto first = std::find_if(row, row + shape_w_, [](uint8_t v) { return v != 0; });
      if (first == row + shape_w_) continue;
      int last = shape_w_ - 1;
      while (!row[last]) --last;
      add(&left, {first - row, y}, 1);
      add(&left, {first - row, y + 1}, 1);
      add(&right, {last + 1, y}, -1);
      add(&right, {last + 1, y + 1}, -1);
    }
    if (left.empty()) return 1.0f;
    std::reverse(right.begin(), right.end());
    left.insert(left.end(), right.begin(), right.end());
    long twice = 0;
    for (size_t i = 0; i < left.size(); ++i) {
      const auto &a = left[i], &b = left[(i + 1) % left.size()];
      twice += a.first * b.second - b.first * a.second;
    }
    return std::max(1.0f, static_cast<float>(std::labs(twice)) / 2.0f);
  }

  static size_t count(const Mask &mask) { return mask.size() - static_cast<size_t>(std::count(mask.begin(), mask.end(), 0)); }

  // Grows the shape `steps` pixels, inside `limit` when there is one.
  void grow(int steps, const Mask *limit) {
    std::vector<int> edge, next;
    for (size_t i = 0; i < shape_.size(); ++i) if (shape_[i]) edge.push_back(static_cast<int>(i));
    for (int step = 0; step < steps && !edge.empty(); ++step) {
      next.clear();
      for (const int c : edge) {
        const int x = c % shape_w_, y = c / shape_w_;
        for (int dy = -1; dy <= 1; ++dy) {
          for (int dx = -1; dx <= 1; ++dx) {
            if (((step & 1) && dx && dy) || x + dx < 0 || y + dy < 0 || x + dx >= shape_w_ || y + dy >= shape_h_) continue;
            const int n = c + dy * shape_w_ + dx;
            if (shape_[n] || (limit && !(*limit)[n])) continue;
            shape_[n] = 1;
            next.push_back(n);
          }
        }
      }
      edge.swap(next);
    }
  }

  int light(int x, int y) const {
    return luma(pixels_[static_cast<size_t>(y + shape_y_) * w_ + x + shape_x_]);
  }

  // A line drawn around the paper is darker than the paper and than what comes
  // after it. Looks outwards from the paper, in the four directions.
  bool has_drawn_outline(int paper_luma, int ring) const {
    int sides = 0, lines = 0;
    const int steps[4][2] = {{1, 0}, {-1, 0}, {0, 1}, {0, -1}};
    for (int y = 0; y < shape_h_; ++y) {
      for (int x = 0; x < shape_w_; ++x) {
        if (!shape_[static_cast<size_t>(y) * shape_w_ + x]) continue;
        for (const auto &step : steps) {
          const int far_x = x + step[0] * ring * 3, far_y = y + step[1] * ring * 3;
          if (far_x < 0 || far_y < 0 || far_x >= shape_w_ || far_y >= shape_h_ ||
              shape_[static_cast<size_t>(y + step[1]) * shape_w_ + x + step[0]] ||
              shape_[static_cast<size_t>(far_y) * shape_w_ + far_x]) continue;
          int dark = 255, after = 0;
          for (int k = 1; k <= ring * 3; ++k) {
            const int value = light(x + step[0] * k, y + step[1] * k);
            if (k <= ring + 1) dark = std::min(dark, value);
            else after = std::max(after, value);
          }
          ++sides;
          lines += paper_luma - dark > 50 && after - dark > 22;
        }
      }
    }
    return sides > 0 && lines * 100 >= sides * 62;
  }

  void close_bites(int reach) {
    Mask outside(shape_.size());
    for (size_t i = 0; i < outside.size(); ++i) outside[i] = !shape_[i];
    std::vector<int> distance = distances(outside, shape_w_, shape_h_, true);
    Mask closed(shape_.size());
    for (size_t i = 0; i < closed.size(); ++i) closed[i] = shape_[i] || distance[i] <= reach * 3;
    distance = distances(closed, shape_w_, shape_h_, true);
    for (size_t i = 0; i < closed.size(); ++i) if (distance[i] > reach * 3) shape_[i] = 1;
  }

  void fill_holes() {
    Mask outside(shape_.size());
    std::vector<int> todo;
    const auto visit = [&](int i) {
      if (shape_[i] || outside[i]) return;
      outside[i] = 1;
      todo.push_back(i);
    };
    for (int x = 0; x < shape_w_; ++x) { visit(x); visit((shape_h_ - 1) * shape_w_ + x); }
    for (int y = 0; y < shape_h_; ++y) { visit(y * shape_w_); visit(y * shape_w_ + shape_w_ - 1); }
    while (!todo.empty()) {
      const int c = todo.back(), x = c % shape_w_;
      todo.pop_back();
      if (x > 0) visit(c - 1);
      if (x < shape_w_ - 1) visit(c + 1);
      if (c >= shape_w_) visit(c - shape_w_);
      if (c + shape_w_ < static_cast<int>(shape_.size())) visit(c + shape_w_);
    }
    for (size_t i = 0; i < shape_.size(); ++i) shape_[i] = !outside[i];
  }

  // A letter the outline goes through, or leaves out right next to the text.
  bool cuts_letters() const {
    Box text = {w_, h_, -1, -1};
    for (const Box &letter : letters_) {
      const int cx = (letter.left + letter.right) / 2 - shape_x_, cy = (letter.top + letter.bottom) / 2 - shape_y_;
      if (cx >= 0 && cy >= 0 && cx < shape_w_ && cy < shape_h_ && shape_[static_cast<size_t>(cy) * shape_w_ + cx]) text = join(text, letter);
    }
    for (const Box &letter : letters_) {
      const int cx = (letter.left + letter.right) / 2, cy = (letter.top + letter.bottom) / 2;
      if (cx < text.left || cx > text.right || cy < text.top || cy > text.bottom) continue;
      for (const int y : {letter.top, letter.bottom})
        for (const int x : {letter.left, letter.right}) {
          const int sx = x - shape_x_, sy = y - shape_y_;
          if (sx < 0 || sy < 0 || sx >= shape_w_ || sy >= shape_h_ || !shape_[static_cast<size_t>(sy) * shape_w_ + sx]) return true;
        }
    }
    return false;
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
};
}  // namespace

extern "C" int papyrus_comic_find_balloon(const uint32_t *pixels, int width, int height,
                                          float tap_x, float tap_y, float out_box[4], uint8_t *out_shape) {
  if (!pixels || !out_box || width < 16 || height < 16 || !(tap_x >= 0 && tap_x <= 1) || !(tap_y >= 0 && tap_y <= 1)) return 0;
  try {
    Box box;
    if (out_shape) std::fill_n(out_shape, static_cast<size_t>(width) * height, 0);
    Finder finder(pixels, width, height, tap_x, tap_y);
    if (!finder.find(&box, out_shape, width)) return 0;
    // Letters that touch the outline are not counted, so leave room around the box.
    const int room = finder.traced() ? 1 : rounded(static_cast<float>(width) * 0.012f);
    out_box[0] = static_cast<float>(std::max(0, box.left - room)) / static_cast<float>(width);
    out_box[1] = static_cast<float>(std::max(0, box.top - room)) / static_cast<float>(height);
    out_box[2] = static_cast<float>(std::min(width, box.right + 1 + room)) / static_cast<float>(width);
    out_box[3] = static_cast<float>(std::min(height, box.bottom + 1 + room)) / static_cast<float>(height);
    return finder.traced() ? PAPYRUS_COMIC_BALLOON_SHAPED : 1;
  } catch (const std::bad_alloc &) {
    return 0;
  }
}

extern "C" int papyrus_comic_cut_balloon(uint32_t *picture, int picture_width, int picture_height,
                                         const uint8_t *shape, int width, int height, const float area[4],
                                         int premultiplied) {
  if (!picture || !shape || !area || picture_width <= 0 || picture_height <= 0 || width <= 0 || height <= 0) return 0;
  for (int i = 0; i < 4; ++i) if (!std::isfinite(area[i])) return 0;
  if (area[2] <= area[0] || area[3] <= area[1]) return 0;
  try {
    // Only the piece of the shape under the picture, softened: it is much smaller
    // than the picture and its steps would show.
    constexpr int kSoft = 2;
    const int left = std::clamp(static_cast<int>(std::floor(area[0] * static_cast<float>(width))) - 1, 0, width - 1);
    const int top = std::clamp(static_cast<int>(std::floor(area[1] * static_cast<float>(height))) - 1, 0, height - 1);
    const int right = std::clamp(static_cast<int>(std::ceil(area[2] * static_cast<float>(width))) + 1, left, width - 1);
    const int bottom = std::clamp(static_cast<int>(std::ceil(area[3] * static_cast<float>(height))) + 1, top, height - 1);
    const int w = right - left + 1, h = bottom - top + 1;
    std::vector<float> soft(static_cast<size_t>(w) * h), row_sum(soft.size());
    for (int y = 0; y < h; ++y) {
      for (int x = 0; x < w; ++x) {
        int sum = 0;
        for (int k = -kSoft; k <= kSoft; ++k) {
          const int sx = x + left + k;
          if (sx >= 0 && sx < width) sum += shape[static_cast<size_t>(y + top) * width + sx];
        }
        row_sum[static_cast<size_t>(y) * w + x] = static_cast<float>(sum) / (kSoft * 2 + 1);
      }
    }
    for (int y = 0; y < h; ++y) {
      for (int x = 0; x < w; ++x) {
        float sum = 0;
        for (int k = -kSoft; k <= kSoft; ++k) if (y + k >= 0 && y + k < h) sum += row_sum[static_cast<size_t>(y + k) * w + x];
        soft[static_cast<size_t>(y) * w + x] = sum / (kSoft * 2 + 1);
      }
    }
    const float step_x = (area[2] - area[0]) * static_cast<float>(width) / static_cast<float>(picture_width);
    const float step_y = (area[3] - area[1]) * static_cast<float>(height) / static_cast<float>(picture_height);
    for (int y = 0; y < picture_height; ++y) {
      const float sy = std::clamp(area[1] * static_cast<float>(height) + (static_cast<float>(y) + 0.5f) * step_y - 0.5f - static_cast<float>(top),
                                  0.0f, static_cast<float>(h - 1));
      const int y0 = static_cast<int>(sy), y1 = std::min(h - 1, y0 + 1);
      const float fy = sy - static_cast<float>(y0);
      for (int x = 0; x < picture_width; ++x) {
        const float sx = std::clamp(area[0] * static_cast<float>(width) + (static_cast<float>(x) + 0.5f) * step_x - 0.5f - static_cast<float>(left),
                                    0.0f, static_cast<float>(w - 1));
        const int x0 = static_cast<int>(sx), x1 = std::min(w - 1, x0 + 1);
        const float fx = sx - static_cast<float>(x0);
        const auto at = [&](int px, int py) { return soft[static_cast<size_t>(py) * w + px]; };
        const float value = (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
        // A narrow slope around the middle keeps the edge crisp.
        const uint32_t alpha = static_cast<uint32_t>(std::clamp((value - 140.0f) * 4.0f + 128.0f, 0.0f, 255.0f));
        uint32_t &p = picture[static_cast<size_t>(y) * picture_width + x];
        if (premultiplied) {
          p = alpha << 24 | (static_cast<uint32_t>(red(p)) * alpha / 255) << 16 |
              (static_cast<uint32_t>(green(p)) * alpha / 255) << 8 | static_cast<uint32_t>(blue(p)) * alpha / 255;
        } else {
          p = alpha << 24 | (p & 0xFFFFFF);
        }
      }
    }
    return 1;
  } catch (const std::bad_alloc &) {
    return 0;
  }
}

// The paper of one balloon: each channel is a smooth surface (a quadratic in x and
// y), so it holds for flat paper and for paper that fades. Ink and outline are left
// out by fitting again without what is far from the surface.
namespace {
struct Paper {
  double k[3][6] = {};
  static std::array<double, 6> terms(double x, double y) { return {1, x, y, x * x, x * y, y * y}; }
  std::array<float, 3> at(double x, double y) const {
    const auto t = terms(x, y);
    std::array<float, 3> c{};
    for (int n = 0; n < 3; ++n) {
      double value = 0;
      for (int i = 0; i < 6; ++i) value += k[n][i] * t[i];
      c[n] = static_cast<float>(std::clamp(value, 0.0, 255.0));
    }
    return c;
  }
};

inline float apart(uint32_t p, const std::array<float, 3> &c) {
  return std::max({std::fabs(static_cast<float>(red(p)) - c[0]), std::fabs(static_cast<float>(green(p)) - c[1]),
                   std::fabs(static_cast<float>(blue(p)) - c[2])});
}

// Least squares over the chosen samples. False when they do not define a surface.
bool fit(const std::vector<std::array<float, 5>> &samples, const std::vector<uint8_t> &use, Paper *paper) {
  double a[6][9] = {};
  for (size_t n = 0; n < samples.size(); ++n) {
    if (!use[n]) continue;
    const auto t = Paper::terms(samples[n][0], samples[n][1]);
    for (int i = 0; i < 6; ++i) {
      for (int j = 0; j < 6; ++j) a[i][j] += t[i] * t[j];
      for (int c = 0; c < 3; ++c) a[i][6 + c] += t[i] * samples[n][2 + c];
    }
  }
  for (int i = 0; i < 6; ++i) {
    int pivot = i;
    for (int r = i + 1; r < 6; ++r) if (std::fabs(a[r][i]) > std::fabs(a[pivot][i])) pivot = r;
    if (std::fabs(a[pivot][i]) < 1e-6) return false;
    std::swap(a[i], a[pivot]);
    for (int r = 0; r < 6; ++r) {
      if (r == i) continue;
      const double by = a[r][i] / a[i][i];
      for (int c = i; c < 9; ++c) a[r][c] -= a[i][c] * by;
    }
  }
  for (int i = 0; i < 6; ++i) for (int c = 0; c < 3; ++c) paper->k[c][i] = a[i][6 + c] / a[i][i];
  return true;
}
}  // namespace

extern "C" int papyrus_comic_blank_balloon(uint32_t *picture, int width, int height, float *rows, int row_count,
                                           uint32_t *paper_colour) {
  if (!picture || !rows || !paper_colour || row_count < 1 || width < 16 || height < 16) return 0;
  try {
    const size_t total = static_cast<size_t>(width) * height;
    const auto solid = [&](size_t i) { return picture[i] >> 24 > 250; };
    const auto unit = [&](int x, int y) {
      return std::pair<double, double>{2.0 * x / width - 1, 2.0 * y / height - 1};
    };

    // The most common colour is the paper, or a slice of it.
    const int step = std::max(1, static_cast<int>(std::sqrt(static_cast<double>(total) / 20000)));
    std::vector<std::array<float, 5>> samples;
    std::vector<int> bins(4096);
    for (int y = 0; y < height; y += step)
      for (int x = 0; x < width; x += step) {
        const size_t i = static_cast<size_t>(y) * width + x;
        if (!solid(i)) continue;
        const uint32_t p = picture[i];
        const auto u = unit(x, y);
        samples.push_back({static_cast<float>(u.first), static_cast<float>(u.second), static_cast<float>(red(p)),
                           static_cast<float>(green(p)), static_cast<float>(blue(p))});
        ++bins[(red(p) >> 4) << 8 | (green(p) >> 4) << 4 | blue(p) >> 4];
      }
    if (samples.size() < 100) return 0;
    const int common = static_cast<int>(std::max_element(bins.begin(), bins.end()) - bins.begin());
    Paper paper;
    paper.k[0][0] = (common >> 8) * 16 + 8;
    paper.k[1][0] = (common >> 4 & 15) * 16 + 8;
    paper.k[2][0] = (common & 15) * 16 + 8;
    std::vector<uint8_t> use(samples.size());
    size_t used = 0;
    for (const float reach : {60.0f, 60.0f, 55.0f, 50.0f, 45.0f, 40.0f}) {
      used = 0;
      for (size_t n = 0; n < samples.size(); ++n) {
        const auto c = paper.at(samples[n][0], samples[n][1]);
        use[n] = std::max({std::fabs(samples[n][2] - c[0]), std::fabs(samples[n][3] - c[1]), std::fabs(samples[n][4] - c[2])}) <= reach;
        used += use[n];
      }
      Paper next;
      if (used < 60 || !fit(samples, use, &next)) return 0;
      paper = next;
    }
    // Art, not paper with letters on it.
    if (used * 100 < samples.size() * 35) return 0;

    // Marks that touch neither the edge nor the outside are the letters.
    enum : uint8_t { kFree = 0, kMark = 1, kKept = 2, kLetter = 3 };
    Mask kind(total);
    for (int y = 0; y < height; ++y)
      for (int x = 0; x < width; ++x) {
        const size_t i = static_cast<size_t>(y) * width + x;
        const auto u = unit(x, y);
        kind[i] = !solid(i) ? kKept : apart(picture[i], paper.at(u.first, u.second)) > 34 ? kMark : kFree;
      }
    std::vector<int> queue;
    std::vector<Box> letters;
    // Turns the marks that pass `is_letter` into letters and keeps the others.
    const auto sort_marks = [&](const auto &is_letter) {
      for (size_t start = 0; start < total; ++start) {
        if (kind[start] != kMark) continue;
        queue.assign(1, static_cast<int>(start));
        kind[start] = kLetter;
        Box box = {width, height, -1, -1};
        bool edge = false;
        for (size_t head = 0; head < queue.size(); ++head) {
          const int c = queue[head], x = c % width, y = c / width;
          box = {std::min(box.left, x), std::min(box.top, y), std::max(box.right, x), std::max(box.bottom, y)};
          for (int dy = -1; dy <= 1; ++dy)
            for (int dx = -1; dx <= 1; ++dx) {
              const int nx = x + dx, ny = y + dy;
              if (nx < 0 || ny < 0 || nx >= width || ny >= height) { edge = true; continue; }
              const int n = ny * width + nx;
              if (kind[n] == kKept) edge = true;
              if (kind[n] != kMark) continue;
              kind[n] = kLetter;
              queue.push_back(n);
            }
        }
        if (!is_letter(box, edge)) {
          for (const int c : queue) kind[c] = kKept;
        } else if (box.height() > 2 || box.width() > 2) {
          letters.push_back(box);
        }
      }
    };
    const auto middle_height = [&] {
      std::vector<int> sizes;
      for (const Box &box : letters) sizes.push_back(box.height());
      std::nth_element(sizes.begin(), sizes.begin() + static_cast<long>(sizes.size() / 2), sizes.end());
      return sizes[sizes.size() / 2];
    };
    sort_marks([&](const Box &box, bool edge) {
      return !edge && box.width() <= width * 0.8f && box.height() <= height * 0.7f;
    });
    // Letters that touch the drawn outline were kept with it. The outline is a ring of
    // even thickness: what goes deeper, and is as tall as a letter, is a letter.
    if (letters.size() >= 3) {
      Mask inside(total);
      bool cut_out = false;
      for (size_t i = 0; i < total; ++i) {
        inside[i] = solid(i);
        cut_out |= !inside[i];
      }
      if (cut_out) {
        const std::vector<int> depth = distances(inside, width, height);
        std::vector<int> ring;
        for (int y = 1; y < height - 1; ++y)
          for (int x = 1; x < width - 1; ++x) {
            const int i = y * width + x;
            if (kind[i] == kKept && inside[i] &&
                (kind[i - 1] == kFree || kind[i + 1] == kFree || kind[i - width] == kFree || kind[i + width] == kFree)) ring.push_back(depth[i]);
          }
        if (!ring.empty()) {
          std::nth_element(ring.begin(), ring.begin() + static_cast<long>(ring.size() / 2), ring.end());
          const int thickness = ring[ring.size() / 2] * 5 / 4 + 6;
          const int tall = middle_height();
          for (size_t i = 0; i < total; ++i) if (kind[i] == kKept && inside[i] && depth[i] > thickness) kind[i] = kMark;
          sort_marks([&](const Box &box, bool) { return box.height() <= tall * 2 && box.width() <= tall * 8; });
        }
      }
    }
    if (letters.empty()) return 0;

    // The soft rim of the letters goes with them.
    Box text = letters[0];
    for (const Box &box : letters)
      text = {std::min(text.left, box.left), std::min(text.top, box.top), std::max(text.right, box.right), std::max(text.bottom, box.bottom)};
    const int rim = std::clamp(middle_height() / 7, 2, 8);
    std::vector<int> edge, next;
    for (size_t i = 0; i < total; ++i) if (kind[i] == kLetter) edge.push_back(static_cast<int>(i));
    for (int n = 0; n < rim; ++n) {
      next.clear();
      for (const int c : edge) {
        const int x = c % width;
        for (const int to : {x > 0 ? c - 1 : -1, x < width - 1 ? c + 1 : -1, c - width, c + width}) {
          if (to < 0 || to >= static_cast<int>(total) || kind[to] != kFree) continue;
          kind[to] = kLetter;
          next.push_back(to);
        }
      }
      edge.swap(next);
    }
    for (int y = 0; y < height; ++y)
      for (int x = 0; x < width; ++x) {
        const size_t i = static_cast<size_t>(y) * width + x;
        if (kind[i] != kLetter) continue;
        const auto u = unit(x, y);
        const auto c = paper.at(u.first, u.second);
        picture[i] = 0xff000000u | static_cast<uint32_t>(c[0] + 0.5f) << 16 | static_cast<uint32_t>(c[1] + 0.5f) << 8 |
                     static_cast<uint32_t>(c[2] + 0.5f);
      }

    // The room for text in each row: from the middle of the old text out to whatever
    // is drawn there, with a margin.
    const int middle = (text.left + text.right) / 2;
    const float margin = 0.035f;
    for (int row = 0; row < row_count; ++row) {
      const int from = row * height / row_count, to = std::max(from + 1, (row + 1) * height / row_count);
      int left = 0, right = width;
      for (int y = from; y < to; ++y) {
        const size_t line = static_cast<size_t>(y) * width;
        int l = middle, r = middle;
        while (l > 0 && kind[line + l] != kKept) --l;
        while (r < width - 1 && kind[line + r] != kKept) ++r;
        left = std::max(left, l);
        right = std::min(right, r);
      }
      const float a = static_cast<float>(left) / static_cast<float>(width) + margin, b = static_cast<float>(right) / static_cast<float>(width) - margin;
      rows[row * 2] = b > a ? a : 0;
      rows[row * 2 + 1] = b > a ? b : 0;
    }
    const auto u = unit(middle, (text.top + text.bottom) / 2);
    const auto c = paper.at(u.first, u.second);
    *paper_colour = 0xff000000u | static_cast<uint32_t>(c[0]) << 16 | static_cast<uint32_t>(c[1]) << 8 | static_cast<uint32_t>(c[2]);
    return 1;
  } catch (const std::bad_alloc &) {
    return 0;
  }
}

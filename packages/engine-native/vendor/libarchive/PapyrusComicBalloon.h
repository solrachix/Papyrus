#pragma once

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

// Finds the speech balloon under a tap on a comic page. Shared by Android and
// iOS, so both answer the same way.
//
// `pixels` are 0xAARRGGBB, `width` * `height`, no row padding. The width must be
// the whole page's: sizes are measured against it. The height may be only a band
// around the tap (PAPYRUS_COMIC_BALLOON_REACH of the width above and below).
// `tap_x` and `tap_y` are fractions of the picture given. On success returns 1
// and writes left, top, right, bottom, also as fractions. Returns 0 when there is
// no balloon there.
//
// `out_shape` may be null. It has room for `width` * `height` values; when the
// outline is clear it receives 255 inside the balloon and 0 outside, and the
// answer is PAPYRUS_COMIC_BALLOON_SHAPED.
#define PAPYRUS_COMIC_BALLOON_REACH 0.42f
#define PAPYRUS_COMIC_BALLOON_SHAPED 2

int papyrus_comic_find_balloon(const uint32_t *pixels, int width, int height,
                               float tap_x, float tap_y, float out_box[4], uint8_t *out_shape);

// Makes everything outside the shape transparent in `picture` (0xAARRGGBB), which
// shows `area` (left, top, right, bottom, as fractions of the shape). 0 on failure,
// with the picture unchanged.
int papyrus_comic_cut_balloon(uint32_t *picture, int picture_width, int picture_height,
                              const uint8_t *shape, int width, int height, const float area[4],
                              int premultiplied);

// Takes the letters out of `picture`, a balloon already cut out (0xAARRGGBB; only
// opaque pixels change, so premultiplied or not is the same), and paints the paper over them, so another text can go there.
// `rows` receives `row_count` pairs: the left and right limits of the free paper in
// each horizontal slice, as fractions of the width; both 0 where nothing fits.
// `paper` receives the colour under the middle of the text. 0 when there is no even
// paper with letters, with the picture unchanged.
int papyrus_comic_blank_balloon(uint32_t *picture, int width, int height, float *rows, int row_count, uint32_t *paper);

#ifdef __cplusplus
}
#endif

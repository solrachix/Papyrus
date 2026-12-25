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
#define PAPYRUS_COMIC_BALLOON_REACH 0.42f

int papyrus_comic_find_balloon(const uint32_t *pixels, int width, int height,
                               float tap_x, float tap_y, float out_box[4]);

#ifdef __cplusplus
}
#endif

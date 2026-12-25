package com.papyrus.engine;

final class PapyrusComicArchiveNative {
  static {
    System.loadLibrary("papyrus_comic");
  }

  private PapyrusComicArchiveNative() {}

  static native int open(String engineId, int generation, String archivePath, String cachePath);
  static native String extractPage(String engineId, int generation, int pageIndex);
  static native int[] getPageDimensions(String engineId, int generation, int pageIndex);
  /**
   * Left, top, right, bottom as fractions of the picture, then 1 when `shape` (one byte
   * per pixel) received the outline; or null. See PapyrusComicBalloon.h.
   */
  static native float[] findBalloon(int[] pixels, int width, int height, float tapX, float tapY, byte[] shape);
  /** Clears the picture outside the shape; `area` is what it shows, in fractions of the shape. */
  static native boolean cutBalloon(int[] picture, int pictureWidth, int pictureHeight, byte[] shape, int width, int height, float[] area);
  /**
   * Paints the paper over the letters of a cut picture. Returns the free left and right limits
   * of `rowCount` slices and writes the paper colour to `paper`; null when it cannot.
   */
  static native float[] blankBalloon(int[] picture, int width, int height, int rowCount, int[] paper);
  static native void close(String engineId, int generation);
  static native void closeEngine(String engineId);
}

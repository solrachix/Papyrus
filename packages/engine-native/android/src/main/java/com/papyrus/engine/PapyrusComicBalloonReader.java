package com.papyrus.engine;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapRegionDecoder;
import android.graphics.Rect;
import android.graphics.RectF;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/**
 * Finds the balloon under a tap in a page file and saves its picture, taken from
 * the original page instead of the reduced bitmap on screen.
 */
final class PapyrusComicBalloonReader {
  /** The finder was measured at this width; more pixels only make it slower. */
  private static final int SEARCH_WIDTH = 900;
  private static final float REACH = 0.42f;
  private static final int MAX_PICTURE_EDGE = 2048;
  private static final int MAX_FALLBACK_PIXELS = 8_000_000;

  static final class Balloon {
    /** Fractions of the page. */
    final RectF bounds;
    final File picture;
    final int width;
    final int height;
    /** Cut along the outline of the balloon, instead of a rectangle. */
    final boolean shaped;
    Balloon(RectF bounds, File picture, int width, int height, boolean shaped) {
      this.bounds = bounds;
      this.picture = picture;
      this.width = width;
      this.height = height;
      this.shaped = shaped;
    }
  }

  private PapyrusComicBalloonReader() {}

  /** Null when there is no balloon there. */
  static Balloon read(Context context, String pagePath, float tapX, float tapY) throws IOException {
    try (PageSource page = new PageSource(pagePath)) {
      int tapRow = Math.round(tapY * page.height);
      int reach = (int) Math.ceil(page.width * REACH) + 2;
      Rect band = new Rect(0, Math.max(0, tapRow - reach), page.width, Math.min(page.height, tapRow + reach));
      if (band.height() <= 0) return null;
      Bitmap search = page.decode(band, sampleFor(page.width, SEARCH_WIDTH));
      if (search == null) return null;
      if (search.getWidth() > SEARCH_WIDTH) {
        int height = Math.max(1, Math.round(search.getHeight() * (SEARCH_WIDTH / (float) search.getWidth())));
        search = Bitmap.createScaledBitmap(search, SEARCH_WIDTH, height, true);
      }
      int width = search.getWidth(), height = search.getHeight();
      int[] pixels = new int[width * height];
      search.getPixels(pixels, 0, width, 0, 0, width, height);
      byte[] shape = new byte[width * height];
      float[] box = PapyrusComicArchiveNative.findBalloon(pixels, width, height,
        tapX, (tapRow - band.top) / (float) band.height(), shape);
      if (box == null) return null;

      Rect area = new Rect(Math.round(box[0] * page.width), band.top + Math.round(box[1] * band.height()),
        Math.round(box[2] * page.width), band.top + Math.round(box[3] * band.height()));
      if (!area.intersect(0, 0, page.width, page.height)) return null;
      Bitmap picture = page.decode(area, sampleFor(Math.max(area.width(), area.height()), MAX_PICTURE_EDGE));
      if (picture == null) return null;
      RectF bounds = new RectF(area.left / (float) page.width, area.top / (float) page.height,
        area.right / (float) page.width, area.bottom / (float) page.height);
      Bitmap cut = box[4] > 0 ? cut(picture, shape, width, height, new float[] {
        area.left / (float) page.width, (area.top - band.top) / (float) band.height(),
        area.right / (float) page.width, (area.bottom - band.top) / (float) band.height(),
      }) : null;
      if (cut != null) picture = cut;
      return new Balloon(bounds, save(context, picture, cut != null), picture.getWidth(), picture.getHeight(), cut != null);
    }
  }

  private static Bitmap cut(Bitmap picture, byte[] shape, int width, int height, float[] area) {
    int pictureWidth = picture.getWidth(), pictureHeight = picture.getHeight();
    int[] pixels = new int[pictureWidth * pictureHeight];
    picture.getPixels(pixels, 0, pictureWidth, 0, 0, pictureWidth, pictureHeight);
    if (!PapyrusComicArchiveNative.cutBalloon(pixels, pictureWidth, pictureHeight, shape, width, height, area)) return null;
    return Bitmap.createBitmap(pixels, pictureWidth, pictureHeight, Bitmap.Config.ARGB_8888);
  }

  /** The largest power of two that keeps at least `target` pixels. */
  static int sampleFor(int size, int target) {
    int sample = 1;
    while (size / (sample * 2) >= target) sample *= 2;
    return sample;
  }

  /** One picture at a time: the previous balloon is already closed. */
  @SuppressWarnings("deprecation") // WEBP_LOSSY only exists since Android 11.
  private static synchronized File save(Context context, Bitmap picture, boolean transparent) throws IOException {
    File directory = new File(context.getCacheDir(), "papyrus-comic-balloon");
    if (!directory.isDirectory() && !directory.mkdirs()) throw new IOException("Unable to create the balloon folder");
    File[] previous = directory.listFiles();
    if (previous != null) for (File file : previous) file.delete();
    File file = new File(directory, "balloon-" + System.nanoTime() + (transparent ? ".webp" : ".jpg"));
    try (FileOutputStream output = new FileOutputStream(file)) {
      Bitmap.CompressFormat format = transparent ? Bitmap.CompressFormat.WEBP : Bitmap.CompressFormat.JPEG;
      if (!picture.compress(format, 92, output)) throw new IOException("Unable to save the balloon");
    }
    return file;
  }

  /** Reads pieces of a page without decoding all of it, when the format allows. */
  private static final class PageSource implements AutoCloseable {
    final int width;
    final int height;
    private final String path;
    private BitmapRegionDecoder decoder;
    private Bitmap whole;

    @SuppressWarnings("deprecation")
    PageSource(String path) throws IOException {
      this.path = path;
      BitmapFactory.Options bounds = new BitmapFactory.Options();
      bounds.inJustDecodeBounds = true;
      BitmapFactory.decodeFile(path, bounds);
      if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("Unsupported or corrupt comic image");
      width = bounds.outWidth;
      height = bounds.outHeight;
      try {
        decoder = BitmapRegionDecoder.newInstance(path, false);
      } catch (IOException unsupported) {
        decoder = null; // GIF and the like: decode the page once and cut from it.
      }
    }

    Bitmap decode(Rect area, int sample) {
      BitmapFactory.Options options = new BitmapFactory.Options();
      options.inPreferredConfig = Bitmap.Config.ARGB_8888;
      if (decoder != null) {
        options.inSampleSize = sample;
        return decoder.decodeRegion(area, options);
      }
      if (whole == null) {
        int fit = 1;
        while (((long) width / fit) * ((long) height / fit) > MAX_FALLBACK_PIXELS) fit *= 2;
        options.inSampleSize = fit;
        whole = BitmapFactory.decodeFile(path, options);
        if (whole == null) return null;
      }
      float scaleX = whole.getWidth() / (float) width, scaleY = whole.getHeight() / (float) height;
      int left = Math.min(whole.getWidth() - 1, Math.round(area.left * scaleX));
      int top = Math.min(whole.getHeight() - 1, Math.round(area.top * scaleY));
      return Bitmap.createBitmap(whole, left, top,
        Math.max(1, Math.min(whole.getWidth() - left, Math.round(area.width() * scaleX))),
        Math.max(1, Math.min(whole.getHeight() - top, Math.round(area.height() * scaleY))));
    }

    @Override public void close() {
      if (decoder != null) decoder.recycle();
    }
  }
}

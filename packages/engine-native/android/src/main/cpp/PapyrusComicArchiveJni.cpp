#include "PapyrusComicArchive.h"
#include "PapyrusComicBalloon.h"

#include <jni.h>

#include <string>

namespace {
std::string from_java(JNIEnv *env, jstring value) {
  if (!value) return {};
  const char *utf = env->GetStringUTFChars(value, nullptr);
  if (!utf) return {};
  std::string result(utf);
  env->ReleaseStringUTFChars(value, utf);
  return result;
}

void throw_io(JNIEnv *env, const char *message) {
  jclass exception = env->FindClass("java/io/IOException");
  if (exception) env->ThrowNew(exception, message ? message : "Comic archive operation failed");
}
}

extern "C" JNIEXPORT jint JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_open(JNIEnv *env, jclass,
                                                        jstring engine_id,
                                                        jint generation,
                                                        jstring archive_path,
                                                        jstring cache_path) {
  const std::string engine = from_java(env, engine_id);
  const std::string archive = from_java(env, archive_path);
  const std::string cache = from_java(env, cache_path);
  int page_count = 0;
  char error[512] = {};
  if (!papyrus_comic_open(engine.c_str(), generation, archive.c_str(), cache.c_str(), &page_count, error, sizeof(error))) {
    throw_io(env, error);
    return 0;
  }
  return page_count;
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_extractPage(JNIEnv *env, jclass,
                                                               jstring engine_id,
                                                               jint generation,
                                                               jint page_index) {
  const std::string engine = from_java(env, engine_id);
  char path[4096] = {};
  char error[512] = {};
  if (!papyrus_comic_extract_page(engine.c_str(), generation, page_index, path, sizeof(path), error, sizeof(error))) {
    throw_io(env, error);
    return nullptr;
  }
  return env->NewStringUTF(path);
}

extern "C" JNIEXPORT jintArray JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_getPageDimensions(JNIEnv *env, jclass,
                                                                    jstring engine_id,
                                                                    jint generation,
                                                                    jint page_index) {
  const std::string engine = from_java(env, engine_id);
  int width = 0;
  int height = 0;
  if (!papyrus_comic_get_page_dimensions(engine.c_str(), generation, page_index, &width, &height)) return nullptr;
  jint values[2] = {width, height};
  jintArray dimensions = env->NewIntArray(2);
  if (dimensions) env->SetIntArrayRegion(dimensions, 0, 2, values);
  return dimensions;
}

extern "C" JNIEXPORT jfloatArray JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_findBalloon(JNIEnv *env, jclass,
                                                              jintArray pixels,
                                                              jint width,
                                                              jint height,
                                                              jfloat tap_x,
                                                              jfloat tap_y,
                                                              jbyteArray shape) {
  if (!pixels || width <= 0 || height <= 0 ||
      static_cast<jlong>(env->GetArrayLength(pixels)) < static_cast<jlong>(width) * height ||
      (shape && static_cast<jlong>(env->GetArrayLength(shape)) < static_cast<jlong>(width) * height)) return nullptr;
  jint *values = env->GetIntArrayElements(pixels, nullptr);
  if (!values) return nullptr;
  jbyte *outline = shape ? env->GetByteArrayElements(shape, nullptr) : nullptr;
  float box[4] = {};
  const int found = papyrus_comic_find_balloon(reinterpret_cast<const uint32_t *>(values), width, height, tap_x, tap_y,
                                               box, reinterpret_cast<uint8_t *>(outline));
  if (outline) env->ReleaseByteArrayElements(shape, outline, 0);
  env->ReleaseIntArrayElements(pixels, values, JNI_ABORT);
  if (!found) return nullptr;
  const jfloat values_out[5] = {box[0], box[1], box[2], box[3], found == PAPYRUS_COMIC_BALLOON_SHAPED ? 1.0f : 0.0f};
  jfloatArray result = env->NewFloatArray(5);
  if (result) env->SetFloatArrayRegion(result, 0, 5, values_out);
  return result;
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_cutBalloon(JNIEnv *env, jclass,
                                                             jintArray picture,
                                                             jint picture_width,
                                                             jint picture_height,
                                                             jbyteArray shape,
                                                             jint width,
                                                             jint height,
                                                             jfloatArray area) {
  if (!picture || !shape || !area || picture_width <= 0 || picture_height <= 0 || width <= 0 || height <= 0 ||
      env->GetArrayLength(area) != 4 ||
      static_cast<jlong>(env->GetArrayLength(picture)) < static_cast<jlong>(picture_width) * picture_height ||
      static_cast<jlong>(env->GetArrayLength(shape)) < static_cast<jlong>(width) * height) return JNI_FALSE;
  jfloat edges[4] = {};
  env->GetFloatArrayRegion(area, 0, 4, edges);
  jint *pixels = env->GetIntArrayElements(picture, nullptr);
  jbyte *outline = pixels ? env->GetByteArrayElements(shape, nullptr) : nullptr;
  const int cut = outline ? papyrus_comic_cut_balloon(reinterpret_cast<uint32_t *>(pixels), picture_width, picture_height,
                                                      reinterpret_cast<const uint8_t *>(outline), width, height, edges, 0) : 0;
  if (outline) env->ReleaseByteArrayElements(shape, outline, JNI_ABORT);
  if (pixels) env->ReleaseIntArrayElements(picture, pixels, cut ? 0 : JNI_ABORT);
  return cut ? JNI_TRUE : JNI_FALSE;
}

extern "C" JNIEXPORT jfloatArray JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_blankBalloon(JNIEnv *env, jclass,
                                                               jintArray picture,
                                                               jint width,
                                                               jint height,
                                                               jint row_count,
                                                               jintArray paper) {
  if (!picture || !paper || width <= 0 || height <= 0 || row_count <= 0 || row_count > 256 || env->GetArrayLength(paper) < 1 ||
      static_cast<jlong>(env->GetArrayLength(picture)) < static_cast<jlong>(width) * height) return nullptr;
  jint *pixels = env->GetIntArrayElements(picture, nullptr);
  if (!pixels) return nullptr;
  jfloat rows[512] = {};
  uint32_t colour = 0;
  const int done = papyrus_comic_blank_balloon(reinterpret_cast<uint32_t *>(pixels), width, height, rows, row_count, &colour);
  env->ReleaseIntArrayElements(picture, pixels, done ? 0 : JNI_ABORT);
  if (!done) return nullptr;
  const jint value = static_cast<jint>(colour);
  env->SetIntArrayRegion(paper, 0, 1, &value);
  jfloatArray result = env->NewFloatArray(row_count * 2);
  if (result) env->SetFloatArrayRegion(result, 0, row_count * 2, rows);
  return result;
}

extern "C" JNIEXPORT void JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_close(JNIEnv *env, jclass,
                                                         jstring engine_id,
                                                         jint generation) {
  const std::string engine = from_java(env, engine_id);
  papyrus_comic_close(engine.c_str(), generation);
}

extern "C" JNIEXPORT void JNICALL
Java_com_papyrus_engine_PapyrusComicArchiveNative_closeEngine(JNIEnv *env, jclass, jstring engine_id) {
  const std::string engine = from_java(env, engine_id);
  papyrus_comic_close_engine(engine.c_str());
}

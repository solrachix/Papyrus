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
                                                              jfloat tap_y) {
  if (!pixels || width <= 0 || height <= 0 ||
      static_cast<jlong>(env->GetArrayLength(pixels)) < static_cast<jlong>(width) * height) return nullptr;
  jint *values = env->GetIntArrayElements(pixels, nullptr);
  if (!values) return nullptr;
  float box[4] = {};
  const int found = papyrus_comic_find_balloon(reinterpret_cast<const uint32_t *>(values), width, height, tap_x, tap_y, box);
  env->ReleaseIntArrayElements(pixels, values, JNI_ABORT);
  if (!found) return nullptr;
  jfloatArray result = env->NewFloatArray(4);
  if (result) env->SetFloatArrayRegion(result, 0, 4, box);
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

# The engine reaches three private members of pdfium-android by reflection
# (the library exposes no public way to close a page or to hand its native
# document to our own JNI). Without these rules R8 renames them in a minified
# app and the lookups fail silently: pages would stay open until the document
# closes, and outline/text search through the native pointer would be off.
-keepclassmembers class com.shockwave.pdfium.PdfDocument {
    long mNativeDocPtr;
    java.util.Map mNativePagesPtr;
}
-keepclassmembers class com.shockwave.pdfium.PdfiumCore {
    private native void nativeClosePage(long);
    *** getPageText(...);
}

# libjniPdfium.so also creates two pdfium-android classes from native code
# (FindClass + NewObject/ThrowNew). Nothing in Java calls Size(int, int), so R8
# removes the constructor and PdfiumCore.nativeGetPageSizeByIndex, which
# layoutPageSizePoints calls while laying the PDF out, aborts the app with
# "JNI DETECTED ERROR: mid == null in call to NewObjectV". Seen in a host app's
# Play build: every PDF closed it. Debug builds are not minified.
-keep class com.shockwave.pdfium.util.Size { *; }
-keep class com.shockwave.pdfium.PdfPasswordException { *; }

# libpapyrus_text.so builds its results from native code (FindClass +
# GetMethodID("<init>")). Nothing in Java calls these constructors, so R8 removed
# them and PDF selection, search and outline silently returned nothing.
-keep class com.papyrus.engine.PapyrusTextSelection { *; }
-keep class com.papyrus.engine.PapyrusTextHit { *; }
-keep class com.papyrus.engine.PapyrusOutlineItem { *; }

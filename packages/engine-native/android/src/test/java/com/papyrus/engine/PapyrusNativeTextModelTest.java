package com.papyrus.engine;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public final class PapyrusNativeTextModelTest {
  private static byte[] hex(String value) {
    byte[] out = new byte[value.length() / 2];
    for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(value.substring(i * 2, i * 2 + 2), 16);
    return out;
  }

  @Test public void fallsBackToGb18030ForChineseWithoutBom() throws Exception {
    byte[] gbk = hex("b5dad2bbd5c220c4e3bac3a3accac0bde7a1a30acbfdcbb5a3baa1b0b6c1cae9a1a3a1b1");
    assertEquals("第一章 你好，世界。\n她说：“读书。”", PapyrusNativeTextModel.decode(gbk));
  }

  @Test public void detectsBig5ShiftJisEucKrAndWindows1252() throws Exception {
    assertEquals("第一章 你好，世界。她說：「讀書很快樂，我們一起去圖書館吧。」", PapyrusNativeTextModel.decode(hex(
      "b2c4a440b3b920a741a66ea141a540acc9a143a66fbba1a147a175c5aaaed1abdca7d6bcd6a141a7daadcca440b05fa568b9cfaed1c05da761a143a176")));
    assertEquals("第一章 吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。", PapyrusNativeTextModel.decode(hex(
      "91e688ea8fcd208ce1947982cd944c82c582a082e9814296bc914f82cd82dc82be96b382a2814282c782b182c590b682ea82bd82a982c682f182c68ca9939682aa82c282a982ca8142")));
    assertEquals("제1장 안녕하세요, 세계. 그녀는 말했다: 책을 읽는 것은 즐겁다.", PapyrusNativeTextModel.decode(hex(
      "c1a631c0e520bec8b3e7c7cfbcbcbfe42c20bcbcb0e82e20b1d7b3e0b4c220b8bbc7dfb4d93a20c3a5c0bb20c0d0b4c220b0cdc0ba20c1f1b0ccb4d92e")));
    assertEquals("Capítulo um. Ela disse: ler é a melhor coisa do mundo, então vamos à biblioteca juntos, não é? Coração.", PapyrusNativeTextModel.decode(hex(
      "436170ed74756c6f20756d2e20456c612064697373653a206c657220e92061206d656c686f7220636f69736120646f206d756e646f2c20656e74e36f2076616d6f7320e0206269626c696f74656361206a756e746f732c206ee36f20e93f20436f7261e7e36f2e")));
  }

  @Test public void decodesUtf8BomAndUtf16() throws Exception {
    assertEquals("Olá", PapyrusNativeTextModel.decode(new byte[] {(byte) 0xef, (byte) 0xbb, (byte) 0xbf, 'O', 'l', (byte) 0xc3, (byte) 0xa1}));
    byte[] littleEndian = "A😀Z".getBytes(StandardCharsets.UTF_16LE);
    byte[] littleWithBom = new byte[littleEndian.length + 2];
    littleWithBom[0] = (byte) 0xff;
    littleWithBom[1] = (byte) 0xfe;
    System.arraycopy(littleEndian, 0, littleWithBom, 2, littleEndian.length);
    assertEquals("A😀Z", PapyrusNativeTextModel.decode(littleWithBom));
    byte[] bigEndian = "Olá".getBytes(StandardCharsets.UTF_16BE);
    byte[] bigWithBom = new byte[bigEndian.length + 2];
    bigWithBom[0] = (byte) 0xfe;
    bigWithBom[1] = (byte) 0xff;
    System.arraycopy(bigEndian, 0, bigWithBom, 2, bigEndian.length);
    assertEquals("Olá", PapyrusNativeTextModel.decode(bigWithBom));
  }

  @Test public void rejectsMalformedUtf8AndUtf32() {
    assertThrows(Exception.class, () -> PapyrusNativeTextModel.decode(new byte[] {(byte) 0xc3, 0x28}));
    assertThrows(IllegalArgumentException.class, () -> PapyrusNativeTextModel.decode(new byte[] {(byte) 0xff, (byte) 0xfe, 0, 0}));
  }

  @Test public void searchReturnsUtf16OffsetsThroughNormalization() {
    String text = "😀  CAFÉ\n  café e\u0301";
    List<PapyrusNativeTextModel.SearchMatch> results = PapyrusNativeTextModel.search(text, "cafe");
    assertEquals(2, results.size());
    assertEquals("CAFÉ", results.get(0).text);
    assertEquals("café", results.get(1).text);
    assertEquals(4, results.get(0).start);
    assertEquals(8, results.get(0).end);
  }

  @Test public void coalescesOrdinaryTextIntoCompactSearchMappingRuns() {
    char[] chars = new char[1_000_000];
    Arrays.fill(chars, 'a');
    PapyrusNativeTextModel.Normalized normalized = PapyrusNativeTextModel.normalize(new String(chars));
    assertEquals(1, normalized.ranges.size());
  }

  @Test public void preservesRequestedReadingOffsetUntilTextLengthIsKnown() {
    int requestedBeforeTextLoads = PapyrusNativeTextModel.clampRequestedTextOffset(84, 0);
    assertEquals(84, requestedBeforeTextLoads);
    assertEquals(84, PapyrusNativeTextModel.clampRequestedTextOffset(requestedBeforeTextLoads, 200));
    assertEquals(100, PapyrusNativeTextModel.clampRequestedTextOffset(140, 100));
    assertEquals(0, PapyrusNativeTextModel.clampRequestedTextOffset(-1, 0));
  }
}

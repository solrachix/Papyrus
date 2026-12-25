package com.papyrus.engine;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public final class PapyrusPdfPageRequestsTest {
  private final PapyrusPdfPageRequests requests = new PapyrusPdfPageRequests();

  @Test public void everyStepOfTheNextPageButtonMoves() {
    for (int page = 1; page <= 4; page++) assertTrue(requests.onHostPage(page, page * 100));
    assertTrue(requests.onHostPage(3, 500));
  }

  @Test public void scrollingIsNotPulledBackByItsOwnReport() {
    requests.onHostPage(1, 0);
    requests.onReported(2, 100);
    assertFalse(requests.onHostPage(2, 120));
    assertTrue("a button right after the scroll still works", requests.onHostPage(3, 200));
    assertTrue("and so does going back to the reported page", requests.onHostPage(2, 300));
  }

  @Test public void aLateEchoOfAnOlderReportDoesNotMove() {
    requests.onHostPage(1, 0);
    requests.onReported(2, 100);
    requests.onReported(3, 150);
    assertFalse(requests.onHostPage(2, 200));
    assertFalse(requests.onHostPage(3, 210));
  }

  @Test public void reportsFoldedIntoTheLastOneAreForgotten() {
    requests.onHostPage(1, 0);
    requests.onReported(2, 100);
    requests.onReported(3, 110);
    assertFalse(requests.onHostPage(3, 150));
    assertTrue(requests.onHostPage(2, 200));
  }

  @Test public void reportingThePageTheHostHasLeavesNothingWaiting() {
    requests.onHostPage(3, 0);
    requests.onReported(3, 100);
    requests.onReported(4, 200);
    assertFalse(requests.onHostPage(4, 210));
    assertTrue(requests.onHostPage(3, 220));
  }

  @Test public void aReportTheHostNeverEchoedLapses() {
    requests.onHostPage(3, 0);
    requests.onReported(4, 100);
    requests.onReported(3, 110);
    assertTrue(requests.onHostPage(4, 111 + PapyrusPdfPageRequests.ECHO_WINDOW_MS));
  }

  @Test public void anotherDocumentStartsClean() {
    requests.onReported(2, 100);
    requests.reset();
    assertTrue(requests.onHostPage(2, 110));
  }
}

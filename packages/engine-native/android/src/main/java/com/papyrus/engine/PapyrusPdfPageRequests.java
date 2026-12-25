package com.papyrus.engine;

import java.util.ArrayDeque;
import java.util.Iterator;

/**
 * Tells a page asked for by the host from the echo of a page the viewer has
 * just reported.
 *
 * `currentPage` travels both ways: scrolling reports the visible page, the host
 * stores it and it comes back as a prop. Moving on that echo would pull the page
 * from under the reader's finger; ignoring a real request leaves the next-page
 * button dead. The echo is recognised by having been reported, not by the page
 * being on screen: the page after the current one is often partly visible.
 */
final class PapyrusPdfPageRequests {
  /** Reports the host folded into a later one never come back: let them lapse. */
  static final long ECHO_WINDOW_MS = 1500;

  private static final class Report {
    final int page;
    final long at;

    Report(int page, long at) {
      this.page = page;
      this.at = at;
    }
  }

  private final ArrayDeque<Report> pending = new ArrayDeque<>();
  private int hostPage = 0;

  /** The viewer tells the host that `page` is the one on screen. */
  void onReported(int page, long now) {
    // The host already has this page: its prop will not change, so no echo.
    if (pending.isEmpty() && page == hostPage) return;
    pending.addLast(new Report(page, now));
  }

  /** The host's `currentPage` changed. True when the viewer must go there. */
  boolean onHostPage(int page, long now) {
    hostPage = page;
    while (!pending.isEmpty() && now - pending.peekFirst().at > ECHO_WINDOW_MS) {
      pending.removeFirst();
    }
    if (!isPending(page)) {
      pending.clear();
      return true;
    }
    // Reports older than this one were skipped by the host.
    while (pending.removeFirst().page != page) {}
    return false;
  }

  /** Another document: nothing reported before it counts. */
  void reset() {
    pending.clear();
    hostPage = 0;
  }

  private boolean isPending(int page) {
    for (Iterator<Report> reports = pending.iterator(); reports.hasNext(); ) {
      if (reports.next().page == page) return true;
    }
    return false;
  }
}

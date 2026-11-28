"use client";

import { useEffect } from "react";

/**
 * Copies each column heading onto the cells beneath it (data-label) so that, on
 * phones, the CSS in globals.css can show every table row as a labelled card.
 * Watches the page so tables that load later (after a fetch) are labelled too.
 */
export default function ResponsiveTables() {
  useEffect(() => {
    function annotate(table: HTMLTableElement) {
      const headers = Array.from(table.querySelectorAll("thead th")).map((th) => (th.textContent || "").trim());
      table.querySelectorAll("tbody tr, tfoot tr").forEach((tr) => {
        let col = 0;
        Array.from(tr.children).forEach((cell) => {
          const span = (cell as HTMLTableCellElement).colSpan || 1;
          if (span === 1) cell.setAttribute("data-label", headers[col] ?? "");
          col += span;
        });
      });
    }

    let scheduled = false;
    const run = () => {
      scheduled = false;
      document.querySelectorAll<HTMLTableElement>("table.data-table").forEach(annotate);
    };
    const schedule = () => {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(run);
    };

    run();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return null;
}

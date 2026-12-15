/**
 * A table that scrolls sideways instead of making the whole page scroll.
 *
 * WCAG 1.4.10 requires no horizontal scrolling of the page at 320px, but it
 * explicitly allows two-dimensional content such as a data table to scroll
 * within itself. The teacher's class list has five columns and cannot be
 * made narrower without losing information, so the scrolling is moved off
 * the page and onto the table.
 *
 * The wrapper is focusable and labelled. A scrollable region that cannot be
 * reached by keyboard is unusable to anyone not using a mouse, which would
 * trade one failure for another (2.1.1).
 */
export default function ScrollTable({ label, children }) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
      {children}
    </div>
  );
}

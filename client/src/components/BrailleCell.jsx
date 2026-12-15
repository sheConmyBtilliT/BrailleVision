/**
 * One Braille cell.
 *
 * Dot numbering follows ISO/TR 11548-1: dots 1, 2, 3 run down the left column
 * and 4, 5, 6 down the right. That ordering is the single most common source
 * of error in Braille software, so the layout below is written out explicitly
 * rather than derived from a loop over the bit-string.
 *
 * The pattern is a six-character bit-string where index 0 is dot 1.
 *
 * Accessibility: the drawing is one image with a text alternative naming the
 * raised dots. A screen-reader user hears "letter r, dots 1, 2, 3 and 5"
 * rather than six separate circles, which is the information that matters.
 */

const POSITIONS = [
  { dot: 1, col: 0, row: 0 },
  { dot: 2, col: 0, row: 1 },
  { dot: 3, col: 0, row: 2 },
  { dot: 4, col: 1, row: 0 },
  { dot: 5, col: 1, row: 1 },
  { dot: 6, col: 1, row: 2 },
];

export function dotsOf(pattern) {
  return POSITIONS.filter((p) => pattern?.[p.dot - 1] === '1').map((p) => p.dot);
}

export function spokenDots(pattern) {
  const dots = dotsOf(pattern);
  if (!dots.length) return 'no raised dots';
  if (dots.length === 1) return `dot ${dots[0]}`;
  return `dots ${dots.slice(0, -1).join(', ')} and ${dots[dots.length - 1]}`;
}

export default function BrailleCell({
  pattern, letter, size = 'medium', showNumbers = false, label,
}) {
  const unit = { small: 14, medium: 22, large: 34 }[size] ?? 22;
  const r = unit * 0.3;
  const padding = unit * 0.7;
  const width = padding * 2 + unit;
  const height = padding * 2 + unit * 2;

  /**
   * An explicit empty label means the cell is decorative here: something
   * around it already describes the character, as the unit grid's buttons do.
   * In that case the drawing must be hidden from assistive technology
   * entirely, not given role="img" with an empty name — an image with a
   * blank accessible name is a WCAG failure (1.1.1), and it also makes a
   * screen reader announce an unlabelled graphic for every tile.
   */
  const decorative = label === '';
  const text = label ?? (letter ? `${letter}, ${spokenDots(pattern)}` : spokenDots(pattern));

  return (
    <svg
      className="braille-cell"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      {...(decorative
        ? { 'aria-hidden': 'true' }
        : { role: 'img', 'aria-label': text })}
      focusable="false"
    >
      {POSITIONS.map((p) => {
        const raised = pattern?.[p.dot - 1] === '1';
        const cx = padding + p.col * unit;
        const cy = padding + p.row * unit;
        return (
          <g key={p.dot}>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              className={raised ? 'dot dot-raised' : 'dot dot-flat'}
            />
            {showNumbers && (
              <text
                x={cx}
                y={cy + r * 0.45}
                textAnchor="middle"
                className={raised ? 'dot-number dot-number-raised' : 'dot-number'}
                style={{ fontSize: r * 1.1 }}
              >
                {p.dot}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

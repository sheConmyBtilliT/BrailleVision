/**
 * A learner's accuracy over successive attempts.
 *
 * Drawn as an inline SVG with no chart library: the series is short, and a
 * dependency would be a lot of bytes for a polyline. The figures are also
 * given as a table below for screen-reader users, because a line is not
 * information a blind caregiver can use — which on this project is the point
 * rather than a nicety.
 */
export default function Trend({ series }) {
  if (!series?.length) return <p className="muted">No attempts yet.</p>;

  const w = 420, h = 140, pad = 24;
  const n = series.length;
  const x = (i) => n === 1 ? w / 2 : pad + (i * (w - pad * 2)) / (n - 1);
  const y = (p) => h - pad - (p / 100) * (h - pad * 2);
  const points = series.map((p, i) => `${x(i)},${y(p.percent)}`).join(' ');

  return (
    <>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Accuracy over ${n} attempt${n === 1 ? '' : 's'}, from `
          + `${series[0].percent}% to ${series[n - 1].percent}%. `
          + `The figures are listed in the table below.`}
        /* Sized in CSS, not with a height attribute: "auto" is a valid CSS
           length but not a valid SVG attribute value, and the browser rejects
           it with a console error. */
        style={{ width: '100%', height: 'auto', maxWidth: '26rem' }}
      >
        <line x1={pad} y1={y(0)} x2={w - pad} y2={y(0)} className="axis" />
        <line x1={pad} y1={y(100)} x2={w - pad} y2={y(100)} className="axis axis-faint" />
        {n > 1 && <polyline points={points} className="trend-line" />}
        {series.map((p, i) => (
          <circle key={p.submissionId} cx={x(i)} cy={y(p.percent)} r="5" className="trend-dot" />
        ))}
      </svg>

      <table>
        <caption className="visually-hidden">Accuracy for each attempt</caption>
        <thead>
          <tr><th scope="col">Attempt</th><th scope="col">Assignment</th><th scope="col">Score</th></tr>
        </thead>
        <tbody>
          {series.map((p) => (
            <tr key={p.submissionId}>
              <th scope="row" style={{ textAlign: 'left', fontWeight: 400 }}>{p.attemptNo}</th>
              <td>{p.assignmentTitle ?? '—'}</td>
              <td>{p.percent}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

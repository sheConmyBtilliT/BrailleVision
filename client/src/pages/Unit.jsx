import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import BrailleCell from '../components/BrailleCell.jsx';

const STATE_LABEL = {
  not_attempted: 'Not started',
  needs_work: 'Needs work',
  learning: 'Learning',
  mastered: 'Mastered',
};

export default function Unit() {
  const { unitCode } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [resume, setResume] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setData(null);
    setError(null);
    api.get(`/units/${unitCode}/characters`)
      .then(setData)
      .catch((e) => setError(e.message));
    /* FR 2.9 — offered, not forced: a learner may well want to start again
       from the beginning, so this is a button beside the grid rather than a
       redirect that takes the choice away. */
    api.get(`/units/${unitCode}/resume`).then(setResume).catch(() => {});
  }, [unitCode]);

  if (error) {
    return (
      <main className="layout" id="main">
        <p className="error" role="alert">{error}</p>
        <Link className="btn btn-secondary" to="/units">Back to units</Link>
      </main>
    );
  }
  if (!data) return <main className="layout" id="main"><p>Loading…</p></main>;

  return (
    <main className="layout" id="main">
      <p><Link to="/units">← All units</Link></p>
      <h2>{data.unit.unitCode} — {data.unit.title}</h2>
      <p className="muted">
        {data.unit.mastered} of {data.unit.total} mastered ({data.unit.percent}%)
      </p>

      {resume?.resumeAt && (
        <p>
          <button
            className="btn"
            onClick={() => navigate(`/characters/${resume.resumeAt.letter}`)}
          >
            {/* Labelled for what it is actually doing. "Carry on" on a unit
                where nothing is finished is just "start", and saying so
                stops the button looking like it has misunderstood. */}
            {resume.reason === 'next-unfinished'
              ? `Carry on with "${resume.resumeAt.letter}"`
              : resume.reason === 'all-finished'
                ? `Go over "${resume.resumeAt.letter}" again`
                : `Start with "${resume.resumeAt.letter}"`}
          </button>
          {resume.reason === 'next-unfinished' && (
            <span className="muted" style={{ marginLeft: '0.75rem' }}>
              the next one you have not finished
            </span>
          )}
          {resume.reason === 'all-finished' && (
            <span className="muted" style={{ marginLeft: '0.75rem' }}>
              you have finished every character in this unit
            </span>
          )}
        </p>
      )}

      {data.characters.length === 0 && (
        <p className="error" role="alert">
          This unit has no characters. The curriculum has not been loaded into
          the database — whoever set this up needs to run the curriculum seed.
        </p>
      )}

      <ul className="character-grid">
        {data.characters.map((c) => (
          <li key={c.letter}>
            <button
              className={`character-tile ${c.state === 'mastered' ? 'mastered' : ''}`}
              onClick={() => navigate(`/characters/${c.letter}`)}
            >
              <span className="letter" aria-hidden="true">{c.letter}</span>
              <BrailleCell pattern={c.dotPattern} label="" />
              <span className="visually-hidden">
                {c.letter}, {c.dotsSpoken}. {STATE_LABEL[c.state]}.
                {c.lessonStatus === 'completed' ? ' You have marked it as learned.' : ''}
              </span>
              {/* Two different things, shown separately.
                  Mastery is earned from how the character is actually written
                  in assignments. "Learned" is the learner saying they have
                  studied it. Showing one in place of the other lost
                  information, and made a mastered character appear to drop
                  back to a weaker state the moment it was ticked. */}
              <span className="state" aria-hidden="true">{STATE_LABEL[c.state]}</span>
              {c.lessonStatus === 'completed' && (
                <span className="tick" aria-hidden="true">✓ learned</span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}

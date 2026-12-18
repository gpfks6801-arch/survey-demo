import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase.js';
import { QUESTIONS, SCALE, AGES, ATTENDS, OTHER } from './questions.js';

function readDone(c) {
  try {
    return localStorage.getItem('done_' + c) === '1';
  } catch (e) {
    return false;
  }
}

function saveDone(c) {
  try {
    localStorage.setItem('done_' + c, '1');
  } catch (e) {
    /* 저장이 막힌 휴대폰이어도 그냥 넘어갑니다 */
  }
}

function NotFound() {
  return (
    <div className="survey">
      <div className="card center-card">
        <div className="big-emoji">🔍</div>
        <h2 className="center-title">설문을 찾을 수 없어요</h2>
        <p className="center-text">받으신 링크가 맞는지 담당자에게 확인해 주세요.</p>
      </div>
    </div>
  );
}

function Thanks() {
  return (
    <div className="survey">
      <div className="card center-card">
        <div className="big-emoji">🙏</div>
        <h2 className="center-title">응답해 주셔서 감사합니다</h2>
        <p className="center-text">보내 주신 의견은 더 좋은 교육을 만드는 데 소중히 쓰겠습니다.</p>
      </div>
    </div>
  );
}

export default function Survey() {
  const c = new URLSearchParams(window.location.search).get('c');

  const [phase, setPhase] = useState(c ? (readDone(c) ? 'done' : 'loading') : 'missing');
  const [cohort, setCohort] = useState(null);
  const [scores, setScores] = useState({});
  const [age, setAge] = useState('');
  const [attend, setAttend] = useState('');
  const [good, setGood] = useState('');
  const [wish, setWish] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!c || phase !== 'loading') return undefined;
    let alive = true;
    try {
      getDoc(doc(db, 'cohorts', c))
        .then((snap) => {
          if (!alive) return;
          if (snap.exists()) {
            setCohort(snap.data());
            setPhase('form');
          } else {
            setPhase('missing');
          }
        })
        .catch(() => {
          if (alive) setPhase('missing');
        });
    } catch (e) {
      setPhase('missing');
    }
    return () => {
      alive = false;
    };
  }, [c]);

  async function submit() {
    if (sending) return;
    const lacking = QUESTIONS.some((q) => !scores[q.id]) || !age || !attend;
    if (lacking) {
      setError('별표(*) 문항에 모두 답해 주세요.');
      return;
    }
    setError('');
    setSending(true);
    try {
      const data = { cohortId: c };
      QUESTIONS.forEach((q) => {
        data[q.id] = scores[q.id];
      });
      data.age = age;
      data.attend = attend;
      data.good = good.trim().slice(0, 200);
      data.wish = wish.trim().slice(0, 200);
      data.createdAt = serverTimestamp();
      await addDoc(collection(db, 'responses'), data);
      saveDone(c);
      setPhase('done');
    } catch (e) {
      setError('보내지 못했어요. 잠시 뒤 다시 눌러 주세요.');
      setSending(false);
    }
  }

  if (phase === 'done') return <Thanks />;
  if (phase === 'missing') return <NotFound />;
  if (phase === 'loading') {
    return (
      <div className="survey">
        <p className="loading">불러오는 중…</p>
      </div>
    );
  }

  const org = (cohort.org || '').trim() || '우리 기관';

  return (
    <div className="survey">
      <header className="hero">
        <div className="hero-org">{org}</div>
        <h1 className="hero-title">{cohort.course} 만족도 조사</h1>
        <div className="hero-sub">
          {cohort.round} · {cohort.start} ~ {cohort.end}
        </div>
      </header>

      <div className="notice">
        이름·전화번호는 묻지 않아요(익명). 응답은 교육을 좋게 만드는 데만 쓰고, 사업이 끝나면 1년 뒤
        지웁니다. 1분이면 끝나요.
      </div>

      {QUESTIONS.map((q, i) => (
        <section className="card q-card" key={q.id}>
          <div className="q-title">
            {i + 1}. {q.text} <span className="req">*</span>
          </div>
          <div className="scale-row">
            {SCALE.map((label, k) => {
              const v = k + 1;
              const on = scores[q.id] === v;
              return (
                <button
                  type="button"
                  key={v}
                  className={'scale-btn' + (on ? ' on' : '')}
                  aria-pressed={on}
                  onClick={() => setScores({ ...scores, [q.id]: v })}
                >
                  <span className="scale-num">{v}</span>
                  <span className="scale-label">{label}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <section className="card q-card">
        <div className="q-title">
          7. {OTHER.age} <span className="req">*</span>
        </div>
        <div className="chip-row">
          {AGES.map((a) => (
            <button
              type="button"
              key={a}
              className={'chip' + (age === a ? ' on' : '')}
              aria-pressed={age === a}
              onClick={() => setAge(a)}
            >
              {a}
            </button>
          ))}
        </div>
      </section>

      <section className="card q-card">
        <div className="q-title">
          8. {OTHER.attend} <span className="req">*</span>
        </div>
        <div className="chip-row">
          {ATTENDS.map((a) => (
            <button
              type="button"
              key={a}
              className={'chip' + (attend === a ? ' on' : '')}
              aria-pressed={attend === a}
              onClick={() => setAttend(a)}
            >
              {a}
            </button>
          ))}
        </div>
      </section>

      <section className="card q-card">
        <div className="q-title">9. {OTHER.good}</div>
        <textarea
          className="text-box"
          rows={4}
          maxLength={200}
          value={good}
          onChange={(e) => setGood(e.target.value)}
        />
        <div className="hint">200자까지</div>
      </section>

      <section className="card q-card">
        <div className="q-title">10. {OTHER.wish}</div>
        <textarea
          className="text-box"
          rows={4}
          maxLength={200}
          value={wish}
          onChange={(e) => setWish(e.target.value)}
        />
        <div className="hint">200자까지</div>
      </section>

      {error && <div className="error-box">{error}</div>}

      <button type="button" className="btn submit-btn" onClick={submit} disabled={sending}>
        {sending ? '보내는 중…' : '제출하기'}
      </button>
    </div>
  );
}

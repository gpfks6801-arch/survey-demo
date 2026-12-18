import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  addDoc,
  collection,
  onSnapshot,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { auth, db } from './firebase.js';
import { QUESTIONS, AGES, OTHER } from './questions.js';

/* ------------------------------ 작은 도구들 ------------------------------ */

const toMillis = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : 0);
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const f1 = (x) => x.toFixed(1);
const pad2 = (n) => String(n).padStart(2, '0');

function formatDateTime(ms) {
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}`;
}

function safeName(s) {
  return String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    /* 아래 방법으로 다시 시도 */
  }
  try {
    const t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(t);
    return ok;
  } catch (e) {
    return false;
  }
}

function computeStats(rs, capacity) {
  const n = rs.length;
  const perQ = QUESTIONS.map((q) => {
    const vals = rs.map((r) => r[q.id]).filter((v) => typeof v === 'number');
    const dist = [0, 0, 0, 0, 0];
    vals.forEach((v) => {
      if (v >= 1 && v <= 5) dist[v - 1] += 1;
    });
    return {
      ...q,
      avg: mean(vals),
      dist,
      highRate: vals.length ? Math.round((vals.filter((v) => v >= 4).length / vals.length) * 100) : 0,
    };
  });
  const overall = mean(perQ.map((q) => q.avg));
  const rate = capacity > 0 ? Math.round((n / capacity) * 100) : null;
  const byAge = AGES.map((a) => {
    const group = rs.filter((r) => r.age === a);
    return {
      age: a,
      n: group.length,
      avg: mean(group.map((r) => mean(QUESTIONS.map((q) => r[q.id] || 0)))),
    };
  }).filter((x) => x.n > 0);
  return { n, perQ, overall, rate, byAge, firstHigh: perQ[0].highRate };
}

/* ------------------------------ 세로 막대그래프 ------------------------------ */

function BarChart({ items, max, className }) {
  return (
    <div className={'vchart ' + (className || '')}>
      {items.map((it) => {
        const pct = max > 0 ? Math.max(0, Math.min(100, (it.value / max) * 100)) : 0;
        return (
          <div className="vcol" key={it.label}>
            <div className="vplot">
              <div className="vval" style={{ bottom: pct + '%' }}>
                {it.display}
              </div>
              <div className="vbar" style={{ height: pct + '%' }} />
            </div>
            <div className="vlabel">{it.label}</div>
          </div>
        );
      })}
    </div>
  );
}

function CopyButton({ text, label }) {
  const [done, setDone] = useState(false);
  async function click() {
    const ok = await copyText(text);
    if (ok) {
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    }
  }
  return (
    <button type="button" className="btn" onClick={click}>
      {done ? '복사했어요 ✔' : label}
    </button>
  );
}

/* ------------------------------ 로그인 ------------------------------ */

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err) {
      setError('이메일이나 비밀번호가 맞지 않아요.');
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <h1 className="login-title">만족도 조사 관리</h1>
        <p className="login-sub">담당자만 들어올 수 있어요.</p>
        <label className="field">
          <span className="field-name">담당자 이메일</span>
          <input
            type="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </label>
        <label className="field">
          <span className="field-name">비밀번호</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <div className="error-box">{error}</div>}
        <button type="submit" className="btn wide" disabled={busy}>
          로그인
        </button>
      </form>
    </div>
  );
}

/* ------------------------------ 새 회차 만들기 ------------------------------ */

function NewCohortForm({ onSaved, onCancel }) {
  const [org, setOrg] = useState('');
  const [course, setCourse] = useState('정리수납 교육');
  const [round, setRound] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [capacity, setCapacity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const cap = Number(capacity);
      const ref = await addDoc(collection(db, 'cohorts'), {
        org: org.trim(),
        course: course.trim(),
        round: round.trim(),
        start,
        end,
        capacity: capacity !== '' && cap > 0 ? cap : null,
        createdAt: serverTimestamp(),
      });
      onSaved(ref.id);
    } catch (err) {
      setError('저장하지 못했어요. 담당자 이메일로 로그인했는지 확인해 주세요.');
      setBusy(false);
    }
  }

  return (
    <form className="card form-card" onSubmit={save}>
      <label className="field">
        <span className="field-name">기관 이름</span>
        <input
          type="text"
          placeholder="예: 행복나눔복지관"
          value={org}
          onChange={(e) => setOrg(e.target.value)}
        />
      </label>
      <label className="field">
        <span className="field-name">
          과정명 <span className="req">*</span>
        </span>
        <input type="text" value={course} onChange={(e) => setCourse(e.target.value)} required />
      </label>
      <label className="field">
        <span className="field-name">
          회차 <span className="req">*</span>
        </span>
        <input
          type="text"
          placeholder="예: 2026년 3기"
          value={round}
          onChange={(e) => setRound(e.target.value)}
          required
        />
      </label>
      <label className="field">
        <span className="field-name">
          시작일 <span className="req">*</span>
        </span>
        <input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
      </label>
      <label className="field">
        <span className="field-name">
          종료일 <span className="req">*</span>
        </span>
        <input
          type="date"
          min={start || undefined}
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          required
        />
      </label>
      <label className="field">
        <span className="field-name">정원(명)</span>
        <input
          type="number"
          min="1"
          inputMode="numeric"
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
        />
        <span className="hint">응답률 계산에 써요</span>
      </label>
      {error && <div className="error-box">{error}</div>}
      <div className="btn-row">
        <button type="submit" className="btn" disabled={busy}>
          저장
        </button>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          취소
        </button>
      </div>
    </form>
  );
}

/* ------------------------------ ① 링크·QR·카톡 ------------------------------ */

function LinkTab({ cohort, stats }) {
  const link = `${window.location.origin}/?c=${cohort.id}`;
  const org = (cohort.org || '').trim() || '우리 기관';
  const message =
    `[${org}] ${cohort.course} 만족도 조사\n\n` +
    `${cohort.round} 교육에 함께해 주셔서 감사합니다.\n` +
    `더 좋은 교육을 위해 1분만 의견을 들려주세요.\n` +
    `(이름·전화번호는 묻지 않아요)\n\n` +
    `👉 ${link}`;

  const [qr, setQr] = useState('');
  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(link, { width: 480, margin: 2, color: { dark: '#0f3d38', light: '#ffffff' } })
      .then((url) => {
        if (alive) setQr(url);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [link]);

  function downloadQr() {
    if (!qr) return;
    const a = document.createElement('a');
    a.href = qr;
    a.download = `QR_${safeName(cohort.course)}_${safeName(cohort.round)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="link-grid">
      <div className="link-left">
        <div className="card">
          <h3 className="card-title">설문 링크</h3>
          <div className="link-box">{link}</div>
          <CopyButton text={link} label="링크 복사" />
        </div>
        <div className="card">
          <h3 className="card-title">카톡으로 보낼 문구</h3>
          <pre className="msg-box">{message}</pre>
          <CopyButton text={message} label="카톡 문구 복사" />
        </div>
      </div>
      <div className="card qr-card">
        <h3 className="card-title">QR코드 (교육장에 붙이기)</h3>
        {qr && <img className="qr-img" src={qr} alt="설문 QR코드" />}
        <button type="button" className="btn" onClick={downloadQr}>
          QR 그림 내려받기
        </button>
        <p className="qr-count">
          지금까지 응답 {stats.n}명{stats.rate !== null ? ` · 응답률 ${stats.rate}%` : ''}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------ ② 통계 ------------------------------ */

function csvCell(v) {
  let s = String(v === undefined || v === null ? '' : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replace(/"/g, '""') + '"';
}

function downloadCsv(cohort, rs) {
  const header = [
    '응답일시',
    ...QUESTIONS.map((q) => q.short),
    '연령대',
    '참여 정도',
    '좋았던 점',
    '바라는 점',
  ];
  const rows = rs.map((r) => [
    formatDateTime(toMillis(r.createdAt)),
    ...QUESTIONS.map((q) => r[q.id]),
    r.age,
    r.attend,
    r.good,
    r.wish,
  ]);
  const text = [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName(cohort.course)}_${safeName(cohort.round)}_응답.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function StatsTab({ cohort, rs, stats }) {
  return (
    <div>
      <div className="stat-grid">
        <div className="card stat-card">
          <div className="stat-label">응답 수</div>
          <div className="stat-value">{stats.n}명</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">응답률</div>
          <div className="stat-value">{stats.rate !== null ? `${stats.rate}%` : '-'}</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">전체 만족도 평균</div>
          <div className="stat-value">{f1(stats.overall)}점</div>
          <div className="stat-sub">5점 만점</div>
        </div>
        <div className="card stat-card">
          <div className="stat-label">{QUESTIONS[0].short} 만족(4~5점)</div>
          <div className="stat-value">{stats.firstHigh}%</div>
        </div>
      </div>

      <div className="card">
        <h3 className="card-title">문항별 평균 (5점 만점)</h3>
        <BarChart
          max={5}
          items={stats.perQ.map((q) => ({ label: q.short, value: q.avg, display: f1(q.avg) }))}
        />
      </div>

      <div className="mini-grid">
        {stats.perQ.map((q) => (
          <div className="card" key={q.id}>
            <h3 className="card-title">
              {q.short} 평균 {f1(q.avg)}
            </h3>
            <BarChart
              className="small"
              max={Math.max(1, ...q.dist)}
              items={q.dist.map((c, i) => ({ label: `${i + 1}점`, value: c, display: `${c}명` }))}
            />
          </div>
        ))}
      </div>

      <div className="card">
        <h3 className="card-title">연령대별 평균</h3>
        <BarChart
          max={5}
          items={stats.byAge.map((a) => ({
            label: `${a.age} (${a.n}명)`,
            value: a.avg,
            display: f1(a.avg),
          }))}
        />
      </div>

      <button type="button" className="btn" onClick={() => downloadCsv(cohort, rs)}>
        엑셀(CSV) 내려받기
      </button>
    </div>
  );
}

/* ------------------------------ ③ 주관식 ------------------------------ */

function OpenTab({ rs }) {
  const newest = [...rs].reverse();
  const goods = newest.map((r) => r.good).filter((t) => t && t.trim());
  const wishes = newest.map((r) => r.wish).filter((t) => t && t.trim());
  const block = (title, list) => (
    <div className="card">
      <h3 className="card-title">{title}</h3>
      {list.length === 0 ? (
        <p className="muted">쓴 글이 없어요.</p>
      ) : (
        <ul className="open-list">
          {list.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  );
  return (
    <div className="open-grid">
      {block('좋았던 점', goods)}
      {block('바라는 점', wishes)}
    </div>
  );
}

/* ------------------------------ ④ 결과보고서 ------------------------------ */

function ReportTab({ cohort, rs, stats, note1, setNote1, note2, setNote2 }) {
  const org = (cohort.org || '').trim() || '우리 기관';
  const cap = Number(cohort.capacity) > 0 ? Number(cohort.capacity) : 0;
  const newest = [...rs].reverse();
  const goods = newest.map((r) => r.good).filter((t) => t && t.trim()).slice(0, 4);
  const wishes = newest.map((r) => r.wish).filter((t) => t && t.trim()).slice(0, 4);
  const today = new Date();
  const todayText = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;
  const countText =
    cap > 0 ? `${stats.n}명 (정원 ${cap}명 · 응답률 ${stats.rate}%)` : `${stats.n}명`;

  return (
    <div>
      <div className="report-note no-print">
        <span>
          아래 두 칸에 의견을 쓰고 인쇄를 누른 뒤, 프린터를 PDF로 저장으로 고르면 보고서 파일이
          만들어져요.
        </span>
        <button type="button" className="btn" onClick={() => window.print()}>
          인쇄 / PDF 저장
        </button>
      </div>

      <div className="paper">
        <h2 className="paper-title">{cohort.course} 만족도 조사 결과보고</h2>

        <table className="paper-table info">
          <tbody>
            <tr>
              <th>사업명</th>
              <td>
                {cohort.course} ({cohort.round})
              </td>
            </tr>
            <tr>
              <th>기관</th>
              <td>{org}</td>
            </tr>
            <tr>
              <th>교육 기간</th>
              <td>
                {cohort.start} ~ {cohort.end}
              </td>
            </tr>
            <tr>
              <th>조사 방법</th>
              <td>온라인 설문(카카오톡 링크), 익명</td>
            </tr>
            <tr>
              <th>응답 수</th>
              <td>{countText}</td>
            </tr>
            <tr>
              <th>전체 만족도</th>
              <td>{f1(stats.overall)}점 / 5점</td>
            </tr>
          </tbody>
        </table>

        <h3 className="paper-h">1. 문항별 결과</h3>
        <div className="paper-cols">
          <table className="paper-table">
            <thead>
              <tr>
                <th>문항</th>
                <th>평균</th>
                <th>4~5점 비율</th>
              </tr>
            </thead>
            <tbody>
              {stats.perQ.map((q, i) => (
                <tr key={q.id}>
                  <td>
                    {i + 1}. {q.text}
                  </td>
                  <td className="num">{f1(q.avg)}</td>
                  <td className="num">{q.highRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <BarChart
            className="report-chart"
            max={5}
            items={stats.perQ.map((q) => ({ label: q.short, value: q.avg, display: f1(q.avg) }))}
          />
        </div>

        <h3 className="paper-h">2. 이용자 의견</h3>
        <div className="paper-cols two">
          <div>
            <div className="paper-sub">좋았던 점</div>
            <ul className="paper-list">
              {goods.length === 0 ? <li>-</li> : goods.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          </div>
          <div>
            <div className="paper-sub">바라는 점</div>
            <ul className="paper-list">
              {wishes.length === 0 ? <li>-</li> : wishes.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          </div>
        </div>

        <h3 className="paper-h">3. 담당자 의견</h3>
        <textarea
          className="paper-box"
          rows={3}
          placeholder="결과를 보고 느낀 점을 써 주세요."
          value={note1}
          onChange={(e) => setNote1(e.target.value)}
        />

        <h3 className="paper-h">4. 개선 계획</h3>
        <textarea
          className="paper-box"
          rows={3}
          placeholder="다음 회차에 바꿀 점을 써 주세요."
          value={note2}
          onChange={(e) => setNote2(e.target.value)}
        />

        <div className="paper-foot">
          작성일 {todayText} · 담당자 ____________ (인)
        </div>
      </div>
    </div>
  );
}

/* ------------------------------ 회차 상세 ------------------------------ */

const TABS = ['① 링크·QR·카톡', '② 통계', '③ 주관식', '④ 결과보고서'];

function CohortDetail({ cohort }) {
  const [tab, setTab] = useState(0);
  const [rs, setRs] = useState([]);
  const [loadError, setLoadError] = useState(false);
  const [note1, setNote1] = useState('');
  const [note2, setNote2] = useState('');

  useEffect(() => {
    setLoadError(false);
    const q = query(collection(db, 'responses'), where('cohortId', '==', cohort.id));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data({ serverTimestamps: 'estimate' }),
        }));
        list.sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
        setRs(list);
      },
      () => setLoadError(true)
    );
  }, [cohort.id]);

  const capacity = Number(cohort.capacity) > 0 ? Number(cohort.capacity) : 0;
  const stats = computeStats(rs, capacity);
  const empty = rs.length === 0;

  let body;
  if (tab === 0) {
    body = <LinkTab cohort={cohort} stats={stats} />;
  } else if (empty) {
    body = (
      <div className="card">
        <p className="empty-text">아직 응답이 없어요. ① 탭에서 링크를 카톡으로 보내 보세요.</p>
      </div>
    );
  } else if (tab === 1) {
    body = <StatsTab cohort={cohort} rs={rs} stats={stats} />;
  } else if (tab === 2) {
    body = <OpenTab rs={rs} />;
  } else {
    body = (
      <ReportTab
        cohort={cohort}
        rs={rs}
        stats={stats}
        note1={note1}
        setNote1={setNote1}
        note2={note2}
        setNote2={setNote2}
      />
    );
  }

  return (
    <div className="detail">
      <div className="detail-head no-print">
        {cohort.course} {cohort.round} · {cohort.start} ~ {cohort.end}
      </div>
      <div className="tabs no-print">
        {TABS.map((t, i) => (
          <button
            type="button"
            key={t}
            className={'tab' + (tab === i ? ' on' : '')}
            onClick={() => setTab(i)}
          >
            {t}
          </button>
        ))}
      </div>
      {loadError && (
        <div className="error-box no-print">
          응답을 불러오지 못했어요. 담당자 이메일로 로그인했는지 확인해 주세요.
        </div>
      )}
      {body}
    </div>
  );
}

/* ------------------------------ 로그인 뒤 화면 ------------------------------ */

function Console({ user }) {
  const [cohorts, setCohorts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    return onSnapshot(
      collection(db, 'cohorts'),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...d.data({ serverTimestamps: 'estimate' }),
        }));
        list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
        setCohorts(list);
      },
      () => {}
    );
  }, []);

  const current = cohorts.find((c) => c.id === (selectedId || (cohorts[0] && cohorts[0].id)));

  return (
    <div className="admin">
      <div className="topbar no-print">
        <div className="topbar-title">정리수납 만족도 조사 관리</div>
        <div className="topbar-right">
          <span className="topbar-email">{user.email}</span>
          <button type="button" className="btn-light" onClick={() => signOut(auth)}>
            로그아웃
          </button>
        </div>
      </div>

      <div className="layout">
        <aside className="sidebar no-print">
          <button
            type="button"
            className="btn wide"
            onClick={() => {
              setCreating(true);
            }}
          >
            + 새 회차 만들기
          </button>
          {cohorts.map((c) => (
            <button
              type="button"
              key={c.id}
              className={'cohort-card' + (!creating && current && current.id === c.id ? ' on' : '')}
              onClick={() => {
                setSelectedId(c.id);
                setCreating(false);
              }}
            >
              <span className="cohort-course">{c.course}</span>
              <span className="cohort-sub">
                {c.round} · {c.start}
              </span>
            </button>
          ))}
        </aside>

        <main className="main">
          {creating ? (
            <NewCohortForm
              onSaved={(id) => {
                setSelectedId(id);
                setCreating(false);
              }}
              onCancel={() => setCreating(false)}
            />
          ) : current ? (
            <CohortDetail key={current.id} cohort={current} />
          ) : (
            <div className="card no-print">
              <p className="empty-text">왼쪽에서 [+ 새 회차 만들기]를 눌러 주세요.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

/* ------------------------------ 맨 바깥 ------------------------------ */

export default function Admin() {
  const [user, setUser] = useState(undefined);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u || null)), []);

  if (user === undefined) return <p className="loading">불러오는 중…</p>;
  if (!user) return <Login />;
  return <Console user={user} />;
}

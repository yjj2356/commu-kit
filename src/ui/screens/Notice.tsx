import { useState } from 'react';
import { LIMITS } from '../../api/rules';
import type { Notice } from '../../types';
import { dateTime, firstLine, when } from '../format';
import { useApp, useLive } from '../store';
import { Empty, Rich } from '../components/common';
import { Back, Frame, useGo } from '../components/layout';

function NoticeForm({ initial, onDone, onCancel }: { initial?: Notice; onDone: () => void; onCancel?: () => void }) {
  const { backend, run } = useApp();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [text, setText] = useState(initial?.text ?? '');
  const [pinned, setPinned] = useState(initial?.pinned ?? false);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    const r = initial
      ? await run(() => backend.updateNotice(initial.id, { title: title.trim(), text, pinned }), { ok: '공지를 고쳤습니다', bump: ['notices'] })
      : await run(() => backend.createNotice({ title: title.trim(), text, pinned }), { ok: '공지를 올렸습니다', bump: ['notices'] });
    setBusy(false);
    if (r) {
      if (!initial) {
        setTitle('');
        setText('');
        setPinned(false);
      }
      onDone();
    }
  };
  return (
    <div className="form ntf">
      <input className="in" maxLength={LIMITS.noticeTitle} placeholder={`공지 제목 (최대 ${LIMITS.noticeTitle}자)`} value={title} onChange={(e) => setTitle(e.target.value)} />
      <textarea className="in" rows={initial ? 8 : 3} placeholder="공지 내용" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="mini" style={{ alignItems: 'center' }}>
        <label className="chk">
          <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
          맨 위에 고정
        </label>
        <span className="sp" />
        {onCancel ? (
          <button className="btn ghost" onClick={onCancel}>
            취소
          </button>
        ) : null}
        <button className="btn" onClick={submit} disabled={!title.trim() || busy}>
          {initial ? '저장' : '공지 올리기'}
        </button>
      </div>
    </div>
  );
}

export function NoticeScreen() {
  const { backend, nav, go, staff, run, confirm } = useApp();
  const to = useGo();
  const list = useLive(() => backend.listNotices(), ['notices'], []);
  const [editing, setEditing] = useState(false);
  const cur = nav.nt ? list.data?.find((n) => n.id === nav.nt) : null;

  if (nav.nt) {
    return (
      <Frame>
        <Back title="공지" onBack={() => { setEditing(false); go({ nt: null }); }} />
        <div className="scroll">
          {!cur ? (
            list.data ? <Empty title="지워졌거나 찾을 수 없는 공지입니다" /> : <Empty>불러오는 중…</Empty>
          ) : editing ? (
            <NoticeForm initial={cur} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />
          ) : (
            <article className="ntc">
              <h3>
                {cur.pinned ? <span className="tag inv" style={{ marginRight: 6, verticalAlign: 3 }}>고정</span> : null}
                {cur.title}
              </h3>
              <span className="time">
                {dateTime(cur.createdAt)} · 운영자{Date.parse(cur.updatedAt) - Date.parse(cur.createdAt) > 1000 ? ' · 수정됨' : ''}
              </span>
              <div className="txt">
                <Rich text={cur.text} />
              </div>
              {staff ? (
                <div className="mini" style={{ marginTop: 20 }}>
                  <button className="btn ghost" onClick={() => setEditing(true)}>
                    수정
                  </button>
                  <button className="btn ghost" onClick={() => run(() => backend.updateNotice(cur.id, { pinned: !cur.pinned }), { ok: cur.pinned ? '고정을 풀었습니다' : '맨 위에 고정했습니다', bump: ['notices'] })}>
                    {cur.pinned ? '고정 풀기' : '고정'}
                  </button>
                  <button
                    className="btn ghost danger"
                    onClick={() =>
                      confirm({
                        title: '공지 지우기',
                        text: `‘${cur.title}’ 공지를 지웁니다. 되돌릴 수 없습니다.`,
                        ok: '지우기',
                        danger: true,
                        onOk: async () => {
                          const ok = await run(() => backend.deleteNotice(cur.id).then(() => true), { ok: '공지를 지웠습니다', bump: ['notices'] });
                          if (ok) go({ nt: null });
                        },
                      })
                    }
                  >
                    삭제
                  </button>
                </div>
              ) : null}
            </article>
          )}
        </div>
      </Frame>
    );
  }

  return (
    <Frame>
      <Back title="공지" onBack={() => to('main')} />
      <div className="scroll">
        {staff ? <NoticeForm onDone={() => {}} /> : null}
        {list.data === null ? (
          list.error ? <Empty title="공지를 불러오지 못했습니다">{list.error}</Empty> : <Empty>불러오는 중…</Empty>
        ) : list.data.length === 0 ? (
          <Empty title="아직 공지가 없습니다">{staff ? '위에서 첫 공지를 올려 보세요.' : '운영자가 공지를 올리면 여기에 보입니다.'}</Empty>
        ) : (
          list.data.map((n) => (
            <button key={n.id} className="item nt" onClick={() => go({ nt: n.id })}>
              <span>
                <span className="it-h">
                  {n.pinned ? <span className="tag inv">고정</span> : null}
                  {n.title}
                </span>
                <span className="it-l">{firstLine(n.text)}</span>
              </span>
              <span className="it-r">{when(n.createdAt)}</span>
            </button>
          ))
        )}
      </div>
    </Frame>
  );
}

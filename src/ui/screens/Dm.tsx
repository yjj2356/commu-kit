import { useEffect, useRef, useState } from 'react';
import { isStaffRole, LIMITS } from '../../api/rules';
import type { DmMessage, Profile } from '../../types';
import { Icon } from '../icons';
import { firstLine, when } from '../format';
import { useApp, useLive, type Draft } from '../store';
import { Av, Empty, GmPic, Images } from '../components/common';
import { Back, Frame, SaveTool, useGo } from '../components/layout';
import { Thumbs, useDraft, useImageUpload } from '../components/post';

/** 오너 대화 · 조사 채팅에서 같이 쓰는 한 줄 작성란 (Enter 전송 · Shift+Enter 줄바꿈) */
export function ChatBar({
  draftKey,
  placeholder,
  folder,
  onSend,
  disabled,
}: {
  draftKey: string;
  placeholder: string;
  folder: 'dm' | 'investigations';
  onSend: (d: Draft) => Promise<boolean>;
  disabled?: boolean;
}) {
  const [d, update, clear] = useDraft(draftKey);
  const { pick, busy } = useImageUpload(d, update, folder);
  const [sending, setSending] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const send = async () => {
    if ((!d.text.trim() && !d.images.length) || sending || disabled) return;
    setSending(true);
    const ok = await onSend(d);
    setSending(false);
    if (ok) {
      clear();
      ref.current?.focus();
    }
  };
  return (
    <div className="comp bottom chatbar">
      <div>
        <Thumbs images={d.images} onRemove={(i) => update({ images: d.images.filter((_, j) => j !== i) })} />
        <div className="crow">
          <button className="tool" onClick={pick} disabled={busy || disabled} title="이미지 첨부 (최대 4장)" aria-label="이미지 첨부">
            <Icon n="img" />
          </button>
          <textarea
            ref={ref}
            rows={1}
            placeholder={busy ? '이미지 올리는 중…' : placeholder}
            value={d.text}
            maxLength={LIMITS.dmText}
            disabled={disabled}
            onChange={(e) => update({ text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
          />
          <button className="btn" onClick={send} disabled={sending || disabled || (!d.text.trim() && !d.images.length)}>
            보내기
          </button>
        </div>
      </div>
    </div>
  );
}

export function DmScreen() {
  const { nav } = useApp();
  return <Frame>{nav.dm ? <DmRoomView roomId={nav.dm} /> : <DmList />}</Frame>;
}

function DmList() {
  const { g, staff, me, backend, run, go, ownerMap } = useApp();
  const to = useGo();
  const staffList = g.owners.filter((o) => isStaffRole(o.role) && o.id !== me.id);
  const ask = async (p: Profile) => {
    const room = await run(() => backend.openDirectDm(p.id), { bump: ['dm'] });
    if (room) go({ dm: room.id });
  };
  return (
    <>
      <Back title="오너 대화" onBack={() => to('main')} />
      <div className="scroll">
        <div className="listhead">캐릭터가 아니라 오너끼리 나누는 이야기 · 타임라인에는 남지 않습니다</div>
        {g.dms.length === 0 ? <Empty title="아직 대화방이 없습니다">캐릭터 목록에서 상대를 누른 뒤 ‘오너에게 메시지’로 시작할 수 있습니다.</Empty> : null}
        {g.dms.map((r) => {
          const l = r.lastMessage;
          const sender = l?.senderUserId ? ownerMap.get(l.senderUserId) : null;
          const oc = r.otherUser ? g.chars.find((c) => c.ownerUserId === r.otherUser!.id && c.kind === 'pc' && c.status === 'approved') : null;
          return (
            <button key={r.room.id} className={`item ${r.unreadCount ? 'new' : ''}`} onClick={() => go({ dm: r.room.id })}>
              <i className="dot" />
              {r.room.isAllRoom ? (
                <span className="av">
                  <GmPic icon="users" />
                </span>
              ) : (
                <Av char={oc} gm={!oc} />
              )}
              <span>
                <span className="it-h">{r.title}</span>
                <span className="it-t">
                  {l ? `${r.room.isAllRoom ? `${sender?.nickname ?? '알 수 없음'}: ` : ''}${firstLine(l.text) || (l.images.length ? `이미지 ${l.images.length}장` : '')}` : '아직 나눈 이야기가 없습니다'}
                </span>
              </span>
              <span className="it-r">
                <span>{l ? when(l.createdAt) : ''}</span>
                {r.unreadCount ? <span className="n">{r.unreadCount}</span> : null}
              </span>
            </button>
          );
        })}
        {!staff && staffList.length ? (
          <div className="sess">
            <div className="phd">
              <b className="who">운영자에게 문의</b>
            </div>
            <p className="ameta">등록 · 설정 · 진행에 관해 운영진과 1:1로 이야기합니다.</p>
            <div className="mini">
              {staffList.map((p) => (
                <button key={p.id} className="btn ghost" onClick={() => ask(p)}>
                  {p.nickname} · {p.role === 'owner' ? '대표 운영자' : '운영자'}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="listhead" style={{ border: 0 }}>
          새 대화는 캐릭터 목록에서 상대를 누른 뒤 ‘오너에게 메시지’
        </div>
      </div>
    </>
  );
}

function DmRoomView({ roomId }: { roomId: string }) {
  const { backend, go, g, me, ownerMap, run, bump } = useApp();
  const msgs = useLive(() => backend.listDmMessages(roomId), ['dm'], [roomId]);
  const summary = g.dms.find((r) => r.room.id === roomId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const n = msgs.data?.length ?? 0;
  useEffect(() => {
    if (!msgs.data) return;
    backend
      .markDmRead(roomId)
      .then(() => bump('reads'))
      .catch(() => {});
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [n, roomId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pcOf = (userId: string | null) => (userId ? g.chars.find((c) => c.ownerUserId === userId && c.kind === 'pc' && c.status === 'approved') ?? null : null);
  const roleLabel = (userId: string | null) => {
    const p = userId ? ownerMap.get(userId) : null;
    if (!p) return '';
    if (isStaffRole(p.role)) return p.role === 'owner' ? '대표 운영자' : '운영자';
    const c = pcOf(userId);
    return c ? `${c.name} 오너` : '오너';
  };
  const msg = (m: DmMessage) => {
    if (m.senderUserId === me.id)
      return (
        <div className="msg me" key={m.id}>
          {m.text ? <span className="bub">{m.text}</span> : null}
          <Images images={m.images} />
          <div className="time">{when(m.createdAt)}</div>
        </div>
      );
    const p = m.senderUserId ? ownerMap.get(m.senderUserId) : null;
    const c = pcOf(m.senderUserId);
    const staffSender = p ? isStaffRole(p.role) : false;
    return (
      <div className="msg" key={m.id}>
        <Av char={staffSender ? null : c} gm={staffSender || !c} />
        <div>
          <b>{p?.nickname ?? '떠난 오너'}</b> <span className="time">
            {roleLabel(m.senderUserId)} · {when(m.createdAt)}
          </span>
          <br />
          {m.text ? <span className="bub">{m.text}</span> : null}
          <Images images={m.images} />
        </div>
      </div>
    );
  };
  return (
    <>
      <Back title={summary?.title ?? '대화'} small="오너 대화" onBack={() => go({ dm: null })} extra={<SaveTool scope="dm" id={roomId} />} />
      <div className="scroll" ref={scrollRef}>
        <div className="chat">
          {msgs.data === null ? (
            msgs.error ? <div className="daysep">{msgs.error}</div> : <div className="daysep">불러오는 중…</div>
          ) : msgs.data.length ? (
            msgs.data.map(msg)
          ) : (
            <div className="daysep">첫 메시지를 보내 보세요</div>
          )}
        </div>
      </div>
      <ChatBar
        draftKey={`dm:${roomId}`}
        placeholder="메시지 보내기"
        folder="dm"
        onSend={async (d) => !!(await run(() => backend.sendDmMessage(roomId, { text: d.text, images: d.images }), { bump: ['dm'] }))}
      />
    </>
  );
}

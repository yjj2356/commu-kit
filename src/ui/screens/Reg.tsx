import { useState, type KeyboardEvent } from 'react';
import { LIMITS } from '../../api/rules';
import type { Character, CharacterImage, CharacterInput } from '../../types';
import { Icon } from '../icons';
import { addKeyword } from '../format';
import { useApp, type RegTarget } from '../store';
import { Av, ProfileCard } from '../components/common';
import { ArtModal, DEFAULT_CROP, useArtUpload } from '../components/ArtModal';
import { Back, Frame } from '../components/layout';

type Form = Required<Omit<CharacterInput, 'image'>> & { image: CharacterImage | null };

const blank = (): Form => ({ name: '', aff: '', age: '', sex: '', height: '', customValues: {}, keys: [], quote: '', image: null });
const fromChar = (c: Character): Form => ({
  name: c.name,
  aff: c.aff,
  age: c.age,
  sex: c.sex,
  height: c.height,
  customValues: { ...c.customValues },
  keys: [...c.keys],
  quote: c.quote,
  image: c.image ? { ...c.image, card: { ...c.image.card }, face: { ...c.image.face } } : null,
});

export function RegScreen({ target }: { target: RegTarget }) {
  const { session, charMap, community, backend, run, go, nav, refreshSession, bump } = useApp();
  const existing =
    target.kind === 'pc-edit' ? session.characters.find((c) => c.id === target.charId) ?? charMap.get(target.charId) : target.kind === 'npc-edit' ? charMap.get(target.charId) : undefined;
  const [D, setD] = useState<Form>(() => (existing ? fromChar(existing) : blank()));
  const [kw, setKw] = useState('');
  const [art, setArt] = useState(false);
  const [saving, setSaving] = useState(false);
  const { upload, busy } = useArtUpload();
  const npc = target.kind === 'npc-new' || target.kind === 'npc-edit';
  const isNew = target.kind === 'pc-new' || target.kind === 'npc-new';
  const rejected = existing?.status === 'rejected';
  const set = (p: Partial<Form>) => setD((d) => ({ ...d, ...p }));
  const customs = community.profileFields.filter((f) => f.custom && f.enabled).sort((a, b) => a.order - b.order);
  const sexCustom = D.sex && D.sex !== '여' && D.sex !== '남';

  const close = () => {
    if (nav.regBack === 'admin') go({ screen: 'admin', atab: 'npc', reg: null });
    else go({ screen: nav.regBack, reg: null });
  };

  const save = async () => {
    if (!D.name.trim() || saving) return;
    setSaving(true);
    const input: CharacterInput = { ...D, name: D.name.trim(), keys: D.keys };
    let ok: unknown;
    if (target.kind === 'pc-new') ok = await run(() => backend.applyCharacter(input), { ok: '등록 신청했습니다. 운영자가 확인하면 활동할 수 있습니다.', bump: ['characters'] });
    else if (target.kind === 'pc-edit')
      ok = await run(() => backend.updateCharacter(target.charId, input), { ok: rejected ? '다시 신청했습니다. 승인을 기다려 주세요.' : '프로필을 저장했습니다', bump: ['characters'] });
    else if (target.kind === 'npc-new') ok = await run(() => backend.createNpc(input), { ok: 'NPC를 추가했습니다', bump: ['characters'] });
    else ok = await run(() => backend.updateNpc(target.charId, input), { ok: 'NPC를 저장했습니다', bump: ['characters'] });
    setSaving(false);
    if (ok) {
      if (!npc) await refreshSession();
      bump('characters');
      close();
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      set({ keys: addKeyword(D.keys, kw, LIMITS.keyCount, LIMITS.keyLength) });
      setKw('');
    } else if (e.key === 'Backspace' && !kw && D.keys.length) {
      set({ keys: D.keys.slice(0, -1) });
    }
  };

  const preview = { ...D, kind: npc ? ('npc' as const) : ('pc' as const) };
  const label = npc ? 'NPC' : '내 캐릭터';
  const title = npc ? (isNew ? 'NPC 추가' : 'NPC 수정') : isNew ? '캐릭터 등록' : '프로필 수정';
  const foot = npc ? 'NPC는 운영자만 말하게 할 수 있습니다.' : isNew ? '신청하면 운영자가 확인한 뒤 활동할 수 있습니다.' : rejected ? '돌려보낸 신청입니다. 저장하면 다시 승인 대기로 올라갑니다.' : existing?.status === 'pending' ? '승인 대기 중입니다. 고친 내용은 바로 신청서에 반영됩니다.' : '저장하면 바로 반영됩니다.';
  const okLabel = npc ? (isNew ? '추가' : '저장') : isNew ? '등록 신청' : rejected ? '다시 신청' : '저장';

  return (
    <Frame left={<ProfileCard char={preview} label={label} />}>
      <Back title={title} onBack={close} />
      <div className="scroll">
        <div className="form">
          <div className="prev">
            <ProfileCard char={preview} label={label} />
          </div>
          <p className="lead">왼쪽 카드가 다른 사람에게 보이는 모습입니다. 입력하는 대로 바뀝니다.</p>
          <div className="fld">
            <label>
              그림<small>카드와 글 옆 두상에 같이 쓰입니다</small>
            </label>
            <div className="artrow">
              <Av char={{ ...preview, id: 'preview' } as Character} />
              <button
                className="btn ghost"
                disabled={busy}
                onClick={async () => {
                  const src = await upload();
                  if (src) {
                    set({ image: { src, ...DEFAULT_CROP } });
                    setArt(true);
                  }
                }}
              >
                {busy ? '올리는 중…' : D.image ? '다른 그림 올리기' : '그림 올리기'}
              </button>
              {D.image ? (
                <button className="tool" onClick={() => setArt(true)}>
                  위치 · 확대 맞추기
                </button>
              ) : null}
            </div>
          </div>
          <div className="fld">
            <label>
              이름<em>{[...D.name].length} / 12</em>
            </label>
            <input className="in" maxLength={LIMITS.charName} value={D.name} placeholder="캐릭터 이름" onChange={(e) => set({ name: e.target.value })} />
          </div>
          {community.profileShow.aff ? (
            <div className="fld">
              <label>
                소속<small>선택</small>
              </label>
              <input className="in" maxLength={LIMITS.charAff} value={D.aff} placeholder="예) 2학년 3반" onChange={(e) => set({ aff: e.target.value })} />
            </div>
          ) : null}
          <div className="tri">
            <div className="fld">
              <label>나이</label>
              <div className="unit">
                <input className="in" inputMode="numeric" maxLength={LIMITS.charAge} value={D.age} onChange={(e) => set({ age: e.target.value })} />
                <span>세</span>
              </div>
            </div>
            <div className="fld">
              <label>성별</label>
              <div className="sexrow">
                <button className={`pickb ${D.sex === '여' ? 'on' : ''}`} onClick={() => set({ sex: D.sex === '여' ? '' : '여' })}>
                  여
                </button>
                <button className={`pickb ${D.sex === '남' ? 'on' : ''}`} onClick={() => set({ sex: D.sex === '남' ? '' : '남' })}>
                  남
                </button>
                <input className="in" maxLength={LIMITS.charSex} value={sexCustom ? D.sex : ''} placeholder="직접 입력" onChange={(e) => set({ sex: e.target.value })} />
              </div>
            </div>
            <div className="fld">
              <label>키</label>
              <div className="unit">
                <input className="in" inputMode="numeric" maxLength={LIMITS.charHeight} value={D.height} onChange={(e) => set({ height: e.target.value })} />
                <span>cm</span>
              </div>
            </div>
          </div>
          {customs.map((f) => (
            <div className="fld" key={f.key}>
              <label>
                {f.label}
                {f.unit ? <small>단위 {f.unit}</small> : null}
              </label>
              <input
                className="in"
                maxLength={LIMITS.customValue}
                value={D.customValues[f.key] ?? ''}
                onChange={(e) => set({ customValues: { ...D.customValues, [f.key]: e.target.value } })}
              />
            </div>
          ))}
          {community.profileShow.keys ? (
            <div className="fld">
              <label>
                성격 키워드<small>Enter 또는 쉼표로 추가</small>
                <em>{D.keys.length} / 3</em>
              </label>
              <div className="chips">
                {D.keys.map((x, i) => (
                  <span className="chip" key={x + i}>
                    {x}
                    <button onClick={() => set({ keys: D.keys.filter((_, j) => j !== i) })} aria-label={`${x} 빼기`}>
                      <Icon n="x" />
                    </button>
                  </span>
                ))}
                {D.keys.length < LIMITS.keyCount ? (
                  <input
                    className="kw"
                    maxLength={LIMITS.keyLength}
                    value={kw}
                    placeholder={D.keys.length ? '' : '예) 신중함'}
                    onChange={(e) => setKw(e.target.value.replace(/,/g, ''))}
                    onKeyDown={onKey}
                    onBlur={() => {
                      if (kw.trim()) {
                        set({ keys: addKeyword(D.keys, kw) });
                        setKw('');
                      }
                    }}
                  />
                ) : null}
              </div>
            </div>
          ) : null}
          {community.profileShow.quote ? (
            <div className="fld">
              <label>
                한마디<em>{[...D.quote].length} / 40</em>
              </label>
              <input className="in" maxLength={LIMITS.quote} value={D.quote} placeholder="캐릭터를 한 줄로 보여 주는 대사" onChange={(e) => set({ quote: e.target.value })} />
            </div>
          ) : null}
        </div>
      </div>
      <div className="foot">
        <small>{foot}</small>
        <button className="btn ghost" onClick={close}>
          취소
        </button>
        <button className="btn save" onClick={save} disabled={!D.name.trim() || saving}>
          {saving ? '저장 중…' : okLabel}
        </button>
      </div>
      {art ? <ArtModal image={D.image} name={D.name} onChange={(img) => set({ image: img })} onClose={() => setArt(false)} /> : null}
    </Frame>
  );
}

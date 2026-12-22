import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import type { Character, CharacterImage, Crop, PostLink, ProfileField, ProfileShow } from '../../types';
import { Icon } from '../icons';
import { enabledFields, factParts, fieldValue, linkDomain, shouldFold, splitMentions } from '../format';
import { useApp } from '../store';

/* ---------- 그림: 한 장을 카드·두상 두 군데에 맞춰 씀 ---------- */

export const cropStyle = (src: string, f: Crop): CSSProperties => ({
  backgroundImage: `url("${src.replace(/"/g, '%22')}")`,
  backgroundPosition: `${f.x}% ${f.y}%`,
  transformOrigin: `${f.x}% ${f.y}%`,
  transform: `scale(${f.z})`,
});

export function Pic({ image, name, kind }: { image: CharacterImage | null | undefined; name: string; kind: 'card' | 'face' }) {
  if (!image) return <span className="pic none">{[...(name || '?')][0]}</span>;
  return (
    <span className="pic">
      <i style={cropStyle(image.src, image[kind])} />
    </span>
  );
}

export function GmPic({ icon = 'pen' }: { icon?: 'pen' | 'users' }) {
  return (
    <span className="pic gm">
      <Icon n={icon} />
    </span>
  );
}

/** 원형 두상. charId 가 없으면 운영자(진행) 아이콘 */
export function Av({ char, onPick, gm, style }: { char?: Character | null; onPick?: () => void; gm?: boolean; style?: CSSProperties }) {
  return (
    <span className="av" style={style} onClick={onPick} data-act={onPick ? 'who' : undefined}>
      {gm || !char ? <GmPic /> : <Pic image={char.image} name={char.name} kind="face" />}
    </span>
  );
}

/* ---------- 프로필 카드 ---------- */

export function ProfileCard({
  char,
  label,
  onArt,
  onEdit,
  extra,
  fields,
  show: showOverride,
}: {
  char: Pick<Character, 'name' | 'aff' | 'age' | 'sex' | 'height' | 'customValues' | 'keys' | 'quote' | 'image' | 'kind'>;
  label: string;
  onArt?: () => void;
  onEdit?: () => void;
  extra?: ReactNode;
  fields?: ProfileField[];
  show?: ProfileShow;
}) {
  const { community } = useApp();
  const fs = enabledFields(fields ?? community.profileFields);
  const show = showOverride ?? community.profileShow;
  return (
    <article className="card">
      <div className="art">
        <Pic image={char.image} name={char.name || '?'} kind="card" />
        {onArt ? (
          <button className="edit" onClick={onArt}>
            <Icon n="pen" />
            그림 편집
          </button>
        ) : null}
      </div>
      <div className="info">
        <small className="lab">{label}</small>
        <h3 className={char.name ? '' : 'ph'}>{char.name || '이름'}</h3>
        {show.aff ? <p className="aff">{char.aff}</p> : null}
      </div>
      {fs.length ? (
        <dl className="facts" style={{ gridTemplateColumns: `repeat(${Math.min(fs.length, 3)},1fr)` }}>
          {fs.map((f) => {
            const p = factParts(fieldValue(char, f.key), f.unit);
            return (
              <div key={f.key}>
                <dt>{f.label}</dt>
                <dd>
                  {p.value}
                  {p.unit ? <u>{p.unit}</u> : null}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
      {show.keys ? (
        <p className="keys">
          {char.keys.map((k, i) => (
            <span key={k + i}>
              {i ? <i>/</i> : null}
              {k}
            </span>
          ))}
        </p>
      ) : null}
      {show.quote ? <p className={`quote ${char.quote ? '' : 'ph'}`}>“{char.quote || '한마디'}”</p> : <div style={{ height: 14 }} />}
      {extra}
      {onEdit ? (
        <button className="cardbtn" onClick={onEdit}>
          프로필 수정
        </button>
      ) : null}
    </article>
  );
}

export function GmCard() {
  return (
    <article className="card">
      <div className="art gm">
        <Icon n="pen" />
      </div>
      <div className="info">
        <small className="lab">운영자</small>
        <h3>진행</h3>
        <p className="aff pad">지문 · NPC 대사 · 공지를 올립니다</p>
      </div>
    </article>
  );
}

/* ---------- 본문 · 이미지 · 링크 ---------- */

export function Rich({ text }: { text: string }) {
  return (
    <>
      {splitMentions(text).map((p, i) =>
        p.at ? (
          <span key={i} className="at">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

export function FoldText({ text, className = '' }: { text: string; className?: string }) {
  const { me } = useApp();
  const [open, setOpen] = useState(false);
  const long = shouldFold(text, me.prefs.fold);
  const fold = long && !open;
  return (
    <>
      <div className={`txt ${fold ? 'fold' : ''} ${className}`}>
        <Rich text={text} />
      </div>
      {long ? (
        <button className="more" onClick={() => setOpen(!open)}>
          {fold ? '더 보기' : '접기'}
          <span>전체 {[...text].length.toLocaleString()}자</span>
        </button>
      ) : null}
    </>
  );
}

export function Images({ images }: { images: string[] }) {
  const { openModal } = useApp();
  if (!images.length) return null;
  const zoom = (src: string) => (e: MouseEvent) => {
    e.stopPropagation();
    openModal({ kind: 'zoom', src });
  };
  if (images.length === 1) return <img className="one" src={images[0]} alt="" onClick={zoom(images[0]!)} />;
  return (
    <div className={`grid n${images.length}`}>
      {images.map((u, i) => (
        <img key={i} src={u} alt="" onClick={zoom(u)} />
      ))}
    </div>
  );
}

export function LinkCard({ link }: { link: PostLink }) {
  return (
    <a className="link" href={link.url} target="_blank" rel="noopener noreferrer nofollow">
      <span>
        <Icon n="link" />
      </span>
      <span>
        <b>{link.title || link.url}</b>
        <small>{linkDomain(link.url)}</small>
      </span>
    </a>
  );
}

/* ---------- 작은 부품 ---------- */

export function Tog({ on, onClick, disabled, label }: { on: boolean; onClick: () => void; disabled?: boolean; label?: string }) {
  return (
    <button
      className={`tog ${on ? 'on' : ''}`}
      onClick={onClick}
      disabled={disabled}
      role="switch"
      aria-checked={on}
      aria-label={label}
      style={disabled ? { opacity: 0.4, cursor: 'default' } : undefined}
    />
  );
}

export function Check({ on, onClick, label, sub, disabled }: { on: boolean; onClick?: () => void; label: string; sub?: ReactNode; disabled?: boolean }) {
  return (
    <button className={`check ${on ? 'on' : ''}`} onClick={onClick} disabled={disabled} type="button">
      <i>{on ? <Icon n="check" /> : null}</i>
      <b>{label}</b>
      {sub}
    </button>
  );
}

export function Empty({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      {title ? <b>{title}</b> : null}
      {children}
    </div>
  );
}

export function Overlay({ onClose, clear, children }: { onClose: () => void; clear?: boolean; children: ReactNode }) {
  return (
    <div
      className={`ov ${clear ? 'clear' : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </div>
  );
}

/* ---------- 파일 ---------- */

/** 파일 고르기 창을 띄우고 고른 파일을 돌려준다 */
export function pickFiles(opts: { multiple?: boolean; accept?: string } = {}): Promise<File[]> {
  return new Promise((resolve) => {
    const fi = document.createElement('input');
    fi.type = 'file';
    fi.accept = opts.accept ?? 'image/*';
    fi.multiple = !!opts.multiple;
    fi.className = 'hidden-file';
    fi.onchange = () => {
      resolve([...(fi.files ?? [])]);
      fi.remove();
    };
    document.body.appendChild(fi);
    fi.click();
  });
}

export function downloadFile(filename: string, content: string, mime: string) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** HTML 을 새 창에 열고 인쇄 (PDF 저장용) */
export function openPrint(html: string): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 400);
  return true;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

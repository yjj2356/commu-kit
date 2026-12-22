import { useState, type PointerEvent as RPointerEvent } from 'react';
import type { CharacterImage, Crop } from '../../types';
import { Overlay, Pic, pickFiles } from './common';
import { useApp } from '../store';

export const DEFAULT_CROP: Pick<CharacterImage, 'card' | 'face'> = { card: { x: 50, y: 50, z: 1 }, face: { x: 50, y: 30, z: 1.6 } };

/** 그림 올리기 → 화면에 쓸 URL */
export function useArtUpload() {
  const { backend, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const upload = async (): Promise<string | null> => {
    const [f] = await pickFiles();
    if (!f) return null;
    setBusy(true);
    try {
      return await backend.uploadImage(f, 'characters');
    } catch (e) {
      toast(e instanceof Error ? e.message : '그림을 올리지 못했습니다');
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { upload, busy };
}

function Adj({ image, k, name, onCrop }: { image: CharacterImage; k: 'card' | 'face'; name: string; onCrop: (c: Crop) => void }) {
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget;
    const w = box.clientWidth;
    const h = box.clientHeight;
    let x = e.clientX;
    let y = e.clientY;
    let cur = { ...image[k] };
    box.setPointerCapture(e.pointerId);
    const mv = (ev: PointerEvent) => {
      cur = {
        ...cur,
        x: Math.max(0, Math.min(100, cur.x - ((ev.clientX - x) / w) * 100)),
        y: Math.max(0, Math.min(100, cur.y - ((ev.clientY - y) / h) * 100)),
      };
      x = ev.clientX;
      y = ev.clientY;
      onCrop(cur);
    };
    const up = () => {
      box.removeEventListener('pointermove', mv);
      box.removeEventListener('pointerup', up);
      box.removeEventListener('pointercancel', up);
    };
    box.addEventListener('pointermove', mv);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  };
  return (
    <div className={`adj ${k === 'card' ? 'c' : 'f'}`} onPointerDown={down}>
      <Pic image={image} name={name} kind={k} />
    </div>
  );
}

/** 그림 편집: 카드(정사각형 1~3배) · 두상(원 1~4배) 위치·확대 */
export function ArtModal({
  image,
  name,
  onChange,
  onClose,
  onDone,
  busy,
}: {
  image: CharacterImage | null;
  name: string;
  onChange: (img: CharacterImage | null) => void;
  onClose: () => void;
  onDone?: () => void;
  busy?: boolean;
}) {
  const { upload, busy: upBusy } = useArtUpload();
  const setCrop = (k: 'card' | 'face', c: Crop) => image && onChange({ ...image, [k]: c });
  return (
    <Overlay onClose={onClose}>
      <div className="dlg">
        <h4>그림 편집</h4>
        <p>그림 한 장을 올리면 카드와 글 옆 두상에 같이 쓰입니다. 각각 끌어서 위치를 맞추고 확대할 수 있습니다.</p>
        {image ? (
          <div className="two">
            <div>
              카드
              <Adj image={image} k="card" name={name} onCrop={(c) => setCrop('card', c)} />
              <label>
                확대
                <input type="range" min={1} max={3} step={0.01} value={image.card.z} onChange={(e) => setCrop('card', { ...image.card, z: +e.target.value })} />
              </label>
            </div>
            <div>
              글 옆 두상
              <Adj image={image} k="face" name={name} onCrop={(c) => setCrop('face', c)} />
              <label>
                확대
                <input type="range" min={1} max={4} step={0.01} value={image.face.z} onChange={(e) => setCrop('face', { ...image.face, z: +e.target.value })} />
              </label>
            </div>
          </div>
        ) : (
          <p style={{ margin: '18px 0' }}>아직 그림이 없습니다. 아래 ‘그림 올리기’로 한 장 올려 주세요.</p>
        )}
        <div className="dlg-b">
          <button
            className="btn ghost"
            disabled={upBusy}
            onClick={async () => {
              const src = await upload();
              if (src) onChange({ src, ...DEFAULT_CROP });
            }}
          >
            {upBusy ? '올리는 중…' : image ? '다른 그림 올리기' : '그림 올리기'}
          </button>
          {image ? (
            <button className="tool" onClick={() => onChange(null)}>
              그림 빼기
            </button>
          ) : null}
          <button className="btn" disabled={busy} onClick={onDone ?? onClose}>
            완료
          </button>
        </div>
      </div>
    </Overlay>
  );
}

// dist 폴더 비우기.
// Vite 의 emptyOutDir 은 fs.rmSync({ recursive: true }) 를 쓰는데, Windows + Node 24.11 에서
// 경로에 한글이 있으면 프로세스가 메시지 없이 종료(exit 127)되는 문제가 있어 직접 지운다.
import { existsSync, readdirSync, rmdirSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

function clean(dir) {
  if (!existsSync(dir)) return;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) clean(p);
    else unlinkSync(p);
  }
  rmdirSync(dir);
}

clean(fileURLToPath(new URL('../dist', import.meta.url)));

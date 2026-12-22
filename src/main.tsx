/**
 * 자캐커뮤 키트 — 화면 진입점.
 * 백엔드는 환경변수에 따라 Supabase 또는 로컬 데모 어댑터가 자동으로 골라진다 (src/api/backend.ts).
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import './ui/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

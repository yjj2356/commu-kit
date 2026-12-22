/** 커뮤 설정 기본값 (schema.sql 의 community_settings 기본값과 같음) */
import type { Community, ProfileField, ThemeSettings } from '../types';

export const DEFAULT_THEME: ThemeSettings = {
  logoUrl: null,
  bgUrl: null,
  boxBg: '#ffffff',
  boxAlpha: 1,
  boxRadius: 12,
  boxLine: '#111111',
  ink: '#111111',
  sub: '#5c5c5c',
};

export const DEFAULT_PROFILE_FIELDS: ProfileField[] = [
  { key: 'age', label: '나이', unit: '세', enabled: true, custom: false, order: 0 },
  { key: 'sex', label: '성별', unit: '', enabled: true, custom: false, order: 1 },
  { key: 'height', label: '키', unit: 'cm', enabled: true, custom: false, order: 2 },
];

export function defaultCommunity(name = '우리 커뮤'): Community {
  return {
    name,
    subtitle: '',
    sceneText: '',
    archived: false,
    theme: { ...DEFAULT_THEME },
    profileFields: DEFAULT_PROFILE_FIELDS.map((f) => ({ ...f })),
    profileShow: { aff: true, keys: true, quote: true },
  };
}

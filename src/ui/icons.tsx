/** 목업(bw.html)의 선형 아이콘 세트 `I` + 같은 규격(24px, 1.7 선)으로 몇 개 추가 */
export const ICONS = {
  reply: 'M4 12a8 8 0 1 1 3.6 6.7L4 20l1.3-3.7A8 8 0 0 1 4 12z',
  lock: 'M8 11V8a4 4 0 0 1 8 0v3M6 11h12v9H6z',
  img: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M9 9h.01',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1',
  back: 'M15 5l-7 7 7 7',
  x: 'M6 6l12 12M18 6L6 18',
  chev: 'M7 10l5 5 5-5',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  pen: 'M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3',
  plus: 'M12 5v14M5 12h14',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  users: 'M15 19v-1a4 4 0 0 0-8 0v1M11 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 11a3 3 0 0 0 0-6M21 19v-1a4 4 0 0 0-2.5-3.7',
  user: 'M18 20v-1a6 6 0 0 0-12 0v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  down: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  up: 'M12 20V9M7 13l5-5 5 5M5 4h14',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  info: 'M12 11v6M12 7h.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  bag: 'M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ n, title }: { n: IconName; title?: string }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <path d={ICONS[n]} />
    </svg>
  );
}

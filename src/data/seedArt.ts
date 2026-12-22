/* eslint-disable */
// Blue Hour 예시 그림 — mockups/bw.html 에서 그대로 옮긴 SVG (전부 임시 이미지)
interface PortraitSpec { bg: string; acc: string; hair?: string; hc?: string; cloth: string; cap?: string }

const svg=(s: string): string=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" '+s+'</svg>');
function portrait({bg,acc,hair,hc,cloth,cap}: PortraitSpec): string {
  const back=hair==='long'?`<path d="M78 340V168c0-54 32-90 72-90s72 36 72 90v172z" fill="${hc}"/>`:hair==='bob'?`<path d="M80 262V168c0-54 31-90 70-90s70 36 70 90v94z" fill="${hc}"/>`:'';
  const front=hair==='short'?`<path d="M94 182c-10-58 16-94 56-94s66 36 56 94c-5-24-14-40-25-49-18 11-40 16-65 13-11 8-18 19-22 36z" fill="${hc}"/>`:`<path d="M96 180c-4-50 20-80 54-80s58 30 54 80c-18-7-31-21-38-40-14 21-41 36-70 40z" fill="${hc}"/>`;
  const hat=cap?`<path d="M92 152c4-40 26-60 58-60s54 20 58 60l24 10H68z" fill="${cap}"/>`:front;
  return svg(`viewBox="0 0 300 400"><rect width="300" height="400" fill="${bg}"/><circle cx="212" cy="118" r="132" fill="${acc}"/>${back}<path d="M14 400c6-72 58-112 136-112s130 40 136 112z" fill="${cloth}"/><path d="M127 232h46v44a23 23 0 0 1-46 0z" fill="#e8c9b5"/><ellipse cx="150" cy="176" rx="52" ry="60" fill="#f6dfcf"/>${hat}<path d="M124 292l26 36 26-36" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round" opacity=".85"/>`);
}
export const ART: Record<string, string> = {
  seoha:portrait({bg:'#1f3a8a',acc:'#3d62c9',hair:'long',hc:'#1b2036',cloth:'#0f1b3d'}),
  ihyun:portrait({bg:'#e07a43',acc:'#f2a66e',hair:'short',hc:'#4a3326',cloth:'#2b2b2b'}),
  yujin:portrait({bg:'#3f8f6b',acc:'#69b592',hair:'bob',hc:'#7a5a3c',cloth:'#2f5d49'}),
  siu:portrait({bg:'#6b5aa8',acc:'#8f80c9',hair:'short',hc:'#15171f',cloth:'#23233a'}),
  taeo:portrait({bg:'#1f7a7a',acc:'#49a3a0',hair:'short',hc:'#2a2018',cloth:'#12383a'}),
  jian:portrait({bg:'#d9668a',acc:'#eb93ad',hair:'bob',hc:'#3a2530',cloth:'#5c2338'}),
  haram:portrait({bg:'#e3b23c',acc:'#f1cf78',hair:'long',hc:'#3d2f1c',cloth:'#5a4a22'}),
  serin:portrait({bg:'#b23a3a',acc:'#cf6a62',hair:'long',hc:'#1a1416',cloth:'#3f1719'}),
  doyun:portrait({bg:'#5f7896',acc:'#8ba3be',hair:'short',hc:'#2b2f38',cloth:'#27384d'}),
  guard:portrait({bg:'#b9b2a3',acc:'#d3ccbe',cap:'#3d4a5c',cloth:'#5a6678'})
};
export const LOGO = svg(`viewBox="0 0 190 40"><circle cx="20" cy="20" r="13" fill="#e07a43"/><circle cx="26" cy="15" r="12" fill="#fff"/><text x="46" y="28" font-family="Georgia,serif" font-size="25" font-style="italic" fill="#1f3a8a">Blue Hour</text>`);
export const BG = svg(`viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16224f"/><stop offset=".55" stop-color="#5a5f9c"/><stop offset="1" stop-color="#e89572"/></linearGradient></defs><rect width="1600" height="900" fill="url(#g)"/><circle cx="1320" cy="250" r="60" fill="#fff1d6" opacity=".9"/><path d="M0 900V690c200-70 420-50 640 0s520 40 960-60v270z" fill="#1c2550" opacity=".85"/><path d="M0 900V780c300-50 700-20 1000 10s400 0 600-40v150z" fill="#101737"/>`);
export const SHOT = {
  scene:svg(`viewBox="0 0 640 360"><rect width="640" height="360" fill="#141b3a"/><path d="M0 0l250 120h140L640 0z" fill="#0f1530"/><path d="M0 360L250 210h140l250 150z" fill="#232d5a"/><rect x="250" y="120" width="140" height="90" fill="#1b2347"/><path d="M60 92l90 44v74l-90 42z" fill="#e58f6a" opacity=".85"/><path d="M172 148l52 24v40l-52 24z" fill="#e58f6a" opacity=".6"/><rect x="332" y="140" width="34" height="70" fill="#ffd9a0"/><path d="M332 210h34l70 150H262z" fill="#ffd9a0" opacity=".16"/>`),
  tall:svg(`viewBox="0 0 300 400"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c3f9e"/><stop offset=".6" stop-color="#8aa6ef"/><stop offset="1" stop-color="#ffd0b5"/></linearGradient></defs><rect width="300" height="400" fill="url(#s)"/><rect y="250" width="300" height="150" fill="#b9a98f"/><g fill="#6d5f4c"><ellipse cx="70" cy="370" rx="9" ry="5"/><ellipse cx="102" cy="348" rx="8" ry="4.5"/><ellipse cx="130" cy="328" rx="7" ry="4"/><ellipse cx="156" cy="310" rx="6.5" ry="3.5"/><ellipse cx="178" cy="296" rx="6" ry="3"/><ellipse cx="197" cy="284" rx="5" ry="2.8"/></g><path d="M150 0v400M0 190h300" stroke="#1a1a1a" stroke-width="8"/><rect width="300" height="400" fill="none" stroke="#1a1a1a" stroke-width="20"/>`),
  r1:svg(`viewBox="0 0 400 300"><rect width="400" height="300" fill="#efe6d2"/><g stroke="#b9ab8c" stroke-width="2"><path d="M40 70h320M40 105h320M40 140h320M40 175h220M40 210h320M40 245h160"/></g><circle cx="320" cy="225" r="34" fill="none" stroke="#b4442f" stroke-width="5" opacity=".8"/>`),
  r2:svg(`viewBox="0 0 400 300"><rect width="400" height="300" fill="#8796a5"/><rect y="200" width="400" height="100" fill="#5d6b78"/><g fill="#27313b"><circle cx="110" cy="130" r="26"/><path d="M70 240c0-40 18-60 40-60s40 20 40 60z"/><circle cx="200" cy="120" r="28"/><path d="M156 240c0-44 20-66 44-66s44 22 44 66z"/><circle cx="292" cy="132" r="25"/><path d="M254 240c0-38 17-58 38-58s38 20 38 58z"/></g>`),
  r3:svg(`viewBox="0 0 400 300"><rect width="400" height="300" fill="#35302b"/><path d="M0 0h250l-16 34 22 30-20 38 24 34-18 40 20 36-16 44 14 44H0z" fill="#e9e2d0"/><g stroke="#b9ab8c" stroke-width="2"><path d="M30 60h170M30 100h180M30 140h160M30 180h175M30 220h150"/></g>`),
  r4:svg(`viewBox="0 0 400 300"><rect width="400" height="300" fill="#f7f4ee"/><rect width="400" height="74" fill="#b4442f"/><text x="200" y="50" text-anchor="middle" font-family="Georgia,serif" font-size="30" fill="#fff">2019 · 10</text><text x="200" y="232" text-anchor="middle" font-family="Georgia,serif" font-size="150" font-weight="700" fill="#1a1a1a">31</text>`)
};


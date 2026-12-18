// 小幫手「大利」：SVG 橘貓，pose 決定這一步的動作
import type { CSSProperties } from 'react';

const HIDE: CSSProperties = { display: 'none' };
type Pose = Record<'catAll' | 'catHead' | 'catPaw' | 'catEnv' | 'catQ' | 'catChk' | 'catSpark' | 'catPopper', CSSProperties>;

export function catPose(step: number, party = false): Pose {
  const P: Pose = { catAll: { transformOrigin: '50% 100%', animation: 'catBounce 2.4s ease-in-out infinite' }, catHead: {}, catPaw: {}, catEnv: HIDE, catQ: HIDE, catChk: HIDE, catSpark: HIDE, catPopper: HIDE };
  const wave: CSSProperties = { transformOrigin: '20% 90%', animation: 'catWave .9s ease-in-out infinite' };
  if (party) { P.catAll = { transformOrigin: '50% 100%', animation: 'catJump 1s ease-in-out infinite' }; P.catPopper = { transformOrigin: '30% 100%', animation: 'catPop .8s ease-in-out infinite' }; P.catSpark = { animation: 'catFloat 1.2s ease-in-out infinite' }; P.catPaw = wave; return P; }
  const d = step;
  if (d === 1) { P.catPaw = wave; P.catSpark = { animation: 'catFloat 1.6s ease-in-out infinite' }; }
  else if (d === 2) { P.catHead = { transformOrigin: '50% 90%', animation: 'catTilt 2.4s ease-in-out infinite' }; P.catSpark = { animation: 'catFloat 1.6s ease-in-out infinite' }; }
  else if (d === 3) { P.catHead = { transformOrigin: '50% 90%', animation: 'catTilt 2s ease-in-out infinite' }; P.catQ = { animation: 'catPop 1.2s ease-in-out infinite', transformOrigin: 'center' }; }
  else if (d === 4) { P.catHead = { transformOrigin: '50% 90%', animation: 'catTilt 3s ease-in-out infinite' }; P.catQ = { animation: 'catFloat 1.6s ease-in-out infinite' }; }
  else if (d === 5) { P.catChk = { animation: 'catPop 1.1s ease-in-out infinite', transformOrigin: 'center' }; P.catPaw = wave; }
  else if (d === 6 || d === 8) { P.catEnv = { animation: 'catFloat 1.4s ease-in-out infinite' }; P.catPaw = { transformOrigin: '20% 90%', animation: 'catWave 1.6s ease-in-out infinite' }; }
  else if (d === 7) { P.catAll = { transformOrigin: '50% 100%', animation: 'catJump 1.3s ease-in-out infinite' }; P.catSpark = { animation: 'catFloat 1s ease-in-out infinite' }; }
  else if (d === 9) { P.catPaw = { animation: 'catPush 1s ease-in-out infinite' }; P.catHead = { transformOrigin: '50% 90%', transform: 'rotate(6deg)' }; }
  else if (d === 10) { P.catPaw = { animation: 'catPush .7s ease-in-out infinite' }; P.catAll = { animation: 'catPush 1.4s ease-in-out infinite' }; }
  return P;
}

export function Cat({ size = 52, step = 0, party = false }: { size?: number; step?: number; party?: boolean }) {
  const P = step === 0 && !party ? { catAll: {}, catHead: {}, catPaw: {}, catEnv: HIDE, catQ: HIDE, catChk: HIDE, catSpark: HIDE, catPopper: HIDE } as Pose : catPose(step, party);
  return (
    <svg className="catsvg" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><g style={P.catAll}>
<path className="cat-tail" d="M44 52 C56 52 58 40 54 34" fill="none" stroke="#E0812F" strokeWidth="5" strokeLinecap="round"/>
<ellipse cx="32" cy="51" rx="15" ry="10" fill="#F29B45"/><ellipse cx="32" cy="54" rx="8" ry="5" fill="#FCE3C7"/>
<ellipse cx="24" cy="59" rx="4.5" ry="3" fill="#F5A65B"/>
<g style={P.catHead}><path d="M18 20 L20 6 L29 15 Z" fill="#F29B45"/><path d="M46 20 L44 6 L35 15 Z" fill="#F29B45"/><path d="M21 16 L22 10 L26 14 Z" fill="#F8C9A0"/><path d="M43 16 L42 10 L38 14 Z" fill="#F8C9A0"/>
<circle cx="32" cy="27" r="16" fill="#F5A65B"/>
<path d="M29 12 L30 18 M32 11.5 L32 18 M35 12 L34 18" stroke="#D9782E" strokeWidth="2" strokeLinecap="round"/>
<ellipse cx="32" cy="33" rx="8" ry="5.5" fill="#FCE3C7"/>
<g className="cat-eye"><ellipse cx="25.5" cy="26" rx="2.6" ry="3.2" fill="#2B2420"/><circle cx="26.3" cy="25" r=".9" fill="#FFF"/></g>
<g className="cat-eye"><ellipse cx="38.5" cy="26" rx="2.6" ry="3.2" fill="#2B2420"/><circle cx="39.3" cy="25" r=".9" fill="#FFF"/></g>
<ellipse cx="21" cy="31" rx="2.6" ry="1.5" fill="#F28C8C" opacity=".55"/><ellipse cx="43" cy="31" rx="2.6" ry="1.5" fill="#F28C8C" opacity=".55"/>
<path d="M30.6 30.5 L33.4 30.5 L32 32.2 Z" fill="#E86F6F"/><path d="M29 33.5 Q30.5 35 32 33.5 Q33.5 35 35 33.5" fill="none" stroke="#7A4A2A" strokeWidth="1.1" strokeLinecap="round"/>
<path d="M15 30 L22 31 M15 34 L22 33 M49 30 L42 31 M49 34 L42 33" stroke="#7A4A2A" strokeWidth=".8" strokeLinecap="round" opacity=".6"/></g>
<g style={P.catPaw}><ellipse cx="44" cy="47" rx="4.5" ry="4" fill="#F5A65B"/><path d="M42.5 45 L42.5 47 M44 44.6 L44 46.8 M45.5 45 L45.5 47" stroke="#D9782E" strokeWidth=".8" strokeLinecap="round"/></g>
<g style={P.catEnv}><rect x="6" y="40" width="17" height="12" rx="2" fill="#FFFFFF" stroke="#0F5E5A" strokeWidth="1.6"/><path d="M6.8 41 L14.5 47 L22.2 41" fill="none" stroke="#0F5E5A" strokeWidth="1.6" strokeLinejoin="round"/></g>
<g style={P.catQ}><circle cx="54" cy="10" r="8" fill="#FFFFFF" stroke="#0F5E5A" strokeWidth="1.5"/><text x="54" y="14" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F5E5A" fontFamily="Inter,sans-serif">?</text></g>
<g style={P.catChk}><circle cx="11" cy="45" r="7" fill="#0F5E5A"/><path d="M7.5 45 L10.2 47.8 L14.8 42.4" fill="none" stroke="#FFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></g>
<g style={P.catSpark}><path d="M55 6 L56.4 10 L60 11 L56.4 12.4 L55 16 L53.6 12.4 L50 11 L53.6 10 Z" fill="#F0B43C"/><path d="M8 8 L8.9 10.6 L11.5 11.4 L8.9 12.2 L8 15 L7.1 12.2 L4.5 11.4 L7.1 10.6 Z" fill="#F08A4B"/></g>
<g style={P.catPopper}><path d="M4 58 L14 40 L20 50 Z" fill="#F08A4B" stroke="#B4470F" strokeWidth="1"/><path d="M14 40 L20 50" stroke="#FFF" strokeWidth="1.4"/><circle cx="10" cy="34" r="1.6" fill="#0F5E5A"/><rect x="17" y="33" width="3" height="3" fill="#F0B43C" transform="rotate(20 18 34)"/><circle cx="22" cy="40" r="1.4" fill="#E86F6F"/></g>
</g></svg>
  );
}

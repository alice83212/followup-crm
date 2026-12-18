// 小幫手「大利」：SVG 橘貓，pose 決定這一步的動作
import { useId, type CSSProperties } from 'react';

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
  const u = useId().replace(/:/g, '');
  const g = (n: string) => `url(#${n}${u})`;
  return (
    <svg className="catsvg" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" style={{ overflow: 'visible' }}>
      <defs>
        <radialGradient id={`fur${u}`} cx="38%" cy="30%" r="75%"><stop offset="0" stopColor="#FFD39A" /><stop offset=".55" stopColor="#F9A94B" /><stop offset="1" stopColor="#E07B28" /></radialGradient>
        <radialGradient id={`body${u}`} cx="40%" cy="25%" r="80%"><stop offset="0" stopColor="#FFC57E" /><stop offset="1" stopColor="#E37F2B" /></radialGradient>
        <radialGradient id={`belly${u}`} cx="50%" cy="35%" r="70%"><stop offset="0" stopColor="#FFFDF8" /><stop offset="1" stopColor="#FBE3C6" /></radialGradient>
        <radialGradient id={`muzzle${u}`} cx="50%" cy="35%" r="70%"><stop offset="0" stopColor="#FFFFFF" /><stop offset="1" stopColor="#FCE6CF" /></radialGradient>
        <radialGradient id={`ear${u}`} cx="50%" cy="70%" r="70%"><stop offset="0" stopColor="#FFB7B7" /><stop offset="1" stopColor="#F59A9A" /></radialGradient>
        <radialGradient id={`eye${u}`} cx="45%" cy="40%" r="65%"><stop offset="0" stopColor="#6B4A2E" /><stop offset=".55" stopColor="#3A2618" /><stop offset="1" stopColor="#1C120B" /></radialGradient>
        <radialGradient id={`blush${u}`}><stop offset="0" stopColor="#FF8FA3" stopOpacity=".75" /><stop offset="1" stopColor="#FF8FA3" stopOpacity="0" /></radialGradient>
        <radialGradient id={`shadow${u}`}><stop offset="0" stopColor="#7A4A1E" stopOpacity=".28" /><stop offset="1" stopColor="#7A4A1E" stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="32" cy="61.5" rx="17" ry="2.8" fill={g('shadow')} />
      <g style={P.catAll}>
        {/* 尾巴 */}
        <path className="cat-tail" d="M45 54 C55 55 59 46 55 39" fill="none" stroke={g('body')} strokeWidth="5.5" strokeLinecap="round" />
        {/* 身體 */}
        <ellipse cx="32" cy="51.5" rx="13.5" ry="9.5" fill={g('body')} />
        <ellipse cx="32" cy="53.5" rx="7.5" ry="6" fill={g('belly')} />
        <ellipse cx="25" cy="59.2" rx="4.2" ry="2.8" fill={g('body')} /><ellipse cx="39" cy="59.2" rx="4.2" ry="2.8" fill={g('body')} />
        <ellipse cx="25" cy="59.8" rx="2.4" ry="1.3" fill="#FFE9D2" /><ellipse cx="39" cy="59.8" rx="2.4" ry="1.3" fill="#FFE9D2" />
        {/* 頭 */}
        <g style={P.catHead}>
          <path d="M13.5 22 C12 12 14 6.5 17 6 C20 5.6 25 10 28 13.5 Z" fill={g('fur')} />
          <path d="M50.5 22 C52 12 50 6.5 47 6 C44 5.6 39 10 36 13.5 Z" fill={g('fur')} />
          <path d="M16.5 17.5 C16 12 17 9 18.5 9 C20.5 9.2 23 12 24.5 14 Z" fill={g('ear')} />
          <path d="M47.5 17.5 C48 12 47 9 45.5 9 C43.5 9.2 41 12 39.5 14 Z" fill={g('ear')} />
          <ellipse cx="32" cy="27.5" rx="20" ry="17.5" fill={g('fur')} />
          <path d="M28.5 11.2 Q29.5 14.5 29 17 M32 10.6 Q32.6 14 32 17.5 M35.5 11.2 Q34.5 14.5 35 17" stroke="#D9732A" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity=".55" />
          <ellipse cx="32" cy="35.5" rx="9.5" ry="6.5" fill={g('muzzle')} />
          {/* 大眼睛 */}
          <g className="cat-eye">
            <ellipse cx="23.5" cy="28" rx="5.2" ry="6.2" fill={g('eye')} />
            <circle cx="25.4" cy="25.6" r="2.1" fill="#FFF" /><circle cx="21.9" cy="30.6" r=".95" fill="#FFF" opacity=".9" />
          </g>
          <g className="cat-eye">
            <ellipse cx="40.5" cy="28" rx="5.2" ry="6.2" fill={g('eye')} />
            <circle cx="42.4" cy="25.6" r="2.1" fill="#FFF" /><circle cx="38.9" cy="30.6" r=".95" fill="#FFF" opacity=".9" />
          </g>
          <ellipse cx="16.5" cy="35" rx="4.2" ry="2.6" fill={g('blush')} />
          <ellipse cx="47.5" cy="35" rx="4.2" ry="2.6" fill={g('blush')} />
          <path d="M30.4 33.2 Q32 32.4 33.6 33.2 Q33.2 35 32 35.6 Q30.8 35 30.4 33.2 Z" fill="#FF8A9A" />
          <path d="M29 37 Q30.6 38.6 32 37 Q33.4 38.6 35 37" fill="none" stroke="#8A5232" strokeWidth="1" strokeLinecap="round" />
          <path d="M11 33.5 L18 34.2 M11.5 37 L18 36.2 M53 33.5 L46 34.2 M52.5 37 L46 36.2" stroke="#B97A4E" strokeWidth=".7" strokeLinecap="round" opacity=".45" />
          <ellipse cx="25" cy="15.5" rx="5" ry="2.2" fill="#FFF" opacity=".28" transform="rotate(-18 25 15.5)" />
        </g>
        {/* 舉起的小手（有肉球） */}
        <g style={P.catPaw}>
          <ellipse cx="45" cy="46.5" rx="4.8" ry="4.3" fill={g('body')} />
          <ellipse cx="45" cy="47.4" rx="2" ry="1.5" fill="#FFB3BF" />
          <circle cx="43.2" cy="45" r=".8" fill="#FFB3BF" /><circle cx="45" cy="44.4" r=".8" fill="#FFB3BF" /><circle cx="46.8" cy="45" r=".8" fill="#FFB3BF" />
        </g>
        <g style={P.catEnv}><rect x="5.5" y="40" width="17" height="12" rx="2.5" fill="#FFFFFF" stroke="#0F5E5A" strokeWidth="1.6" /><path d="M6.3 41 L14 47 L21.7 41" fill="none" stroke="#0F5E5A" strokeWidth="1.6" strokeLinejoin="round" /><circle cx="19.5" cy="49" r="2" fill="#FF8A9A" /></g>
        <g style={P.catQ}><circle cx="54.5" cy="9.5" r="8" fill="#FFFFFF" stroke="#0F5E5A" strokeWidth="1.5" /><text x="54.5" y="13.5" textAnchor="middle" fontSize="11" fontWeight="700" fill="#0F5E5A" fontFamily="Inter,sans-serif">?</text></g>
        <g style={P.catChk}><circle cx="11" cy="45" r="7" fill="#0F5E5A" /><path d="M7.5 45 L10.2 47.8 L14.8 42.4" fill="none" stroke="#FFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></g>
        <g style={P.catSpark}><path d="M55 4 L56.4 8 L60 9 L56.4 10.4 L55 14 L53.6 10.4 L50 9 L53.6 8 Z" fill="#F0B43C" /><path d="M7 6 L7.9 8.6 L10.5 9.4 L7.9 10.2 L7 13 L6.1 10.2 L3.5 9.4 L6.1 8.6 Z" fill="#FF9EB0" /></g>
        <g style={P.catPopper}><path d="M4 58 L14 40 L20 50 Z" fill="#F08A4B" stroke="#B4470F" strokeWidth="1" /><path d="M14 40 L20 50" stroke="#FFF" strokeWidth="1.4" /><circle cx="10" cy="34" r="1.6" fill="#0F5E5A" /><rect x="17" y="33" width="3" height="3" fill="#F0B43C" transform="rotate(20 18 34)" /><circle cx="22" cy="40" r="1.4" fill="#E86F6F" /></g>
      </g>
    </svg>
  );
}

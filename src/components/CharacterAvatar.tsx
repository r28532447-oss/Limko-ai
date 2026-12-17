import React, { useState } from 'react';
import { User } from 'lucide-react';
import type { CharacterAsset, SvgCharacterConfig } from '../types';
import { useResolvedMedia } from '../hooks/useResolvedMedia';

interface SvgCartoonProps {
  config: SvgCharacterConfig;
  talking?: boolean;
  transparent?: boolean;
  className?: string;
}

export const SvgCartoonCharacter: React.FC<SvgCartoonProps> = ({
  config: cfg,
  talking = false,
  transparent = false,
  className = '',
}) => {
  return (
    <svg
      viewBox="0 0 260 320"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label="2D cartoon character"
    >
      {!transparent && (
        <>
          <rect width="260" height="320" rx="18" fill={cfg.bg || '#161B29'} />
          <circle cx="130" cy="148" r="108" fill={cfg.shirt} opacity="0.16" />
        </>
      )}

      {cfg.accessory === 'headset' && (
        <path
          d="M60 136 C60 80 90 50 130 50 C170 50 200 80 200 136"
          stroke="#334155"
          strokeWidth="10"
          strokeLinecap="round"
        />
      )}

      {cfg.hairStyle === 'wavy' && (
        <path
          d="M58 134 C50 182 54 226 68 250 L192 250 C206 226 210 182 202 134 C196 80 172 54 130 54 C88 54 64 80 58 134 Z"
          fill={cfg.hair}
          stroke="#0F121C"
          strokeWidth="3"
        />
      )}
      {cfg.hairStyle === 'bun' && (
        <>
          <circle cx="130" cy="52" r="28" fill={cfg.hair} stroke="#0F121C" strokeWidth="3" />
          <circle cx="130" cy="52" r="11" stroke={cfg.accent} strokeWidth="3" opacity="0.8" />
        </>
      )}

      <path
        d="M40 318 C42 252 78 220 130 220 C182 220 218 252 220 318 Z"
        fill={cfg.shirt}
        stroke="#0F121C"
        strokeWidth="3"
      />
      <path
        d="M104 222 L130 248 L156 222"
        fill="#F8FAFC"
        stroke="#0F121C"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect x="112" y="192" width="36" height="36" rx="14" fill={cfg.skin} stroke="#0F121C" strokeWidth="3" />
      <circle cx="68" cy="144" r="12" fill={cfg.skin} stroke="#0F121C" strokeWidth="3" />
      <circle cx="192" cy="144" r="12" fill={cfg.skin} stroke="#0F121C" strokeWidth="3" />
      <rect x="70" y="76" width="120" height="128" rx="56" fill={cfg.skin} stroke="#0F121C" strokeWidth="3" />
      <ellipse cx="94" cy="160" rx="10" ry="6" fill="#F43F5E" opacity="0.18" />
      <ellipse cx="166" cy="160" rx="10" ry="6" fill="#F43F5E" opacity="0.18" />

      <path d="M90 122 Q103 116 116 121" stroke={cfg.hair} strokeWidth="4" strokeLinecap="round" />
      <path d="M144 121 Q157 116 170 122" stroke={cfg.hair} strokeWidth="4" strokeLinecap="round" />

      <g className="animate-char-blink">
        <circle cx="103" cy="141" r="7.5" fill="#111827" />
        <circle cx="106" cy="138" r="2.4" fill="#FFFFFF" />
        <circle cx="157" cy="141" r="7.5" fill="#111827" />
        <circle cx="160" cy="138" r="2.4" fill="#FFFFFF" />
      </g>

      <path d="M130 146 Q126 158 134 159" stroke="#0F121C" strokeWidth="2.4" strokeLinecap="round" opacity="0.55" />

      {talking ? (
        <ellipse
          cx="130"
          cy="176"
          rx="13"
          ry="9"
          fill="#7F1D1D"
          stroke="#0F121C"
          strokeWidth="2.5"
          className="animate-char-mouth"
        />
      ) : cfg.expression === 'excited' ? (
        <path d="M111 171 Q130 192 149 171 Z" fill="#FFFFFF" stroke="#0F121C" strokeWidth="2.5" strokeLinejoin="round" />
      ) : cfg.expression === 'calm' ? (
        <path d="M116 175 Q130 181 144 175" stroke="#0F121C" strokeWidth="3" strokeLinecap="round" />
      ) : (
        <path d="M112 171 Q130 186 148 171" stroke="#0F121C" strokeWidth="3.2" strokeLinecap="round" />
      )}

      {cfg.hairStyle === 'wavy' && (
        <path
          d="M68 122 C74 82 104 64 136 66 C168 68 188 92 192 124 C174 102 146 96 116 104 C92 110 78 118 68 122 Z"
          fill={cfg.hair}
          stroke="#0F121C"
          strokeWidth="3"
        />
      )}
      {cfg.hairStyle === 'bun' && (
        <path
          d="M68 126 C68 82 96 62 130 62 C164 62 192 82 192 126 C174 102 152 94 130 94 C108 94 86 102 68 126 Z"
          fill={cfg.hair}
          stroke="#0F121C"
          strokeWidth="3"
        />
      )}
      {cfg.hairStyle === 'spiky' && (
        <path
          d="M68 128 L62 98 L82 102 L86 68 L112 82 L132 54 L152 80 L178 68 L180 100 L198 96 L192 128 C174 106 154 98 130 98 C106 98 86 106 68 128 Z"
          fill={cfg.hair}
          stroke="#0F121C"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      )}
      {cfg.hairStyle === 'short' && (
        <path
          d="M68 128 C66 84 94 60 132 60 C168 60 194 84 192 128 C178 106 158 98 134 98 C108 98 84 108 68 128 Z"
          fill={cfg.hair}
          stroke="#0F121C"
          strokeWidth="3"
        />
      )}

      {cfg.glasses && (
        <g stroke="#1E293B" strokeWidth="3.2" fill="rgba(255,255,255,0.12)">
          <rect x="84" y="128" width="38" height="26" rx="10" />
          <rect x="138" y="128" width="38" height="26" rx="10" />
          <line x1="122" y1="140" x2="138" y2="140" />
        </g>
      )}

      {cfg.accessory === 'headset' && (
        <>
          <rect x="49" y="122" width="18" height="40" rx="8" fill="#1E293B" stroke="#0F121C" strokeWidth="3" />
          <rect x="193" y="122" width="18" height="40" rx="8" fill="#1E293B" stroke="#0F121C" strokeWidth="3" />
          <rect x="53" y="132" width="6" height="20" rx="3" fill={cfg.accent} />
          <rect x="201" y="132" width="6" height="20" rx="3" fill={cfg.accent} />
          <path d="M198 158 Q186 184 152 184" stroke="#334155" strokeWidth="4" strokeLinecap="round" />
          <circle cx="150" cy="184" r="5" fill="#0F172A" stroke="#0F121C" strokeWidth="2" />
        </>
      )}
      {cfg.accessory === 'tie' && (
        <polygon points="122,226 138,226 144,296 130,312 116,296" fill={cfg.accent} stroke="#0F121C" strokeWidth="2.5" />
      )}
      {cfg.accessory === 'scarf' && (
        <>
          <path
            d="M90 218 C108 238 152 238 170 218 C176 230 172 248 130 250 C88 248 84 230 90 218 Z"
            fill={cfg.accent}
            stroke="#0F121C"
            strokeWidth="2.5"
          />
          <path d="M142 242 L158 292 L134 294 L128 248 Z" fill={cfg.accent} stroke="#0F121C" strokeWidth="2.5" />
        </>
      )}
    </svg>
  );
};

interface CharacterAvatarProps {
  character: CharacterAsset;
  talking?: boolean;
  transparent?: boolean;
  className?: string;
}

export const CharacterAvatar: React.FC<CharacterAvatarProps> = ({
  character,
  talking = false,
  transparent = false,
  className = 'w-full h-full object-cover',
}) => {
  const [failed, setFailed] = useState(false);
  const resolved = useResolvedMedia(character.imageUrl);

  if (character.kind === 'svg-2d' && character.svgConfig) {
    return (
      <SvgCartoonCharacter
        config={character.svgConfig}
        talking={talking}
        transparent={transparent}
        className={className}
      />
    );
  }

  if (character.kind === 'uploaded-video' && resolved && !failed) {
    return (
      <video
        src={resolved}
        autoPlay
        loop
        muted
        playsInline
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  if (resolved && !failed) {
    return (
      <img
        src={resolved}
        alt={`${character.name} — ${character.role}`}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={className}
      />
    );
  }

  return (
    <div className={`flex flex-col items-center justify-center bg-[#161B29] text-slate-400 ${className}`}>
      <User className="w-8 h-8 mb-1 opacity-60" />
      <span className="text-xs font-medium">{character.name}</span>
    </div>
  );
};

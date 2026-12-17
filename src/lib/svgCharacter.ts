import type { SvgCharacterConfig } from '../types';

export function buildCharacterSvgMarkup(
  cfg: SvgCharacterConfig,
  opts?: { transparent?: boolean; talking?: boolean; staticFrame?: boolean }
): string {
  const transparent = opts?.transparent ?? false;
  const talking = opts?.talking ?? false;
  const staticFrame = opts?.staticFrame ?? false;

  const bgRect = transparent
    ? ''
    : `<rect width="260" height="320" rx="20" fill="${escapeAttr(cfg.bg || '#161B29')}" />
       <circle cx="130" cy="148" r="108" fill="${escapeAttr(cfg.shirt)}" opacity="0.14" />`;

  let hairBack = '';
  let hairFront = '';
  if (cfg.hairStyle === 'wavy') {
    hairBack = `<path d="M58 134 C50 182 54 226 68 250 L192 250 C206 226 210 182 202 134 C196 80 172 54 130 54 C88 54 64 80 58 134 Z" fill="${escapeAttr(cfg.hair)}" stroke="#0F121C" stroke-width="3"/>`;
    hairFront = `<path d="M68 122 C74 82 104 64 136 66 C168 68 188 92 192 124 C174 102 146 96 116 104 C92 110 78 118 68 122 Z" fill="${escapeAttr(cfg.hair)}" stroke="#0F121C" stroke-width="3"/>`;
  } else if (cfg.hairStyle === 'bun') {
    hairBack = `<circle cx="130" cy="52" r="28" fill="${escapeAttr(cfg.hair)}" stroke="#0F121C" stroke-width="3"/>
                <circle cx="130" cy="52" r="11" fill="none" stroke="${escapeAttr(cfg.accent)}" stroke-width="3" opacity="0.8"/>`;
    hairFront = `<path d="M68 126 C68 82 96 62 130 62 C164 62 192 82 192 126 C174 102 152 94 130 94 C108 94 86 102 68 126 Z" fill="${escapeAttr(cfg.hair)}" stroke="#0F121C" stroke-width="3"/>`;
  } else if (cfg.hairStyle === 'spiky') {
    hairBack = '';
    hairFront = `<path d="M68 128 L62 98 L82 102 L86 68 L112 82 L132 54 L152 80 L178 68 L180 100 L198 96 L192 128 C174 106 154 98 130 98 C106 98 86 106 68 128 Z" fill="${escapeAttr(cfg.hair)}" stroke="#0F121C" stroke-width="3" stroke-linejoin="round"/>`;
  } else {
    hairBack = '';
    hairFront = `<path d="M68 128 C66 84 94 60 132 60 C168 60 194 84 192 128 C178 106 158 98 134 98 C108 98 84 108 68 128 Z" fill="${escapeAttr(cfg.hair)}" stroke="#0F121C" stroke-width="3"/>`;
  }

  let accessoryBack = '';
  let accessoryFront = '';
  if (cfg.accessory === 'headset') {
    accessoryBack = `<path d="M60 136 C60 80 90 50 130 50 C170 50 200 80 200 136" fill="none" stroke="#334155" stroke-width="10" stroke-linecap="round"/>`;
    accessoryFront = `<rect x="49" y="122" width="18" height="40" rx="8" fill="#1E293B" stroke="#0F121C" stroke-width="3"/>
                      <rect x="193" y="122" width="18" height="40" rx="8" fill="#1E293B" stroke="#0F121C" stroke-width="3"/>
                      <rect x="53" y="132" width="6" height="20" rx="3" fill="${escapeAttr(cfg.accent)}"/>
                      <rect x="201" y="132" width="6" height="20" rx="3" fill="${escapeAttr(cfg.accent)}"/>
                      <path d="M198 158 Q186 184 152 184" fill="none" stroke="#334155" stroke-width="4" stroke-linecap="round"/>
                      <circle cx="150" cy="184" r="5" fill="#0F172A" stroke="#0F121C" stroke-width="2"/>`;
  } else if (cfg.accessory === 'tie') {
    accessoryFront = `<polygon points="122,226 138,226 144,296 130,312 116,296" fill="${escapeAttr(cfg.accent)}" stroke="#0F121C" stroke-width="2.5"/>`;
  } else if (cfg.accessory === 'scarf') {
    accessoryFront = `<path d="M90 218 C108 238 152 238 170 218 C176 230 172 248 130 250 C88 248 84 230 90 218 Z" fill="${escapeAttr(cfg.accent)}" stroke="#0F121C" stroke-width="2.5"/>
                      <path d="M142 242 L158 292 L134 294 L128 248 Z" fill="${escapeAttr(cfg.accent)}" stroke="#0F121C" stroke-width="2.5"/>`;
  }

  const glassesSvg = cfg.glasses
    ? `<g stroke="#1E293B" stroke-width="3.2" fill="rgba(255,255,255,0.12)">
         <rect x="84" y="128" width="38" height="26" rx="10" />
         <rect x="138" y="128" width="38" height="26" rx="10" />
         <line x1="122" y1="140" x2="138" y2="140" />
       </g>`
    : '';

  let mouthSvg = '';
  const mouthClass = talking && !staticFrame ? ' class="animate-char-mouth"' : '';
  if (talking) {
    mouthSvg = `<ellipse${mouthClass} cx="130" cy="176" rx="13" ry="9" fill="#7F1D1D" stroke="#0F121C" stroke-width="2.5"/>`;
  } else if (cfg.expression === 'excited') {
    mouthSvg = `<path d="M111 171 Q130 192 149 171 Z" fill="#FFFFFF" stroke="#0F121C" stroke-width="2.5" stroke-linejoin="round"/>`;
  } else if (cfg.expression === 'calm') {
    mouthSvg = `<path d="M116 175 Q130 181 144 175" fill="none" stroke="#0F121C" stroke-width="3" stroke-linecap="round"/>`;
  } else if (cfg.expression === 'warm') {
    mouthSvg = `<path d="M112 172 Q130 186 148 172" fill="none" stroke="#0F121C" stroke-width="3.2" stroke-linecap="round"/>`;
  } else {
    mouthSvg = `<path d="M113 171 Q130 186 147 171" fill="none" stroke="#0F121C" stroke-width="3.2" stroke-linecap="round"/>`;
  }

  const eyeClass = !staticFrame ? ' class="animate-char-blink"' : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 320" width="260" height="320" fill="none">
    ${bgRect}
    ${accessoryBack}
    ${hairBack}
    <!-- Shoulders / Torso -->
    <path d="M40 318 C42 252 78 220 130 220 C182 220 218 252 220 318 Z" fill="${escapeAttr(cfg.shirt)}" stroke="#0F121C" stroke-width="3"/>
    <path d="M104 222 L130 248 L156 222" fill="#F8FAFC" stroke="#0F121C" stroke-width="2.5" stroke-linejoin="round"/>
    <!-- Neck -->
    <rect x="112" y="192" width="36" height="36" rx="14" fill="${escapeAttr(cfg.skin)}" stroke="#0F121C" stroke-width="3"/>
    <!-- Ears -->
    <circle cx="68" cy="144" r="12" fill="${escapeAttr(cfg.skin)}" stroke="#0F121C" stroke-width="3"/>
    <circle cx="192" cy="144" r="12" fill="${escapeAttr(cfg.skin)}" stroke="#0F121C" stroke-width="3"/>
    <!-- Head -->
    <rect x="70" y="76" width="120" height="128" rx="56" fill="${escapeAttr(cfg.skin)}" stroke="#0F121C" stroke-width="3"/>
    <!-- Subtle cheeks -->
    <ellipse cx="94" cy="160" rx="10" ry="6" fill="#F43F5E" opacity="0.18"/>
    <ellipse cx="166" cy="160" rx="10" ry="6" fill="#F43F5E" opacity="0.18"/>
    <!-- Brows -->
    <path d="M90 122 Q103 116 116 121" fill="none" stroke="${escapeAttr(cfg.hair)}" stroke-width="4" stroke-linecap="round"/>
    <path d="M144 121 Q157 116 170 122" fill="none" stroke="${escapeAttr(cfg.hair)}" stroke-width="4" stroke-linecap="round"/>
    <!-- Eyes -->
    <g${eyeClass}>
      <circle cx="103" cy="141" r="7.5" fill="#111827"/>
      <circle cx="106" cy="138" r="2.4" fill="#FFFFFF"/>
      <circle cx="157" cy="141" r="7.5" fill="#111827"/>
      <circle cx="160" cy="138" r="2.4" fill="#FFFFFF"/>
    </g>
    <!-- Nose -->
    <path d="M130 146 Q126 158 134 159" fill="none" stroke="#0F121C" stroke-width="2.4" stroke-linecap="round" opacity="0.55"/>
    ${mouthSvg}
    ${hairFront}
    ${glassesSvg}
    ${accessoryFront}
  </svg>`;
}

function escapeAttr(val: string): string {
  return String(val).replace(/[^#a-zA-Z0-9(),.% -]/g, '');
}

export async function renderSvgCharacterToPngBlob(
  cfg: SvgCharacterConfig,
  transparent = true,
  scale = 2
): Promise<Blob> {
  const markup = buildCharacterSvgMarkup(cfg, { transparent, staticFrame: true });
  const svgBlob = new Blob([markup], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not rasterize 2D character.'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = 260 * scale;
    canvas.height = 320 * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!pngBlob) throw new Error('Failed to encode character PNG.');
    return pngBlob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

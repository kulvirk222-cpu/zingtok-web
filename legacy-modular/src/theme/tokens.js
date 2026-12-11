// Vibrant theme tokens. Every palette is bright; none are black or dark.
// Add a palette here and it becomes available to pickPalette().

export const palettes = {
  sunrise: {
    name: 'Sunrise Pop',
    primary: '#FF2E88',
    secondary: '#FF9F1C',
    accent: '#00E5D0',
    highlight: '#FFD60A',
    violet: '#7B2FF7',
    paper: '#FFF7FB',
    ink: '#3A0D4F',
  },
  festival: {
    name: 'Festival Burst',
    primary: '#FF4D6D',
    secondary: '#FFB703',
    accent: '#2EC4B6',
    highlight: '#FFE66D',
    violet: '#E040FB',
    paper: '#FFFBEA',
    ink: '#4A0E2E',
  },
  ocean: {
    name: 'Ocean Candy',
    primary: '#00B4D8',
    secondary: '#06D6A0',
    accent: '#FF6B9A',
    highlight: '#FFD166',
    violet: '#5E60CE',
    paper: '#F0FBFF',
    ink: '#0B3C5D',
  },
};

// Pick a palette from an explicit event first, then from the season.
export function pickPalette({ event, season } = {}) {
  if (event && palettes[event]) return palettes[event];
  if (season === 'monsoon') return palettes.ocean;
  return palettes.sunrise;
}

// Four two-colour gradients built from one palette. Feed items use these by tone.
export function gradients(p) {
  return [
    [p.primary, p.violet],
    [p.secondary, p.primary],
    [p.accent, p.violet],
    [p.violet, p.highlight],
  ];
}

// Writes palette values into CSS custom properties (--zt-primary, etc.).
export function applyPalette(root, p) {
  for (const [key, value] of Object.entries(p)) {
    if (key === 'name') continue;
    root.style.setProperty(`--zt-${key}`, value);
  }
}

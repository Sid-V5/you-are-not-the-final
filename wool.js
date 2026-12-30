// Wool, stitches and letters. Everything that's knitted, in the studio and on the page, is made from these.

/** One colour for each copy that first wrote something. */
const WOOL = ['#f0762b', '#1f9d55', '#f4b41a', '#ff6fae', '#1fa7b8', '#f2ede1', '#9ccc3c', '#7c4dce', '#8b5a2b', '#2f5fd0', '#d8a7f0', '#5b6b7a'];
export const wool = (n) => WOOL[n % WOOL.length];
export const every = WOOL.length;

export const shade = (hex, by) => `#${[1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * by)).toString(16).padStart(2, '0')).join('')}`;

/** A pattern to fill things with: rows of little Vs. */
export function stitches(id, colour, w = 13, h = 11) {
  const leg = (way) => {
    const x = (part) => (way * w * part).toFixed(2);
    const y = (part) => (h * part).toFixed(2);
    return `<path d="M${w / 2} ${y(1.02)}q${x(0.1)} ${y(-0.42)} ${x(0.44)} ${y(-0.74)}q${x(0.08)} ${y(0.4)} ${x(-0.02)} ${y(0.62)}t${x(-0.42)} ${y(0.5)}z" fill="${shade(colour, way > 0 ? 0.93 : 1.06)}"/>`;
  };
  return `<pattern id="${id}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><rect width="${w}" height="${h}" fill="${shade(colour, 0.74)}"/>${[-h, 0, h].map((y) => `<g transform="translate(0 ${y})">${leg(1)}${leg(-1)}</g>`).join('')}</pattern>`;
}

// Seven stitches high and two thick, so that they can be read from the back of the studio.
const LETTERS = {
  A: '.kkkk. kk..kk kk..kk kkkkkk kk..kk kk..kk kk..kk', E: 'kkkkk kk... kk... kkkk. kk... kk... kkkkk', F: 'kkkkk kk... kk... kkkk. kk... kk... kk...',
  H: 'kk..kk kk..kk kk..kk kkkkkk kk..kk kk..kk kk..kk', I: 'kk kk kk kk kk kk kk', L: 'kk... kk... kk... kk... kk... kk... kkkkk',
  N: 'kk...kk kkk..kk kkkk.kk kk.kkkk kk..kkk kk...kk kk...kk', O: '.kkkk. kk..kk kk..kk kk..kk kk..kk kk..kk .kkkk.', R: 'kkkkk. kk..kk kk..kk kkkkk. kk.kk. kk..kk kk..kk',
  T: 'kkkkkk ..kk.. ..kk.. ..kk.. ..kk.. ..kk.. ..kk..', U: 'kk..kk kk..kk kk..kk kk..kk kk..kk kk..kk .kkkk.', Y: 'kk..kk kk..kk kk..kk .kkkk. ..kk.. ..kk.. ..kk..',
  '?': '.kkkk. kk..kk ....kk ...kk. ..kk.. ...... ..kk..', ' ': '.. .. .. .. .. .. ..',
};

/** Words as a knitting chart: seven rows of letters, where k is a stitch of the word and . is the background. */
export const chartOf = (words) => Array.from({ length: 7 }, (_, r) => [...words].map((letter) => LETTERS[letter].split(' ')[r]).join('.'));

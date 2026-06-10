/* Chess Quest — inline SVG chess piece sprite.
   Six hand-drawn shapes on a 45×45 viewBox; colors come from the CSS vars
   --pc-fill / --pc-stroke set by the .pc-w / .pc-b classes and piece themes,
   so one sprite serves both colors and every unlockable theme. */

(function () {
  const G = (inner) =>
    '<g fill="var(--pc-fill)" stroke="var(--pc-stroke)" stroke-width="1.7" ' +
    'stroke-linejoin="round" stroke-linecap="round">' + inner + '</g>';

  const BASE = '<path d="M11 39.5 C11 36.5 13 34.6 15.5 34.2 L29.5 34.2 C32 34.6 34 36.5 34 39.5 Z"/>';

  const SHAPES = {
    p: G(
      '<circle cx="22.5" cy="12" r="5.5"/>' +
      '<path d="M22.5 17.5 C18.5 17.5 16.5 21 18 25 C15 27.5 13.5 30.5 13.5 34.2 L31.5 34.2 C31.5 30.5 30 27.5 27 25 C28.5 21 26.5 17.5 22.5 17.5 Z"/>' +
      BASE
    ),
    r: G(
      '<path d="M11.5 9 L16.5 9 L16.5 12.5 L19.75 12.5 L19.75 9 L25.25 9 L25.25 12.5 L28.5 12.5 L28.5 9 L33.5 9 L33.5 16 L31 18.8 L31 30.5 L33.5 33.8 L33.5 34.2 L11.5 34.2 L11.5 33.8 L14 30.5 L14 18.8 L11.5 16 Z"/>' +
      '<path d="M10.5 39.5 L10.5 36.8 C10.5 35.4 11.5 34.4 13 34.2 L32 34.2 C33.5 34.4 34.5 35.4 34.5 36.8 L34.5 39.5 Z"/>'
    ),
    n: G(
      '<path d="M24 9.2 C30 10.5 33.5 15.5 34 22 C34.4 27.5 33.2 31.5 32.7 34.2 L15.5 34.2 C15.5 31 17.5 29.4 19.5 28 C21.5 26.6 23.2 25 23.7 22.5 C22 24.2 20 25.6 18 26.1 C15.4 26.8 13.3 25.5 12.3 23.4 C11.6 21.9 12.2 20.4 13.4 18.9 C15 16.9 17 14.4 18.5 12.3 C19.4 11 20.4 9.6 21.3 8.9 C21.9 9.8 22 10.9 21.9 11.7 C22.5 10.7 23.3 9.7 24 9.2 Z"/>' +
      '<circle cx="19.3" cy="17.2" r="1.25" fill="var(--pc-stroke)" stroke="none"/>' +
      BASE
    ),
    b: G(
      '<circle cx="22.5" cy="8" r="2.6"/>' +
      '<path d="M22.5 11.5 C27 14.5 29.8 18.5 29.8 23 C29.8 27.5 26.8 30.2 22.5 30.2 C18.2 30.2 15.2 27.5 15.2 23 C15.2 18.5 18 14.5 22.5 11.5 Z"/>' +
      '<path d="M22.5 16.5 L26.3 22.5" fill="none"/>' +
      '<path d="M14.5 30.2 L30.5 30.2 L29.5 34.2 L15.5 34.2 Z"/>' +
      BASE
    ),
    q: G(
      '<path d="M9.5 13.5 L14 27.5 L16 12.5 L20.5 26.5 L22.5 11 L24.5 26.5 L29 12.5 L31 27.5 L35.5 13.5 L32.5 31.5 L12.5 31.5 Z"/>' +
      '<circle cx="9.5" cy="11.5" r="1.9"/>' +
      '<circle cx="16" cy="9.5" r="1.9"/>' +
      '<circle cx="22.5" cy="8.5" r="1.9"/>' +
      '<circle cx="29" cy="9.5" r="1.9"/>' +
      '<circle cx="35.5" cy="11.5" r="1.9"/>' +
      '<path d="M12.5 31.5 L32.5 31.5 L31 34.2 L14 34.2 Z"/>' +
      BASE
    ),
    k: G(
      '<path d="M21 4.5 L24 4.5 L24 8 L27.5 8 L27.5 11 L24 11 L24 14.5 L21 14.5 L21 11 L17.5 11 L17.5 8 L21 8 Z"/>' +
      '<path d="M22.5 15.5 C28.5 15.5 32.3 18.8 32.8 23.5 C33.3 28.3 29.8 31.5 22.5 31.5 C15.2 31.5 11.7 28.3 12.2 23.5 C12.7 18.8 16.5 15.5 22.5 15.5 Z"/>' +
      '<path d="M22.5 17.5 L22.5 29.5 M15 23.5 L30 23.5" fill="none" stroke-width="1.3"/>' +
      '<path d="M12.5 31.5 L32.5 31.5 L31 34.2 L14 34.2 Z"/>' +
      BASE
    ),
  };

  function inject() {
    const div = document.createElement('div');
    div.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    div.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><defs>' +
      Object.keys(SHAPES).map((t) =>
        '<g id="cq-' + t + '">' + SHAPES[t] + '</g>').join('') +
      '</defs></svg>';
    document.body.appendChild(div);
  }

  if (document.body) inject();
  else document.addEventListener('DOMContentLoaded', inject);

  window.Pieces = {
    // type: p n b r q k — color: 'w' | 'b'
    html(type, color) {
      return '<svg viewBox="0 0 45 45" class="pc-' + color + '" aria-hidden="true">' +
        '<use href="#cq-' + type + '"/></svg>';
    },
  };
})();

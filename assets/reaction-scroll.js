const home = document.querySelector('.home-main');
const researchHeading = home.querySelector('#home-research-title');
const scene = home.querySelector('.reaction-scene');
const nitrogen = scene.querySelector('.reaction-nitrogen');
const ammonia = scene.querySelector('.reaction-ammonia');
const site = scene.querySelector('.reaction-site');
const bond = scene.querySelector('.reaction-bond');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const narrowLayout = window.matchMedia('(max-width: 760px)');

const clamp = (value) => Math.min(1, Math.max(0, value));
const mix = (start, end, progress) => start + (end - start) * progress;

function ease(start, end, progress) {
  const position = clamp((progress - start) / (end - start));
  return position * position * (3 - 2 * position);
}

function place(molecule, x, y, angle, scale, opacity) {
  molecule.style.left = `${x}%`;
  molecule.style.top = `${y}%`;
  molecule.style.setProperty('--angle', `${angle}deg`);
  molecule.style.setProperty('--scale', scale);
  molecule.style.opacity = opacity;
}

function draw() {
  const researchTop = window.scrollY + researchHeading.getBoundingClientRect().top;
  const animationEnd = Math.max(1, researchTop - document.documentElement.clientHeight * .9);
  const progress = clamp(window.scrollY / animationEnd);

  const approach = ease(.02, .43, progress);
  const orient = ease(.14, .43, progress);
  const adsorbed = ease(.32, .43, progress) * (1 - ease(.59, .72, progress));
  const release = ease(.60, .94, progress);

  // Coordinates use percentages of the uncropped Blender camera frame.
  const initialX = narrowLayout.matches ? 22.5 : 46;
  const initialY = narrowLayout.matches ? 27 : 20;
  place(nitrogen, mix(initialX, 53.3, approach), mix(initialY, 43.7, approach) + 4 * Math.sin(Math.PI * approach),
    101 * orient, mix(1, .88, orient), 1 - ease(.54, .64, progress));
  nitrogen.style.setProperty('--label-opacity', 1 - ease(.18, .34, progress));

  place(ammonia, mix(54, 81.3, release), mix(47.6, 27.4, release) + 3.6 * Math.sin(Math.PI * release),
    -27 * (1 - release), mix(.76, 1, release), ease(.55, .66, progress));
  ammonia.style.setProperty('--label-opacity', ease(.69, .91, progress));

  site.style.opacity = .64 * adsorbed;
  bond.style.opacity = adsorbed * (1 - ease(.54, .63, progress));
}

let assetsReady = false;
let frame = 0;

function scheduleDraw() {
  if (frame || scene.hidden) return;

  frame = window.requestAnimationFrame(() => {
    frame = 0;
    if (!scene.hidden) draw();
  });
}

function syncMotionPreference() {
  const enabled = assetsReady && !reducedMotion.matches;
  home.classList.toggle('is-animated', enabled);
  scene.hidden = !enabled;
  if (enabled) draw();
}

Promise.all([...scene.querySelectorAll('img')].map((image) => image.decode()))
  .then(() => {
    assetsReady = true;
    syncMotionPreference();
  })
  .catch(() => {
    // The full-resolution illustration remains visible if a layer cannot load.
  });

reducedMotion.addEventListener('change', syncMotionPreference);
window.addEventListener('scroll', scheduleDraw, { passive: true });
window.addEventListener('resize', scheduleDraw);
window.addEventListener('pageshow', scheduleDraw);

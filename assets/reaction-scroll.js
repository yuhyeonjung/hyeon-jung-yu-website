const scene = document.querySelector('.reaction-scene');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const narrowLayout = window.matchMedia('(max-width: 760px)');

// Coordinates are percentages of the Blender camera frame, including the two lattice sites.
const paths = {
  far: {
    entry: [58, 27],
    bindingPoint: [68.9, 44.7],
    releasePoint: [69.1, 46.8],
    nitrogenSize: .276,
    approach: [.08, .49],
    conversion: [.585, .665],
    products: [
      { destination: [70, 14], size: .46, departure: [.62, .96], arc: 2, angle: -29 },
      { destination: [92, 15.7], size: .30, departure: [.70, 1], arc: 3, angle: 26 },
    ],
  },
  near: {
    entry: [46, 20],
    mobileEntry: [22.5, 27],
    bindingPoint: [53.3, 43.7],
    releasePoint: [54.2, 48.6],
    nitrogenSize: .92,
    approach: [.02, .42],
    conversion: [.52, .61],
    products: [
      { destination: [82, 24.5], size: 1, departure: [.55, .98], arc: 4, angle: -27 },
      { destination: [87.6, 43.2], size: .68, departure: [.645, 1], arc: 2.5, angle: 22 },
    ],
  },
};

const branches = [...scene.querySelectorAll('.reaction-branch')].map((layer) => {
  const path = paths[layer.dataset.depth];
  return {
    path,
    nitrogen: layer.querySelector('.reaction-nitrogen'),
    site: layer.querySelector('.reaction-site'),
    bond: layer.querySelector('.reaction-bond'),
    products: [...layer.querySelectorAll('.reaction-ammonia')].map((molecule, index) => ({
      molecule,
      ...path.products[index],
    })),
  };
});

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

function drawBranch(branch, progress) {
  const { path, nitrogen, site, bond, products } = branch;
  const [approachStart, approachEnd] = path.approach;
  const [conversionStart, conversionEnd] = path.conversion;
  const approach = ease(approachStart, approachEnd, progress);
  const orient = ease(approachStart + .11, approachEnd, progress);
  const converted = ease(conversionStart, conversionEnd, progress);
  const bonded = ease(approachEnd - .10, approachEnd, progress) * (1 - converted);
  const [entryX, entryY] = narrowLayout.matches && path.mobileEntry ? path.mobileEntry : path.entry;
  const [bindX, bindY] = path.bindingPoint;

  place(nitrogen, mix(entryX, bindX, approach), mix(entryY, bindY, approach) + 3 * Math.sin(Math.PI * approach),
    101 * orient, path.nitrogenSize, 1 - converted);
  site.style.opacity = .64 * bonded;
  bond.style.opacity = bonded;

  const [releaseX, releaseY] = path.releasePoint;
  for (const { molecule, destination, size, departure, arc, angle } of products) {
    const [departureStart, departureEnd] = departure;
    const [endX, endY] = destination;
    const release = ease(departureStart, departureEnd, progress);
    const opacity = ease(departureStart - .035, departureStart + .06, progress);
    place(molecule, mix(releaseX, endX, release), mix(releaseY, endY, release) - arc * Math.sin(Math.PI * release),
      angle * (1 - release), size, opacity);
  }
}

function draw() {
  const page = document.documentElement;
  const scrollRange = page.scrollHeight - page.clientHeight;
  const progress = scrollRange > 0 ? clamp(window.scrollY / scrollRange) : 1;
  for (const branch of branches) drawBranch(branch, progress);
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

import r2Assets from './assets/r2-assets-manifest.json';

// Reuse the authored single-pose WebPs already loaded by the tactical renderer.
// Keep identity/selection on the SVG group and never let CDN status own a move.
const femaleIdle = r2Assets.assets['starAdventures.tactical.officerFemaleMvsV1'].url;
const maleIdle = r2Assets.assets['starAdventures.tactical.officerMaleMvsV1'].url;
export const officerIdleArt: Record<string, string> = {
  venn: femaleIdle, mira: femaleIdle,
  varela: maleIdle, solan: maleIdle, dorn: maleIdle, rhee: maleIdle,
};
const femaleWalk = r2Assets.assets['starAdventures.tactical.officerFemaleWalkV1'].url;
const maleWalk = r2Assets.assets['starAdventures.tactical.officerMaleWalkV1'].url;
export const officerWalkArt: Record<string,string> = {
  venn: femaleWalk, mira: femaleWalk,
  varela: maleWalk, solan: maleWalk, dorn: maleWalk, rhee: maleWalk,
};

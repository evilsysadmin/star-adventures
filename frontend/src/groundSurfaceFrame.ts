// Canonical SVG projection remains unchanged. The full-map frame derives
// from authored terrain dimensions; it is never a second movement grid.
export const GROUND_ISO_X=440;
export const GROUND_ISO_Y=52;
export const GROUND_TILE_HALF_WIDTH=40;
export const GROUND_TILE_HALF_HEIGHT=20;

export function groundSurfaceFrame(width:number,height:number){
  if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||
    width<3||height<3||width>100||height>100)
    throw new RangeError('Invalid ground surface frame');
  // 32/48 px of horizontal breathing room around the extreme true tile tips,
  // and enough vertical room to avoid cutting off the southern platform.
  const minX=GROUND_ISO_X-GROUND_TILE_HALF_WIDTH*height-32;
  const maxX=GROUND_ISO_X+GROUND_TILE_HALF_WIDTH*width+48;
  const top=0;
  const bottom=GROUND_ISO_Y+GROUND_TILE_HALF_HEIGHT*(width+height-1)+8;
  return {left:minX,top,width:maxX-minX,height:bottom-top};
}

// Away Team-style elevated framing: the follow camera stays far enough back
// that officers read as small figures inside a wide installation. These
// heights are SVG world units of the same canonical projection; changing
// them never alters tiles, routes or picking (the SVG CTM owns every pick).
export const GROUND_FULL_SURFACE_HEIGHT=640;
export const GROUND_FOLLOW_MIN_HEIGHT=500;
export const GROUND_FOLLOW_COMPACT_HEIGHT=620;
export const GROUND_SECTOR_COMPACT_HEIGHT=640;
// World units the portrait camera may rise above the map's top edge so the
// overlaid view bar and radio cover backdrop instead of the northern rows.
export const GROUND_COMPACT_HUD_INSET=110;
// Officer art is drawn smaller than the tile so buildings dominate the
// frame; hit targets and selection rings keep their canonical size.
export const GROUND_OFFICER_ART_SCALE=.6;

export function groundFollowCameraHeight(viewportHeight:number,mode:'desktop'|'compact'|'sector'){
  if(!Number.isFinite(viewportHeight)||viewportHeight<=0)
    throw new RangeError('Invalid ground viewport height');
  if(mode==='compact')return GROUND_FOLLOW_COMPACT_HEIGHT;
  if(mode==='sector')return GROUND_SECTOR_COMPACT_HEIGHT;
  // Desktop shows roughly 1.5 world units per CSS pixel of board height,
  // capped just below the complete map so following still pans.
  return Math.max(GROUND_FOLLOW_MIN_HEIGHT,
    Math.min(GROUND_FULL_SURFACE_HEIGHT-60,Math.round(viewportHeight/1.45)));
}
// Nameplates follow the scaled art (pivot at the feet, y=9; art top y=-72).
const scaledTop=(y:number)=>Math.round(9+(y-9)*GROUND_OFFICER_ART_SCALE);
export const GROUND_OFFICER_PLATES={
  art:{bodyTop:scaledTop(-72),plateY:scaledTop(-72)-2},
  proxy:{bodyTop:scaledTop(-30)-8,plateY:scaledTop(-30)-14},
} as const;

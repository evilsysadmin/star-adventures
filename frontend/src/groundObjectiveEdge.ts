type Point={x:number;y:number};
type Frame={left:number;top:number;width:number;height:number};
type Viewport={width:number;height:number};

// Project only an already discovered objective. The caller owns fog and
// mission truth. Return null for an onscreen target, invalid frame, or a
// viewport too small to contain the passive marker.
export function groundObjectiveEdge(target:Point,frame:Frame,viewport:Viewport){
 const {left,top,width,height}=frame;
 if(![target.x,target.y,left,top,width,height,viewport.width,viewport.height].every(Number.isFinite)||
    width<=0||height<=0||viewport.width<=0||viewport.height<=0)return null;
 if(target.x>=left&&target.x<=left+width&&target.y>=top&&target.y<=top+height)return null;
 const scale=Math.min(viewport.width/width,viewport.height/height);
 const marginX=48/scale,marginY=23/scale;
 // Avoid the top camera/briefing controls and lower command rail.
 const minX=left+marginX,maxX=left+width-marginX;
 const minY=top+Math.max(marginY,height*.22),maxY=top+height-Math.max(marginY,height*.25);
 if(minX>=maxX||minY>=maxY)return null;
 const cx=(minX+maxX)/2,cy=(minY+maxY)/2;
 const dx=target.x-cx,dy=target.y-cy;
 const t=Math.min(dx>0?(maxX-cx)/dx:dx<0?(minX-cx)/dx:Infinity,
   dy>0?(maxY-cy)/dy:dy<0?(minY-cy)/dy:Infinity);
 const x=cx+dx*t,y=cy+dy*t;
 return {x,y,scale:1/scale,angle:Math.atan2(target.y-y,target.x-x)*180/Math.PI};
}

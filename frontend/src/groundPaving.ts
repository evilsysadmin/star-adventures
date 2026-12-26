// Away Team-style modular paving: each walkable colony tile is a 4×4 grid
// of slabs with dark joints, a faint lit edge and a deterministic tone
// variation. Pure floor paint: no pick targets, collisions or fog reveal.
const local=(a:number,b:number)=>((a-b)*40).toFixed(1)+' '+((a+b-1)*20).toFixed(1);
export const groundSlabJoints=[1,2,3].map(k=>k/4).map(k=>
 'M'+local(k,0)+'L'+local(k,1)+'M'+local(0,k)+'L'+local(1,k)).join('');
const slab=(i:number,j:number)=>{
 const a=i/4,b=j/4,d=.25;
 return 'M'+local(a+.02,b+.02)+'L'+local(a+d-.02,b+.02)+'L'+local(a+d-.02,b+d-.02)+
  'L'+local(a+.02,b+d-.02)+'Z';
};
export const groundPavingTones=(x:number,y:number)=>{
 const light:string[]=[],dark:string[]=[];
 for(let i=0;i<4;i++)for(let j=0;j<4;j++){
  const h=((x*4+i)*73856093^(y*4+j)*19349663)>>>0;
  if(h%7===0)light.push(slab(i,j));
  else if(h%5===0)dark.push(slab(i,j));
 }
 return {light:light.join(''),dark:dark.join('')};
};
// Outside ground: deterministic gravel specks instead of a flat fill.
export const groundGravel=(x:number,y:number)=>Array.from({length:7},(_,n)=>{
 const h=((x*31+n*7)*2654435761^(y*17+n*13)*40503)>>>0;
 const a=.12+(h%997)/997*.76,b=.12+((h>>>10)%991)/991*.76;
 return {p:local(a,b).split(' ').map(Number),r:.8+(h%3)*.45,light:h%4===0};
});

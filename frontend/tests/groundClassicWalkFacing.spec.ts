import {expect,test,type Page} from '@playwright/test';

// Real captain -> transport -> landing in the DEFAULT classic mode.
test.use({storageState:{cookies:[],origins:[]}});

async function order(page:Page,cell:string){
 const target=page.getByTestId('ground-squad-board').locator('[data-cell-id="'+cell+'"]');
 await target.click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 await target.click({force:true});
}
// Sample the walking officer every frame: facing + atlas frame while moving.
async function sampleWalk(page:Page){
 return page.evaluate(()=>new Promise<{facings:string[];frames:number[]}>(resolve=>{
  const facings=new Set<string>(),frames=new Set<number>();
  let seen=false;const until=performance.now()+8000;
  const tick=()=>{
   const unit=document.querySelector('[data-testid="ground-unit-venn"]');
   if(unit?.getAttribute('data-walk-phase')==='moving'){
    seen=true;facings.add(unit.getAttribute('data-walk-facing')!);
    frames.add(Number(unit.getAttribute('data-walk-frame')));
   }else if(seen){resolve({facings:[...facings],frames:[...frames]});return;}
   if(performance.now()<until)requestAnimationFrame(tick);
   else resolve({facings:[...facings],frames:[...frames]});
  };
  requestAnimationFrame(tick);
 }));
}

for(const [width,height] of [[1280,850],[390,844]]){
 test('classic walk faces its direction (never backwards) and animates '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  const venn=page.getByTestId('ground-unit-venn');
  await expect(venn).toHaveAttribute('data-grid-x','4');
  await expect(venn).toHaveAttribute('data-walk-atlas-ready','true',{timeout:15_000});

  // 4,5 -> 2,5 goes screen-left: mirrored for the whole walk, real frames.
  const left=sampleWalk(page);
  await order(page,'2,5');
  await page.getByTestId('ground-squad-board').screenshot({path:'test-results/classic-walk-left-'+width+'.png'});
  const walkedLeft=await left;
  expect(walkedLeft.facings).toEqual(['left']);
  expect(walkedLeft.frames.length).toBeGreaterThan(2);
  await expect(venn).toHaveAttribute('data-grid-x','2');
  // Confirming leaves no stale preview on the cell the officer now occupies.
  await expect(page.getByTestId('ground-move-preview')).toHaveCount(0);
  // Arrival keeps the last facing instead of snapping back.
  await expect(venn).toHaveAttribute('data-walk-phase','idle');
  await expect(venn).toHaveAttribute('data-walk-facing','left');
  await expect(page.getByTestId('ground-officer-sprite-venn')).toHaveAttribute('transform','scale(-1 1)');

  // 2,5 -> 4,5 goes screen-right: unmirrored atlas.
  const right=sampleWalk(page);
  await order(page,'4,5');
  const walkedRight=await right;
  expect(walkedRight.facings).toEqual(['right']);
  await expect(venn).toHaveAttribute('data-walk-facing','right');
 });
}

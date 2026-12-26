import {expect,test,type Page} from '@playwright/test';

// Movement legibility: with an officer selected and standing, the reachable
// floor is highlighted. It must agree with the real order preview, never
// mark walls/stations, hide while walking and update after arrival.
test.use({storageState:{cookies:[],origins:[]}});

const cellsOf=async(page:Page)=>((await page.getByTestId('ground-walkable-area')
  .getAttribute('data-walkable-cells'))??'').split(' ').filter(Boolean);

for(const [width,height] of [[1280,850],[390,844]] as const)
test('reachable floor is highlighted, agrees with the order preview and refreshes after a walk '+width,async({page})=>{
 test.setTimeout(120_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 const area=page.getByTestId('ground-walkable-area');
 await expect(area).toHaveCount(1);
 const before=await cellsOf(page);
 expect(before).toContain('5,4');
 // Never a wall cell.
 const walls=await board.locator('polygon[data-ground-material="wallstone"]')
   .evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-cell-id')));
 expect(walls.length).toBeGreaterThan(0);
 for(const cell of before)expect(walls).not.toContain(cell);
 // Venn stands on her own cell: not a destination.
 const venn=page.getByTestId('ground-unit-venn');
 const start=await venn.getAttribute('data-grid-x')+','+await venn.getAttribute('data-grid-y');
 expect(before).not.toContain(start);
 if(width>=1000){
  // Desktop hover: every sampled highlighted cell previews as an allowed order.
  for(const cell of [before[0],before[Math.floor(before.length/2)],before.at(-1)!]){
   await board.locator('polygon[data-cell-id="'+cell+'"]').hover({force:true});
   await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview','allowed');
  }
  // Whole squad: one shared search, still agreeing with the order preview.
  await page.getByTestId('ground-select-all').click();
  await expect.poll(async()=>(await cellsOf(page)).join(' ')).not.toBe(before.join(' '));
  const squad=await cellsOf(page);
  for(const cell of squad)expect(walls).not.toContain(cell);
  for(const cell of [squad[0],squad.at(-1)!]){
   await board.locator('polygon[data-cell-id="'+cell+'"]').hover({force:true});
   await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview','allowed');
  }
  await page.keyboard.press('1');
  await expect.poll(async()=>(await cellsOf(page)).join(' ')).toBe(before.join(' '));
 }
 await page.screenshot({path:'test-results/ground-walkable-area-'+width+'.png'});
 // Walk: the highlight steps aside while moving, then reflects the new spot.
 const target=board.locator('polygon[data-cell-id="5,4"]');
 await target.click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 await target.click({force:true});
 await expect(venn).toHaveAttribute('data-walk-phase','moving',{timeout:8_000});
 await expect(area).toHaveCount(0);
 await expect(venn).toHaveAttribute('data-grid-x','5',{timeout:20_000});
 await expect(venn).toHaveAttribute('data-grid-y','4',{timeout:20_000});
 await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
 await expect(area).toHaveCount(1);
 const after=await cellsOf(page);
 expect(after).not.toContain('5,4');
 expect(after).toContain(start);
});

test('dispersed squad with all three selected still gets a reachable-floor grid that agrees with the preview',async({page})=>{
 test.setTimeout(120_000);
 await page.setViewportSize({width:1280,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 // Disperse: Dorn walks on his own (a real individual order).
 await page.keyboard.press('2');
 const dorn=page.getByTestId('ground-unit-dorn');
 const away=board.locator('polygon[data-cell-id="5,4"]');
 await away.click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 await away.click({force:true});
 await expect(dorn).toHaveAttribute('data-grid-x','5',{timeout:20_000});
 await expect(dorn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
 // All three: formation previews (several ms each) are sliced, then shown.
 await page.getByTestId('ground-select-all').click();
 const area=page.getByTestId('ground-walkable-area');
 await expect(area).toHaveCount(1,{timeout:10_000});
 const cells=await cellsOf(page);
 expect(cells.length).toBeGreaterThan(5);
 // Sample cells whose centre is really reachable by the pointer (not under
 // an officer sprite or HUD), as a player would hover them.
 const pointable=await page.evaluate(list=>list.filter(key=>{
  const node=document.querySelector('polygon[data-cell-id="'+key+'"]');
  if(!node)return false;
  const r=node.getBoundingClientRect();
  return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===node;
 }),cells);
 expect(pointable.length).toBeGreaterThan(2);
 for(const cell of [pointable[0],pointable[Math.floor(pointable.length/2)],pointable.at(-1)!]){
  await board.locator('polygon[data-cell-id="'+cell+'"]').hover();
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview','allowed');
 }
 await page.screenshot({path:'test-results/ground-walkable-area-formation-1280.png'});
});

test('while one officer walks, a standing teammate still shows where they can go',async({page})=>{
 test.setTimeout(90_000);
 await page.setViewportSize({width:1280,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 await page.keyboard.press('1');
 const area=page.getByTestId('ground-walkable-area');
 await expect(area).toHaveCount(1);
 const venn=page.getByTestId('ground-unit-venn');
 const start=await venn.getAttribute('data-grid-x')+','+await venn.getAttribute('data-grid-y');
 const [sx,sy]=start.split(',').map(Number);
 // The farthest pointer-reachable highlighted cell gives a long walk.
 const far=await page.evaluate(([list,x0,y0])=>(list as string[]).filter(key=>{
   const node=document.querySelector('polygon[data-cell-id="'+key+'"]');
   if(!node)return false;
   const r=node.getBoundingClientRect();
   return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===node;
 }).sort((a,b)=>{const [ax,ay]=a.split(',').map(Number),[bx,by]=b.split(',').map(Number);
   return (Math.abs(bx-(x0 as number))+Math.abs(by-(y0 as number)))-(Math.abs(ax-(x0 as number))+Math.abs(ay-(y0 as number)));})[0],
   [await cellsOf(page),sx,sy] as const);
 const target=board.locator('polygon[data-cell-id="'+far+'"]');
 await target.click();
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 await target.click();
 await expect(venn).toHaveAttribute('data-walk-phase','moving',{timeout:8_000});
 // Her own grid steps aside while she walks...
 await expect(area).toHaveCount(0);
 // ...but Dorn, standing, gets his grid during her walk. Venn's committed
 // destination is already occupied, so it is never offered to Dorn.
 await page.keyboard.press('2');
 await expect(area).toHaveCount(1);
 await expect(venn).toHaveAttribute('data-walk-phase','moving');
 const dornCells=await cellsOf(page);
 expect(dornCells.length).toBeGreaterThan(5);
 expect(dornCells).not.toContain(far);
 await page.screenshot({path:'test-results/ground-walkable-teammate-walking-1280.png'});
});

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

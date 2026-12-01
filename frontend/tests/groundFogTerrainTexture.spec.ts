import {expect,test,type Page} from '@playwright/test';

// Uncharted ground is textured terrain, but the texture is a single uniform
// pattern over exactly the unknown cells: it reveals nothing and never
// intercepts a command on the canonical grid.
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page){
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
}

const subpaths=(page:Page,id:string)=>page.getByTestId(id)
 .evaluate(node=>(node.getAttribute('d')??'').split('M').filter(Boolean).length);

for(const width of [390,1280]){
 test('fog terrain texture tracks unknown cells and never blocks orders '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height:850});
  await land(page);
  const board=page.getByTestId('ground-squad-board');
  const unknown=await board.locator('[data-fog-state="unknown"]').count();
  expect(unknown).toBeGreaterThan(50);
  for(const id of ['ground-undiscovered-terrain-texture','ground-undiscovered-terrain-specks']){
   const texture=page.getByTestId(id);
   await expect(texture).toHaveCSS('pointer-events','none');
   // Uniform pattern fills only, never per-cell variants that could hint terrain.
   await expect(texture).toHaveAttribute('fill',/^url\(#ground-undiscovered-(rocks|specks)\)$/);
   expect(await subpaths(page,id)).toBe(unknown);
  }
  // A real right-click order still lands on the canonical cell.
  await board.locator('[data-cell-id="5,4"]').click({button:'right'});
  const venn=page.getByTestId('ground-unit-venn');
  await expect(venn).toHaveAttribute('data-grid-x','5');
  await expect(venn).toHaveAttribute('data-grid-y','4');
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:25_000});
  // Exploration shrinks the textured shroud together with the fog itself.
  const after=await board.locator('[data-fog-state="unknown"]').count();
  expect(await subpaths(page,'ground-undiscovered-terrain-texture')).toBe(after);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

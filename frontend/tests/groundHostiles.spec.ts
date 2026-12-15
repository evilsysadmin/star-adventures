import {expect,test,type Page} from '@playwright/test';

// Authored hostile contacts stand on the real landing map. They are only
// drawn once in the squad's line of sight, block movement like the engine,
// and say what they are instead of a generic «Bloqueado».
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page,width:number,height:number){
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
}

for(const [width,height] of [[1280,850],[390,844]] as const)
test('hostile contact appears in sight, blocks orders and is named at '+width,async({page})=>{
  test.setTimeout(120_000);
  await land(page,width,height);
  const aegis=page.getByTestId('ground-hostile-aegis');
  // Out of sight at landing: no knowledge through fog.
  await expect(aegis).toHaveCount(0);
  await expect(page.getByTestId('ground-hostile-veil')).toHaveCount(0);
  // Venn walks east along the service corridor.
  await page.getByTestId('ground-select-venn').click();
  const board=page.getByTestId('ground-squad-board');
  const venn=page.getByTestId('ground-unit-venn');
  // In short legs: the phone camera follows Venn, so each step is on screen.
  // 10,5 is in sight of Aegis but outside its view cone (it faces west).
  for(const [x,y] of [[7,4],[10,5]]){
    const leg=board.locator('polygon[data-cell-id="'+x+','+y+'"]');
    await leg.click({force:true});
    await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
    await leg.click({force:true});
    await expect(venn).toHaveAttribute('data-grid-x',String(x),{timeout:20_000});
    await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
  }
  await expect(aegis).toHaveCount(1);
  await expect(aegis).toHaveAttribute('data-grid-x','11');
  await expect(aegis).toHaveAttribute('data-grid-y','3');
  // Its view cone is on the map: ahead (west) is watched, where Venn stands is not.
  const watch=page.getByTestId('ground-hostile-watch-aegis');
  const watched=((await watch.getAttribute('data-cells'))??'').split(' ');
  expect(watched).toEqual(expect.arrayContaining(['9,4','8,3','10,3','12,3']));
  expect(watched).not.toContain('10,5');
  expect(watched).not.toContain('11,3');
  await page.screenshot({path:'test-results/ground-hostile-cone-'+width+'.png'});
  // Its cell is never offered as reachable floor.
  const area=page.getByTestId('ground-walkable-area');
  await expect(area).toHaveCount(1);
  const cells=((await area.getAttribute('data-walkable-cells'))??'').split(' ');
  expect(cells).not.toContain('11,3');
  expect(cells).toContain('10,3');
  // Planning on the contact says what it is; confirming does not move Venn.
  const target=board.locator('polygon[data-cell-id="11,3"]');
  await target.click({force:true});
  const label=page.getByTestId('ground-move-preview-label');
  await expect(label).toContainText('Hostil · Incursor Aegis');
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview','blocked');
  await page.screenshot({path:'test-results/ground-hostile-aegis-'+width+'.png'});
  await target.click({force:true});
  await expect(page.getByTestId('ground-move-status')).toContainText('Incursor Aegis');
  await expect(venn).toHaveAttribute('data-grid-x','10');
  await expect(venn).toHaveAttribute('data-grid-y','5');
});

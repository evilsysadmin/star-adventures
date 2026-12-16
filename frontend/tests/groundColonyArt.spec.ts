import {expect,test,type Page} from '@playwright/test';
import {waitGroundBeats} from './fixtures/browserStartProfiles';

test.use({storageState:{cookies:[],origins:[]}});

async function orderCell(page:Page,x:number,y:number){
 const board=page.getByTestId('ground-squad-board');
 const at=await board.evaluate((element,{x,y})=>{
  const svg=element as SVGSVGElement,point=svg.createSVGPoint();
  point.x=440+(x-y)*40;point.y=52+(x+y)*20;
  const matrix=svg.getScreenCTM();
  if(!matrix)throw new Error('No surface picking transform');
  const screen=point.matrixTransform(matrix),rect=svg.getBoundingClientRect();
  return {x:screen.x-rect.left,y:screen.y-rect.top};
 },{x,y});
 await board.click({button:'right',position:at});
}

for(const width of [390,1280]){
 test('original colony set dressing obeys fog and leaves cell picking intact '+width,async({page})=>{
  test.setTimeout(110_000);
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({width,height:850});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  await expect(board).toBeVisible();
  await expect(page.getByTestId('ground-colony-floor')).toHaveCount(1);
  await expect(page.getByTestId('ground-colony-fixtures')).toHaveCount(1);
  // Floor-level metal seams are derived from solid walls and real paths.
  await expect(page.getByTestId('ground-colony-corridor-rims')).toHaveCount(1);
  await expect(page.getByTestId('ground-corridor-rim-5,6-south')).toHaveAttribute('data-fog','visible');
  await expect(page.getByTestId('ground-corridor-rim-5,6-north')).toHaveCount(0);
  const courtInlay=page.getByTestId('ground-corridor-deck-3,4-to-4,4');
  await expect(courtInlay).toHaveAttribute('data-fog','visible');
  await expect(courtInlay.locator('path').first()).toHaveAttribute('stroke-width','17');
  await expect(courtInlay.locator('path').first()).toHaveAttribute('stroke-linecap','butt');
  await expect(page.getByTestId('ground-corridor-deck-9,4-to-9,5')).toHaveCount(0);
  await expect(page.getByTestId('ground-dressing-4,4')).toHaveAttribute('data-fog','visible');
  await expect(page.getByTestId('ground-dressing-9,4')).toHaveCount(0);
  await expect(page.getByTestId('ground-cargo-10,2')).toHaveCount(0);
  await page.getByTestId('ground-camera-toggle').click();
  if(width<=520)await page.getByTestId('ground-map-sector').selectOption('all');
  await board.screenshot({path:'test-results/away-colony-initial-'+width+'.png'});
  // At its post Aegis watches every way east, and a walk stops where it is
  // seen: Venn reads it with her scanner from 8,4, the team holds while it
  // walks its round (beat 4), and she crosses to 10,5 unseen.
  const venn=page.getByTestId('ground-unit-venn');
  await orderCell(page,8,4);
  await expect(venn).toHaveAttribute('data-grid-x','8',{timeout:18_000});
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:18_000});
  await waitGroundBeats(page,3);
  await orderCell(page,10,5);
  await expect(venn).toHaveAttribute('data-grid-x','10');
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:18_000});
  await expect(page.getByTestId('ground-dressing-9,4')).toHaveAttribute('data-fog','visible');
  await expect(page.getByTestId('ground-corridor-deck-9,4-to-9,5')).toHaveAttribute('data-fog','visible');
  await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-y','5');
  await expect(page.getByTestId('ground-cargo-10,2')).toHaveCount(1);
  await board.screenshot({path:'test-results/away-colony-discovered-'+width+'.png'});
  await orderCell(page,4,5);
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:18_000});
  await expect(page.getByTestId('ground-dressing-9,4')).toHaveAttribute('data-fog','remembered');
  await expect(page.getByTestId('ground-dressing-9,4'))
    .toHaveCSS('opacity','0.68');
  await expect(page.getByTestId('ground-corridor-deck-9,4-to-9,5')).toHaveAttribute('data-fog','remembered');
  await page.reload();
  await expect(page.getByTestId('ground-dressing-9,4')).toHaveAttribute('data-fog','remembered');
  await expect(page.getByTestId('ground-corridor-deck-9,4-to-9,5')).toHaveAttribute('data-fog','remembered');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}

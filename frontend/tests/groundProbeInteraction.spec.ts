import {expect, test} from '@playwright/test';
import {freshCaptainStorageState,legacyDiagnosticsStorageState} from './fixtures/browserStartProfiles';

test.use({storageState:legacyDiagnosticsStorageState});

async function moveOnGround(page: import('@playwright/test').Page, x: number, y: number) {
  const board = page.getByTestId('ground-squad-board');
  const position = await board.evaluate((element, cell) => {
    const svg = element as SVGSVGElement;
    const point = svg.createSVGPoint();
    point.x = 440 + (cell.x - cell.y) * 40;
    point.y = 52 + (cell.x + cell.y) * 20;
    const matrix = svg.getScreenCTM();
    if (!matrix) throw new Error('No ground camera projection');
    const pixel = point.matrixTransform(matrix);
    const rect = svg.getBoundingClientRect();
    return {x: pixel.x - rect.left, y: pixel.y - rect.top};
  }, {x,y});
  await board.click({position,button:'right'});
}

for (const width of [390,1280]) {
  test('real selected scientist investigates the ground probe, persists finding and leaves campaign anchor intact at '+width+'px',async({page})=>{
    test.setTimeout(85_000);
    await page.setViewportSize({width,height:850});
    await page.goto('/');
    await expect(page.getByTestId('explore-right')).toBeVisible({timeout:15000});
    await page.getByTestId('explore-right').click();
    await page.getByTestId('explore-forward').click();
    await page.getByTestId('explore-right').click();
    await page.getByTestId('explore-use').click();
    await page.getByTestId('transport-confirm').click();
    await expect(page.getByTestId('explore-area')).toContainText('Superficie');
    await expect(page.getByTestId('ground-squad-board')).toBeVisible();

    const inspect = page.getByTestId('ground-inspect-probe');
    await expect(inspect).toBeDisabled();
    await expect(page.getByTestId('away-finding')).toContainText('Sonda pendiente');

    // The operator's actual cell matters, not the classic group anchor.
    await page.getByTestId('ground-select-dorn').click();
    await moveOnGround(page,4,3);
    await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-y','3');
    await expect(inspect).toBeEnabled();
    await inspect.click();
    await expect(page.getByTestId('ground-probe-status')).toContainText('Kael Dorn: ciencia 1/5');
    await expect(page.getByTestId('away-finding')).toContainText('Investigación insuficiente');
    await expect(page.getByTestId('explore-heading')).toContainText('4:5');

    // Nara is a real scientist. Moving her to another adjacent cell allows
    // success without borrowing a skill across the squad.
    await page.getByTestId('ground-select-venn').click();
    await expect(inspect).toBeDisabled();
    await moveOnGround(page,5,2);
    await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','5');
    await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-y','2');
    await inspect.click();
    await expect(page.getByTestId('ground-probe-status')).toContainText('Nara Venn: firma mineral registrada');
    await expect(page.getByTestId('away-finding')).toContainText('Sonda investigada: firma mineral registrada');
    await expect(page.getByTestId('explore-heading')).toContainText('4:5');
    await page.getByTestId('ground-squad-board').screenshot({path:'test-results/ground-probe-'+width+'.png'});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);

    await page.reload();
    await expect(page.getByTestId('ground-squad-board')).toBeVisible();
    await expect(page.getByTestId('ground-unit-venn')).toHaveAttribute('data-grid-x','5');
    await expect(page.getByTestId('ground-unit-dorn')).toHaveAttribute('data-grid-y','3');
    await expect(page.getByTestId('away-finding')).toContainText('Sonda investigada: firma mineral registrada');
    await expect(page.getByTestId('explore-heading')).toContainText('4:5');
    await page.getByTestId('ground-inspect-probe').click();
    await expect(page.getByTestId('ground-probe-status')).toContainText('ya fue investigada');
  });
}


test.describe('fresh continuous surface',()=>{
 test.use({storageState:freshCaptainStorageState()});
 for(const width of [390,1280]){
 test('realtime station button matches actual fractional arrival at '+width+'px',async({page})=>{
  test.setTimeout(85000);
  await page.setViewportSize({width,height:850});
  await page.goto('/');
  // Same real captain deployment as the continuous-runtime browser journey.
  await expect(page.getByTestId('captain-controls')).toBeVisible();
  await page.getByTestId('captain-transport').click();
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board')).toBeVisible();
  await page.locator('.ground-squad-instructions summary').click();
  const toggle=page.getByTestId('ground-realtime-toggle');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  await page.getByTestId('ground-select-venn').click();
  const inspect=page.getByTestId('ground-inspect-probe');
  const officer=page.getByTestId('ground-unit-venn');
  await expect(inspect).toBeDisabled();
  await moveOnGround(page,4.34,3.2);
  await expect(officer).toHaveAttribute('data-walk-phase','moving');
  await expect(inspect).toBeDisabled();
  await expect(officer).toHaveAttribute('data-walk-phase','idle',{timeout:10000});
  await expect(inspect).toBeDisabled();
  await moveOnGround(page,4.14,3);
  await expect(inspect).toBeEnabled({timeout:10000});
  await expect(officer).toHaveAttribute('data-walk-phase','idle');
  const x=Number(await officer.getAttribute('data-world-x'));
  const y=Number(await officer.getAttribute('data-world-y'));
  expect(Math.hypot(x-4,y-3)).toBeGreaterThan(.01);
  expect(Math.hypot(x-4,y-3)).toBeLessThanOrEqual(.2);
  await page.screenshot({path:'test-results/ground-realtime-probe-ready-'+width+'.png'});
  await inspect.click();
  await expect(page.getByTestId('away-finding')).toContainText('Sonda investigada: firma mineral registrada');
  await expect(page.getByTestId('explore-heading')).toContainText('4:5');
 });
}
});

test.describe('contextual station controls',()=>{
 test.use({storageState:freshCaptainStorageState()});
 for(const width of [390,1280]){
  test('station context selects specialist and uses real probe after approach '+width,async({page})=>{
   test.setTimeout(100000);
   await page.setViewportSize({width,height:850});
   await page.goto('/');
   await page.getByTestId('captain-transport').click({timeout:25000});
   await page.getByTestId('transport-confirm').click();
   await expect(page.getByTestId('ground-squad-board')).toBeVisible();
   await page.getByTestId('ground-select-all').click();
   const face=page.getByTestId('ground-waypoint-metal-face-probe');
   await expect(face).toBeVisible();
   // Passive SVG art: use its projected screen point via the board.
   const board=page.getByTestId('ground-squad-board');
   const b=await board.boundingBox(),f=await face.boundingBox();
   if(!b||!f)throw Error('Missing station projection');
   await board.click({position:{x:f.x+f.width/2-b.x,y:f.y+f.height/2-b.y}});
   // Primary click is the station disclosure; right click remains movement.
   const panel=page.getByTestId('ground-station-context');
   await expect(panel).toBeVisible();
   await expect(panel).toContainText('Nara Venn');
   await expect(page.getByTestId('ground-station-use')).toBeDisabled();
   await page.screenshot({path:'test-results/ground-station-context-group-'+width+'.png'});
   await page.getByTestId('ground-station-select-specialist').click();
   await expect(page.getByTestId('ground-select-venn')).toHaveAttribute('aria-pressed','true');
   await expect(page.getByTestId('ground-station-use')).toBeEnabled();
   await page.screenshot({path:'test-results/ground-station-context-ready-'+width+'.png'});
   // The active card must not cover the main objective or be covered by
   // another HUD control; check actual browser geometry and picking.
   const objective=page.getByTestId('surface-primary-objective');
   await expect(objective).toBeVisible();
   const panelBox=await panel.boundingBox(), objectiveBox=await objective.boundingBox();
   if(!panelBox||!objectiveBox)throw Error('Missing station or objective geometry');
   expect(panelBox.x+panelBox.width<=objectiveBox.x||objectiveBox.x+objectiveBox.width<=panelBox.x||
     panelBox.y+panelBox.height<=objectiveBox.y||objectiveBox.y+objectiveBox.height<=panelBox.y).toBe(true);
   expect(await page.getByTestId('ground-station-use').evaluate(el=>{
     const r=el.getBoundingClientRect();
     return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
   })).toBe(true);
   if(width===390)await expect(page.locator('.ground-squad-instructions')).toBeHidden();
   await page.getByTestId('ground-station-use').click();
   await expect(page.getByTestId('ground-probe-status')).toContainText('Nara Venn: firma mineral registrada',{timeout:20000});
   await expect(panel).toHaveCount(0);
   await expect(page.getByTestId('explore-heading')).toContainText('4:5');
   await page.reload();
   await expect(page.getByTestId('away-finding')).toContainText('Sonda investigada: firma mineral registrada');
  });
 }
});

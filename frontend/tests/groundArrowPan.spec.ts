import {expect,test} from '@playwright/test';

// Real captain -> transport -> landing; real keyboard arrows over the board.
test.use({storageState:{cookies:[],origins:[]}});

const box=async(board:import('@playwright/test').Locator)=>
  (await board.getAttribute('viewBox'))!.split(' ').map(Number);

for(const [width,height] of [[1280,850],[1920,926]]){
 test('arrow keys pan the camera over discovered ground only, C recentres '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
  const venn=page.getByTestId('ground-unit-venn');
  const vennX=await venn.getAttribute('data-grid-x');
  const start=await box(board);
  expect(await board.getAttribute('data-camera-pan')).toBe('0,0');

  // Find a direction in which discovered ground extends past the view; the
  // view moves there and nothing in the game does.
  const opposite:Record<string,string>={ArrowLeft:'ArrowRight',ArrowRight:'ArrowLeft',ArrowUp:'ArrowDown',ArrowDown:'ArrowUp'};
  let dir='';
  for(const key of Object.keys(opposite)){
   await page.keyboard.press(key);
   if((await box(board)).join()!==start.join()){dir=key;break;}
  }
  if(!dir){
   // Wide screens may already show every discovered tile: then there is
   // nothing to inspect and the camera rightly stays put.
   const [vx,vy,vw,vh]=await box(board);
   const outside=await board.evaluate((root,[vx,vy,vw,vh])=>{
    const unknown=new Set([...root.querySelectorAll('[data-fog-state="unknown"]')]
      .map(cell=>cell.getAttribute('data-fog-cell')));
    return [...root.querySelectorAll('polygon[data-cell-id]')]
     .map(cell=>cell.getAttribute('data-cell-id')!).filter(id=>!unknown.has(id))
     .filter(id=>{const [x,y]=id.split(',').map(Number);
      const px=440+(x-y)*40,py=52+(x+y)*20;
      return px<vx||px>vx+vw||py<vy||py>vy+vh;});
   },[vx,vy,vw,vh]);
   expect(outside).toEqual([]);
   expect(await board.getAttribute('data-camera-pan')).toBe('0,0');
   return;
  }
  await expect(venn).toHaveAttribute('data-grid-x',vennX!);
  await expect(page.getByTestId('ground-select-venn')).toHaveAttribute('aria-pressed','true');
  await page.screenshot({path:'test-results/ground-arrow-pan-'+width+'.png'});

  // Holding far beyond the explored ground stops at its edge (no fog peeking)
  // and the opposite key responds at once (no dead accumulated pan).
  for(let i=0;i<40;i++)await page.keyboard.press(dir);
  const edge=await box(board);
  await page.keyboard.press(dir);
  expect(await box(board)).toEqual(edge);
  await page.keyboard.press(opposite[dir]);
  expect((await box(board)).join()).not.toBe(edge.join());

  // C recentres on the crew.
  await page.keyboard.press('c');
  await expect(board).toHaveAttribute('data-camera-pan','0,0');
  expect(await box(board)).toEqual(start);
 });
}

import {expect,test,type Page} from '@playwright/test';

// Real captain -> transport -> landing. The paved plaza must read as a
// bright, sunlit floor (Away Team look), not a night-dark deck: measured on
// actual rendered pixels, against the same frame with the filter removed.
test.use({storageState:{cookies:[],origins:[]}});

async function meanLuma(page:Page,clip:{x:number;y:number;width:number;height:number}){
 const png=(await page.screenshot({clip})).toString('base64');
 return page.evaluate(async src=>{
  const img=new Image();img.src='data:image/png;base64,'+src;await img.decode();
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
  const g=c.getContext('2d')!;g.drawImage(img,0,0);
  const d=g.getImageData(0,0,c.width,c.height).data;let sum=0;
  for(let i=0;i<d.length;i+=4)sum+=.2126*d[i]+.7152*d[i+1]+.0722*d[i+2];
  return sum/(d.length/4);
 },png);
}

for(const [width,height] of [[1280,850],[390,844]]){
 test('landing plaza is sunlit pavement, officers keep their own values '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
  await expect(page.getByTestId('ground-colony-floor')).toHaveAttribute('data-lighting','sunlit');
  // A bare, explored, walkable plaza tile (no station, no officer on it).
  const tile=board.locator('[data-testid="ground-dressing-5,5"]');
  await expect(tile).toHaveCount(1);
  await page.waitForTimeout(400);
  const box=(await tile.boundingBox())!;
  const clip={x:box.x+box.width*.3,y:box.y+box.height*.3,width:box.width*.4,height:box.height*.4};
  const venn=(await page.getByTestId('ground-unit-venn').boundingBox())!;
  const vennClip={x:venn.x+venn.width*.35,y:venn.y+venn.height*.2,width:venn.width*.3,height:venn.height*.3};
  const sunlit=await meanLuma(page,clip);
  const officerSunlit=await meanLuma(page,vennClip);
  await page.screenshot({path:'test-results/ground-sunlit-plaza-'+width+'.png'});
  await page.addStyleTag({content:'[data-testid="ground-colony-floor"]{filter:none!important}'});
  await page.waitForTimeout(200);
  const night=await meanLuma(page,clip);
  const officerNight=await meanLuma(page,vennClip);
  expect(sunlit).toBeGreaterThan(night*1.25);
  expect(sunlit).toBeGreaterThan(95);
  // The light is on the floor only: officers are not washed out.
  expect(Math.abs(officerSunlit-officerNight)).toBeLessThan(6);
 });
}

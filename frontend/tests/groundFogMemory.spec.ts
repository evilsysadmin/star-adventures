import {expect,test,type Page} from '@playwright/test';
import {focusGroundOfficer,orderGroundOfficer,waitForAegisRound,waitGroundBeats} from './fixtures/browserStartProfiles';

// Discovered terrain is never forgotten when the squad moves: it only turns
// grey. Grey terrain shows WHAT is there, never WHO is there now.
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page,width:number,height:number){
  await page.setViewportSize({width,height});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
}
const cell=(page:Page,x:number,y:number)=>
  page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="'+x+','+y+'"]');

// Records, on every animation frame of the walk, which cells are still
// unknown (black). Memory never regresses: a cell that left the unknown set
// may never re-enter it, neither mid-walk nor on arrival.
async function walkRecordingFog(page:Page,x:number,y:number){
  const venn=page.getByTestId('ground-unit-venn');
  await cell(page,x,y).click({force:true});
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
  await page.evaluate(()=>{
    const w=window as typeof window&{__fogFrames?:string[][];__fogStop?:boolean};
    w.__fogFrames=[];w.__fogStop=false;
    const sample=()=>{
      w.__fogFrames!.push([...document.querySelectorAll('[data-fog-state="unknown"]')]
        .map(node=>node.getAttribute('data-fog-cell')??''));
      if(!w.__fogStop)requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  await cell(page,x,y).click({force:true});
  await expect(venn).toHaveAttribute('data-grid-x',String(x),{timeout:20_000});
  await expect(venn).toHaveAttribute('data-grid-y',String(y));
  await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
  await page.waitForTimeout(200);
  return page.evaluate(()=>{
    const w=window as typeof window&{__fogFrames?:string[][];__fogStop?:boolean};
    w.__fogStop=true;return w.__fogFrames!;
  });
}

for(const [width,height] of [[1280,850],[390,844]] as const){
test('terrain seen while walking stays remembered, never black again at '+width,async({page})=>{
  test.setTimeout(120_000);
  await land(page,width,height);
  await page.getByTestId('ground-select-venn').click();
  const frames=[...await walkRecordingFog(page,7,4),...await walkRecordingFog(page,9,4)];
  expect(frames.length).toBeGreaterThan(10);
  const forgotten:string[]=[];
  for(let i=1;i<frames.length;i++){
    const before=new Set(frames[i-1]);
    for(const id of frames[i])if(!before.has(id))forgotten.push('frame '+i+': '+id);
  }
  expect(forgotten).toEqual([]);
  // The walk did discover terrain.
  expect(frames.at(-1)!.length).toBeLessThan(frames[0].length);
});

test('a remembered cell does not tell who stands on it now at '+width,async({page})=>{
  test.setTimeout(120_000);
  await land(page,width,height);
  const aegis=page.getByTestId('ground-hostile-aegis');
  await page.getByTestId('ground-select-venn').click();
  // Past Aegis during its round (a walk stops where it is seen), then the
  // team holds until it is back at its post, in sight of Venn at 10,5 and
  // outside its west-facing view cone: no contact.
  await walkRecordingFog(page,7,4);
  await walkRecordingFog(page,8,4);
  await waitForAegisRound(page);
  await walkRecordingFog(page,10,5);
  await orderGroundOfficer(page,'mira',5,4);
  await waitGroundBeats(page,1);
  await expect(aegis).toHaveCount(1);
  await expect(aegis).toHaveAttribute('data-grid-x','11');
  await expect(aegis).not.toHaveAttribute('data-sensed','true');
  await expect(page.getByTestId('ground-combat-hud')).toHaveCount(0);
  // It holds its post for four beats; when it walks north the corridor is
  // free and Venn steps back west, out of sight and of her scanner's four
  // cells: the raider's cell is only remembered.
  await waitForAegisRound(page);
  await focusGroundOfficer(page,'venn');
  await walkRecordingFog(page,7,4);
  const board=page.getByTestId('ground-squad-board');
  await expect(board.locator('[data-fog-cell="11,3"]')).toHaveAttribute('data-fog-state','remembered');
  await expect(aegis).toHaveCount(0);
  // The phone camera follows Venn: show the whole known map first.
  if(width<=520){
    await page.getByTestId('ground-camera-toggle').click();
    await page.getByTestId('ground-map-sector').selectOption('all');
  }
  // Planning onto that grey cell answers like unreachable floor, unnamed.
  await cell(page,11,3).click({force:true});
  const label=page.getByTestId('ground-move-preview-label');
  await expect(label).toHaveCount(1);
  await expect(label).not.toContainText('Hostil');
  await expect(label).not.toContainText('Aegis');
  await cell(page,11,3).click({force:true});
  await expect(page.getByTestId('ground-move-status')).not.toContainText('Aegis');
  await expect(board).not.toContainText('Incursor Aegis');
  await page.screenshot({path:'test-results/ground-fog-memory-'+width+'.png'});
});
}

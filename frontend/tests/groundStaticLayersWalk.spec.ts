import {expect,test} from '@playwright/test';

// While an officer walks, the board animates ~60 frames/s but the fog only
// changes when the walker crosses into a new tile. The heavy map layers must
// re-render on those tile crossings, not on every animation commit.
test.use({storageState:{cookies:[],origins:[]}});

type Probe={__layerRenders:Record<string,number>;__commits:number};
const LAYERS=['GroundColonyFloor','GroundColonyWalls','GroundColonyFixtures','GroundCurbPlanters'];

test('walking re-renders the static map layers per tile crossed, not per frame',async({page})=>{
 test.setTimeout(120_000);
 await page.addInitScript((layers:string[])=>{
  const w=window as unknown as Probe&{__REACT_DEVTOOLS_GLOBAL_HOOK__?:unknown};
  w.__layerRenders={};w.__commits=0;
  type Fiber={type?:unknown;child:Fiber|null;sibling:Fiber|null;alternate:Fiber|null;memoizedProps:unknown};
  const visit=(fiber:Fiber|null)=>{
   for(let f=fiber;f;f=f.sibling){
    const name=typeof f.type==='function'?(f.type as {name?:string}).name:undefined;
    // A fiber that actually re-rendered received a new props object.
    if(name&&layers.includes(name)&&(!f.alternate||f.alternate.memoizedProps!==f.memoizedProps))
     w.__layerRenders[name]=(w.__layerRenders[name]||0)+1;
    visit(f.child);
   }
  };
  w.__REACT_DEVTOOLS_GLOBAL_HOOK__={
   supportsFiber:true,isDisabled:false,renderers:new Map(),
   inject(){return 1;},checkDCE(){},onScheduleFiberRoot(){},onCommitFiberUnmount(){},onPostCommitFiberRoot(){},
   onCommitFiberRoot(_id:number,root:{current:Fiber}){w.__commits++;visit(root.current.child);},
  };
 },LAYERS);
 await page.setViewportSize({width:1280,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 await page.waitForTimeout(800);
 const venn=page.getByTestId('ground-unit-venn');
 await page.keyboard.press('1');
 const target=board.locator('polygon[data-cell-id="5,4"]');
 await target.click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 const before=await page.evaluate(()=>{const w=window as unknown as Probe;return {renders:{...w.__layerRenders},commits:w.__commits};});
 await target.click({force:true});
 await expect(venn).toHaveAttribute('data-walk-phase','moving',{timeout:8_000});
 await expect(venn).toHaveAttribute('data-grid-x','5',{timeout:20_000});
 await expect(venn).toHaveAttribute('data-grid-y','4',{timeout:20_000});
 await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
 const after=await page.evaluate(()=>{const w=window as unknown as Probe;return {renders:{...w.__layerRenders},commits:w.__commits};});
 const commits=after.commits-before.commits;
 // The walk is genuinely animated frame by frame...
 expect(commits).toBeGreaterThanOrEqual(10);
 for(const layer of LAYERS){
  const renders=(after.renders[layer]||0)-(before.renders[layer]||0);
  // ...the fog really changed (the layer did update)...
  expect(renders,layer+' updated as fog changed').toBeGreaterThan(0);
  // ...but only on tile crossings, not on every animation commit
  // (before memoization: one render per commit).
  expect(renders,layer+' renders vs '+commits+' commits').toBeLessThanOrEqual(commits/2);
 }
});

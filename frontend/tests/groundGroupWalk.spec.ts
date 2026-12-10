import { expect, test, type Page } from '@playwright/test';

// Classic mode: an accepted whole-squad or formation order must be seen as a
// walk — every officer that changes cell walks at the same time, along a
// route, and arrives (no teleport).

// Captain landing UI, not the legacy diagnostics default of the CI config.
test.use({storageState:{cookies:[],origins:[]}});

const IDS=['venn','dorn','mira'];

async function land(page:Page,width:number){
  await page.setViewportSize({width,height:width<500?844:850});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await page.getByTestId('captain-transport').click({timeout:25_000});
  await page.getByTestId('transport-confirm').click();
  await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
}

async function cellsOfGrid(page:Page){
  const area=page.getByTestId('ground-walkable-area');
  await expect(area).toHaveCount(1,{timeout:10_000});
  return (await area.getAttribute('data-walkable-cells'))!.split(' ').filter(Boolean);
}

// Pointer-reachable cells, farthest from the given cell first.
async function farCells(page:Page,cells:string[],from:string){
  const [fx,fy]=from.split(',').map(Number);
  const pointable=await page.evaluate(list=>list.filter(key=>{
    const node=document.querySelector('polygon[data-cell-id="'+key+'"]');
    if(!node)return false;
    const r=node.getBoundingClientRect();
    return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===node;
  }),cells);
  pointable.sort((a,b)=>{
    const [ax,ay]=a.split(',').map(Number),[bx,by]=b.split(',').map(Number);
    return (Math.abs(bx-fx)+Math.abs(by-fy))-(Math.abs(ax-fx)+Math.abs(ay-fy));
  });
  expect(pointable.length).toBeGreaterThan(0);
  return pointable;
}
async function farCell(page:Page,cells:string[],from:string){
  return (await farCells(page,cells,from))[0];
}
// First far candidate whose real hover preview promises simultaneous movement.
// A legal formation may leave followers already occupying their ideal slots.
async function allowedFar(page:Page,cells:string[],from:string){
  for(const cell of (await farCells(page,cells,from)).slice(0,12)){
    await page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="'+cell+'"]').hover();
    const preview=page.getByTestId('ground-move-preview');
    await expect(preview).toHaveCount(1);
    if(await preview.getAttribute('data-preview')==='allowed' &&
      await preview.getByTestId('ground-move-preview-path').count()>=2)return cell;
  }
  throw new Error('No allowed formation target with at least two moving officers');
}

async function gridOf(page:Page,id:string){
  const unit=page.getByTestId('ground-unit-'+id);
  return await unit.getAttribute('data-grid-x')+','+await unit.getAttribute('data-grid-y');
}

// Samples every animation frame until all officers are idle again.
async function watchWalk(page:Page){
  return page.evaluate(ids=>new Promise<{maxTogether:number;moved:string[];frames:number}>(resolve=>{
    const moved=new Set<string>(); let maxTogether=0, frames=0, idleFrames=0;
    const start=performance.now();
    const tick=()=>{
      frames++;
      const moving=ids.filter(id=>document.querySelector('[data-testid="ground-unit-'+id+'"]')
        ?.getAttribute('data-walk-phase')==='moving');
      moving.forEach(id=>moved.add(id));
      maxTogether=Math.max(maxTogether,moving.length);
      idleFrames=moving.length?0:idleFrames+1;
      if((moved.size&&idleFrames>5)||performance.now()-start>15_000)
        return resolve({maxTogether,moved:[...moved],frames});
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }),IDS);
}

async function planAndConfirm(page:Page,cell:string,midShot?:string){
  const target=page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="'+cell+'"]');
  await target.click();
  await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
  const watching=watchWalk(page);
  await target.click();
  if(midShot){
    // Visual QA evidence: the squad mid-walk, routes still drawn.
    await expect(page.locator('[data-walk-phase="moving"]').first()).toBeVisible();
    await page.screenshot({path:midShot});
  }
  return watching;
}

for(const width of [1280,390]){
  test('whole squad and formation orders walk every officer together at '+width,async({page})=>{
    test.setTimeout(120_000);
    await land(page,width);
    // 1) Whole squad (shared anchor): everybody walks at once, then arrives.
    await page.getByTestId('ground-select-all').click();
    const before=Object.fromEntries(await Promise.all(IDS.map(async id=>[id,await gridOf(page,id)])));
    const wholeGrid=await cellsOfGrid(page);
    const far=await farCell(page,wholeGrid,before.venn);
    const whole=await planAndConfirm(page,far,'test-results/ground-group-walk-mid-'+width+'.png');
    const after=Object.fromEntries(await Promise.all(IDS.map(async id=>[id,await gridOf(page,id)])));
    const relocated=IDS.filter(id=>before[id]!==after[id]);
    expect(relocated.length).toBeGreaterThanOrEqual(2);
    expect(whole.moved.sort()).toEqual([...relocated].sort());
    expect(whole.maxTogether).toBeGreaterThanOrEqual(2);
    expect(whole.frames).toBeGreaterThan(10);
    for(const id of IDS)
      await expect(page.getByTestId('ground-unit-'+id)).toHaveAttribute('data-walk-phase','idle');
    await page.screenshot({path:'test-results/ground-group-walk-'+width+'.png'});

    // 2) Dispersed formation: Venn walks alone, then all three regroup.
    await page.getByTestId('ground-select-venn').click();
    const solo=await farCell(page,await cellsOfGrid(page),after.venn);
    const alone=await planAndConfirm(page,solo);
    expect(alone.moved).toEqual(['venn']);
    await page.getByTestId('ground-select-all').click();
    const mid=Object.fromEntries(await Promise.all(IDS.map(async id=>[id,await gridOf(page,id)])));
    const regroup=await allowedFar(page,wholeGrid.filter(cell=>!Object.values(mid).includes(cell)),mid.venn);
    const preview=page.getByTestId('ground-move-preview');
    const planned=(await preview.getByTestId('ground-move-preview-slot')
      .evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-cell')))).sort();
    expect(planned.length).toBeGreaterThanOrEqual(2);
    const formation=await planAndConfirm(page,regroup);
    const end=Object.fromEntries(await Promise.all(IDS.map(async id=>[id,await gridOf(page,id)])));
    const changed=IDS.filter(id=>mid[id]!==end[id]);
    expect(changed.length).toBeGreaterThanOrEqual(2);
    expect(changed.map(id=>end[id]).sort()).toEqual(planned);
    expect(formation.moved.sort()).toEqual([...changed].sort());
    expect(formation.maxTogether).toBeGreaterThanOrEqual(2);
  });
}

for(const width of [1280,390])
test('planning a whole-squad order previews every officer route and arrival slot at '+width,async({page})=>{
  test.setTimeout(90_000);
  await land(page,width);
  await page.getByTestId('ground-select-all').click();
  const before=Object.fromEntries(await Promise.all(IDS.map(async id=>[id,await gridOf(page,id)])));
  const grid=await cellsOfGrid(page);
  const far=await farCell(page,grid,before.venn);
  const target=page.getByTestId('ground-squad-board').locator('polygon[data-cell-id="'+far+'"]');
  await target.click();
  const preview=page.getByTestId('ground-move-preview');
  await expect(preview).toHaveAttribute('data-preview-mode','planned');
  const paths=preview.getByTestId('ground-move-preview-path');
  const slots=preview.getByTestId('ground-move-preview-slot');
  expect(await paths.count()).toBeGreaterThanOrEqual(2);
  const planned=(await slots.evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-cell')))).sort();
  await page.screenshot({path:'test-results/ground-group-preview-'+width+'.png'});
  // The preview is the truth: confirming lands every walker on its slot.
  await target.click();
  for(const id of IDS)
    await expect(page.getByTestId('ground-unit-'+id)).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
  const after=await Promise.all(IDS.map(id=>gridOf(page,id)));
  const moved=IDS.filter((id,i)=>before[id]!==after[i]).map(id=>after[IDS.indexOf(id)]).sort();
  expect(planned).toEqual(moved);
});

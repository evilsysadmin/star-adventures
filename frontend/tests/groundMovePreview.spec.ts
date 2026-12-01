import {expect,test,type Page} from '@playwright/test';

// Real captain -> transport -> landing; real mouse hover over canonical cells.
test.use({storageState:{cookies:[],origins:[]}});

async function land(page:Page){
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 return board;
}

for(const width of [1280,1920]){
 test('hovering with a selected officer previews the order: green route, red when impossible '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height:width===1920?926:850});
  const board=await land(page);
  await expect(page.getByTestId('ground-select-venn')).toHaveAttribute('aria-pressed','true');
  const venn=page.getByTestId('ground-unit-venn');
  const before=await venn.getAttribute('data-grid-x');

  // Reachable free floor: green target and a green route from the officer.
  await board.locator('[data-cell-id="2,5"]').hover({force:true});
  const preview=page.getByTestId('ground-move-preview');
  await expect(preview).toHaveAttribute('data-preview','allowed');
  await expect(page.getByTestId('ground-move-preview-target')).toHaveAttribute('fill','#5fd88f');
  await expect(page.getByTestId('ground-move-preview-path')).toHaveCount(1);
  await expect(board).toHaveAttribute('data-hover-action','allowed');
  await page.screenshot({path:'test-results/ground-move-preview-allowed-'+width+'.png'});
  // Hover alone never moves anyone.
  await expect(venn).toHaveAttribute('data-grid-x',before!);

  // A wall: red target, no route, not-allowed cursor.
  // Pick a wall cell actually on screen whose center reaches the board.
  const point=await board.evaluate(root=>{
    for(const cell of root.querySelectorAll<SVGPolygonElement>('polygon[data-ground-material="wallstone"]')){
      const r=cell.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      if(x<10||y<10||x>innerWidth-10||y>innerHeight-10)continue;
      const hit=document.elementFromPoint(x,y);
      if(hit&&root.contains(hit)&&!hit.closest('[data-officer-id]'))return {x,y,id:cell.getAttribute('data-cell-id')};
    }
    return null;
  });
  expect(point).not.toBeNull();
  await page.mouse.move(point!.x,point!.y);
  await expect(preview).toHaveAttribute('data-preview','blocked');
  await expect(page.getByTestId('ground-move-preview-target')).toHaveAttribute('fill','#ff5a4f');
  await expect(page.getByTestId('ground-move-preview-path')).toHaveCount(0);
  await expect(board).toHaveAttribute('data-hover-action','blocked');
  await page.screenshot({path:'test-results/ground-move-preview-blocked-'+width+'.png'});

  // Leaving the map clears the hover preview.
  await page.mouse.move(2,2);
  await expect(preview).toHaveCount(0);

  // First click PLANS: route + label stay shown, nobody moves.
  const target=board.locator('[data-cell-id="2,5"]');
  await target.click({force:true});
  await page.mouse.move(2,2);
  await expect(preview).toHaveAttribute('data-preview-mode','planned');
  await expect(preview).toHaveAttribute('data-preview','allowed');
  await expect(page.getByTestId('ground-move-preview-label')).toContainText('Mover');
  await expect(venn).toHaveAttribute('data-grid-x',before!);
  await page.screenshot({path:'test-results/ground-move-planned-'+width+'.png'});
  // Esc cancels the plan; still nobody moved.
  await page.keyboard.press('Escape');
  await expect(preview).toHaveCount(0);
  await expect(venn).toHaveAttribute('data-grid-x',before!);
  await expect(page.getByTestId('ground-select-venn')).toHaveAttribute('aria-pressed','true');
  // Plan again, then a second click on the shown target executes it.
  await target.click({force:true});
  await expect(preview).toHaveAttribute('data-preview-mode','planned');
  await target.click({force:true});
  await expect(venn).toHaveAttribute('data-grid-x','2',{timeout:10_000});
 });
}

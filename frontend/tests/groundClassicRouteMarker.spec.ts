import {expect,test} from '@playwright/test';

// Away Team feedback: after confirming an order, the route still to walk and
// its destination stay on the map until the officer actually arrives.
test.use({storageState:{cookies:[],origins:[]}});

for(const [width,height] of [[1280,850],[390,844]] as const)
test('a confirmed order shows the remaining route and destination until arrival '+width,async({page})=>{
 test.setTimeout(120_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 const route=page.getByTestId('ground-classic-route');
 await expect(route).toHaveCount(0);
 const venn=page.getByTestId('ground-unit-venn');
 const target=board.locator('polygon[data-cell-id="5,4"]');
 await target.click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 await target.click({force:true});
 await expect(venn).toHaveAttribute('data-walk-phase','moving',{timeout:8_000});
 await expect(route).toHaveAttribute('data-officer','venn');
 await expect(route).toHaveAttribute('data-destination','5,4');
 const remaining=async()=>((await route.locator('polyline').first().getAttribute('points'))??'').trim().split(/\s+/).length;
 const early=await remaining();
 expect(early).toBeGreaterThanOrEqual(2);
 await page.screenshot({path:'test-results/ground-classic-route-'+width+'.png'});
 // The line is consumed as the officer walks.
 await expect.poll(remaining,{timeout:15_000}).toBeLessThan(early);
 await expect(venn).toHaveAttribute('data-grid-x','5',{timeout:20_000});
 await expect(venn).toHaveAttribute('data-grid-y','4',{timeout:20_000});
 await expect(route).toHaveCount(0);
});

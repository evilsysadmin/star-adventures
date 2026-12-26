import {expect,test} from '@playwright/test';

// The crew rail tells, per officer, whether they are on the way and where.
test.use({storageState:{cookies:[],origins:[]}});

for(const [width,height] of [[1280,850],[390,844]] as const)
test('crew rail shows the live destination of a walking officer '+width,async({page})=>{
 test.setTimeout(120_000);
 await page.setViewportSize({width,height});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 const heading=page.getByTestId('ground-crew-heading-venn');
 await expect(heading).toHaveCount(0);
 const venn=page.getByTestId('ground-unit-venn');
 const target=board.locator('polygon[data-cell-id="5,4"]');
 await target.click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 await target.click({force:true});
 await expect(venn).toHaveAttribute('data-walk-phase','moving',{timeout:8_000});
 await expect(heading).toHaveAttribute('data-destination','5,4');
 await expect(heading).toContainText('En marcha → 5:4');
 // Teammates who are standing still keep showing their position.
 await expect(page.getByTestId('ground-crew-heading-dorn')).toHaveCount(0);
 await page.screenshot({path:'test-results/ground-crew-heading-'+width+'.png'});
 await expect(venn).toHaveAttribute('data-walk-phase','idle',{timeout:20_000});
 await expect(heading).toHaveCount(0);
 await expect(page.getByTestId('ground-select-venn')).toContainText('5:4');
});

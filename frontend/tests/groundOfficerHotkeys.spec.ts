import {expect,test} from '@playwright/test';

// Real captain -> transport -> landing. Away Team-style number keys pick an
// officer; Shift adds/removes; the selection drives the same real orders.
test.use({storageState:{cookies:[],origins:[]}});

test('keys 1-3 select each officer, Shift+key adds and removes, typing never steals them',async({page})=>{
 test.setTimeout(90_000);
 await page.setViewportSize({width:1280,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board.locator('polygon[data-cell-id]')).toHaveCount(216);
 const pressed=async()=>{
  const out:string[]=[];
  for(const id of ['venn','dorn','mira'])
   if(await page.getByTestId('ground-select-'+id).getAttribute('aria-pressed')==='true')out.push(id);
  return out;
 };
 // Badges show the binding on desktop.
 await expect(page.getByTestId('ground-hotkey-venn')).toHaveText('1');
 await expect(page.getByTestId('ground-hotkey-mira')).toHaveText('3');
 await page.keyboard.press('2');
 await expect.poll(pressed).toEqual(['dorn']);
 await page.keyboard.press('Shift+Digit3');
 await expect.poll(pressed).toEqual(['dorn','mira']);
 await page.keyboard.press('Shift+Digit2');
 await expect.poll(pressed).toEqual(['mira']);
 await page.keyboard.press('1');
 await expect.poll(pressed).toEqual(['venn']);
 // A selects the whole team (same as «Todos»); Shift+A is not a binding.
 await expect(page.getByTestId('ground-hotkey-all')).toHaveText('A');
 await page.keyboard.press('a');
 await expect.poll(pressed).toEqual(['venn','dorn','mira']);
 await page.keyboard.press('1');
 await page.keyboard.press('Shift+KeyA');
 await expect.poll(pressed).toEqual(['venn']);
 // A real order now goes to the hotkey-selected officer only.
 const dorn=page.getByTestId('ground-unit-dorn');
 const before=[await dorn.getAttribute('data-grid-x'),await dorn.getAttribute('data-grid-y')];
 await page.keyboard.press('2');
 await expect.poll(pressed).toEqual(['dorn']);
 const venn=page.getByTestId('ground-unit-venn');
 const vennBefore=[await venn.getAttribute('data-grid-x'),await venn.getAttribute('data-grid-y')];
 const target=board.locator('polygon[data-cell-id="5,4"]');
 await target.click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 await target.click({force:true});
 await expect(dorn).toHaveAttribute('data-grid-x','5',{timeout:15_000});
 await expect(dorn).toHaveAttribute('data-grid-y','4',{timeout:15_000});
 expect(before).not.toEqual(['5','4']);
 expect([await venn.getAttribute('data-grid-x'),await venn.getAttribute('data-grid-y')]).toEqual(vennBefore);
 await page.screenshot({path:'test-results/ground-officer-hotkeys-1280.png'});
});

test('phones keep the compact crew rail: no keyboard badges at 390',async({page})=>{
 test.setTimeout(90_000);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click({timeout:25_000});
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board').locator('polygon[data-cell-id]')).toHaveCount(216);
 await expect(page.getByTestId('ground-hotkey-venn')).toBeHidden();
 await expect(page.getByTestId('ground-hotkey-all')).toBeHidden();
 await expect(page.getByTestId('ground-select-venn')).toBeVisible();
 await page.screenshot({path:'test-results/ground-officer-hotkeys-390.png'});
});

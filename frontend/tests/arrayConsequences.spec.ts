import {expect,test} from '@playwright/test';
import {completedArrayStorageState,completedRescueStorageState} from './fixtures/browserStartProfiles';

// What was decided in the outer array opens a different nonviolent order in
// the border dispute, after the captain had already stepped between the ships.
for(const [route,width,station,order,other,ending] of [
 ['research',390,'science','present-samples','open-shelter','Paz negociada'],
 ['life-support',1280,'comms','open-shelter','present-samples','Civiles en el refugio'],
] as const)
test.describe('after '+route,()=>{
 test.use({storageState:completedArrayStorageState(route)});
 test('the array outcome changes the border dispute and survives F5 at '+width,async({page})=>{
  test.setTimeout(90_000);
  await page.setViewportSize({width,height:844});
  await page.goto('/');
  await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
  await expect(page.getByTestId('outer-array-order')).toContainText(route==='research'
   ?'Ciencia podrá usarlas':'Comunicaciones ya puede ofrecerlo');
  await page.screenshot({path:'test-results/array-hint-'+width+'.png'});
  await page.getByTestId('captain-tactical').click();
  await page.getByTestId('choice-intercept').click();
  await page.getByTestId('game-journal-close').click();
  await page.reload();
  await expect(page.getByTestId('outer-array-order')).toContainText('ya puede',{timeout:25_000});
  await page.getByTestId('captain-'+station).click();
  const choice=page.getByTestId('choice-'+order);
  await expect(choice).toContainText('ARRAY');
  await expect(page.getByTestId('choice-'+other)).toHaveCount(0);
  await choice.scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-results/array-order-'+width+'.png'});
  await choice.click();
  await expect(page.getByTestId('ending')).toContainText(ending);
  await page.screenshot({path:'test-results/array-ending-'+width+'.png'});
  await page.reload();
  await page.getByTestId('game-journal-toggle').click({timeout:25_000});
  await expect(page.getByTestId('ending')).toContainText(ending);
  // A closed dispute no longer advertises an order that cannot be given.
  await expect(page.getByTestId('outer-array-order')).not.toContainText('En la frontera');
  // A new campaign forgets the array along with the order it had opened.
  const restart=page.locator('.restart-button');
  await restart.click();
  await expect(restart).toContainText('Confirmar');
  await restart.click();
  await expect(page.getByTestId('outer-array-order')).toHaveCount(0);
  await page.getByTestId('captain-tactical').click();
  await page.getByTestId('choice-intercept').click();
  await page.getByTestId('game-journal-close').click();
  await page.getByTestId('captain-'+station).click();
  await expect(page.getByTestId('console-locked')).toBeVisible();
  await expect(page.getByTestId('choice-'+order)).toHaveCount(0);
 });
});

test.describe('with the array still undecided',()=>{
 test.use({storageState:completedRescueStorageState()});
 test('neither order is offered',async({page})=>{
  // Two station visits after a cold start exceed the 30 s default on CI.
  test.setTimeout(90_000);
  await page.goto('/');
  await page.getByTestId('captain-tactical').click({timeout:25_000});
  await page.getByTestId('choice-intercept').click();
  await page.getByTestId('game-journal-close').click();
  for(const [station,order] of [['science','present-samples'],['comms','open-shelter']]){
   await page.getByTestId('captain-'+station).click();
   await expect(page.getByTestId('console-locked')).toBeVisible();
   await expect(page.getByTestId('choice-'+order)).toHaveCount(0);
   await page.getByTestId('game-journal-close').click();
  }
 });
});

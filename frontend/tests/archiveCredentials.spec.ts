import {expect,test,type Page} from '@playwright/test';
import {identifiedGearStorageState} from './fixtures/browserStartProfiles';

// The access datapad taken from the Veil agent, once identified aboard, lets
// an officer without technical training process the K-47 sensor archive.
test.use({storageState:identifiedGearStorageState(['access-datapad'])});

const history=(page:Page)=>page.evaluate(()=>{
 const raw=JSON.parse(localStorage.getItem('shadowops.star-adventures.outpost-orders.v1')||'{}');
 return (raw.actions??[]).filter((a:{incidentId?:string})=>a.incidentId==='field-core-extracted');
});

for(const width of [390,1280])
test('Dorn processes the archive with the datapad credentials at '+width,async({page})=>{
 test.setTimeout(120_000);
 await page.setViewportSize({width,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('captain-transport').click();
 await expect(page.getByTestId('transport-gear')).toContainText('archivo de sensores');
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 await expect(board).toBeVisible();
 await page.getByTestId('ground-select-dorn').click();
 await expect(page.getByTestId('ground-select-dorn')).toHaveAttribute('aria-pressed','true');
 await page.waitForTimeout(300);
 const face=page.getByTestId('ground-waypoint-metal-face-sensor-vault');
 await expect(face).toBeVisible();
 const b=(await board.boundingBox())!,f=(await face.boundingBox())!;
 await board.click({position:{x:f.x+f.width/2-b.x,y:f.y+f.height/2-b.y}});
 const context=page.getByTestId('ground-station-context');
 await expect(context).toBeVisible();
 await expect(page.getByTestId('ground-station-credentials')).toContainText('cualquier oficial');
 await expect(context).toContainText('Operador: Kael Dorn');
 await page.screenshot({path:'test-results/archive-credentials-'+width+'.png'});
 // Without the datapad this very order is refused (sensorCoreRecovery.spec).
 await page.getByTestId('ground-station-use').click();
 await expect(page.getByTestId('ground-current-notice')).toContainText('Archivo procesado',{timeout:20_000});
 await expect.poll(async()=>(await history(page)).length).toBe(2);
 const actions=await history(page);
 expect(actions[0]).toMatchObject({type:'record',public:false,witnesses:['dorn']});
 await page.reload();
 await expect(board).toBeVisible({timeout:25_000});
 expect(await history(page)).toEqual(actions);
});

import {test,expect} from '@playwright/test';
import {stepMiraAside} from './fixtures/browserStartProfiles';
import type {Page} from '@playwright/test';
import {testGLB,publishedManifest} from './fixtures/k47TestGlb';

test.use({storageState:{cookies:[],origins:[]}});

async function runFixture(page:Page,input:unknown){
  await page.evaluate(value=>{
    (window as typeof window & {
      __k47AssetProbeInput?:unknown;__k47AssetProbe?:unknown
    }).__k47AssetProbeInput=value;
    delete (window as typeof window & {__k47AssetProbe?:unknown}).__k47AssetProbe;
  },input);
  await page.addScriptTag({type:'module',url:'/tests/fixtures/k47ArtBrowserProbe.ts'});
  await expect.poll(async()=>page.evaluate(()=>
    (window as typeof window & {__k47AssetProbe?:unknown}).__k47AssetProbe),
    {timeout:20000}).not.toBeUndefined();
  return page.evaluate(()=>
    (window as typeof window & {__k47AssetProbe?:unknown}).__k47AssetProbe);
}
for(const width of [390,1280]){
 test('actual authenticated R2 GLB is parsed and bounded by real blocked terrain '+width,
 async({page})=>{
  test.setTimeout(100_000);
  await page.setViewportSize({width,height:850});
  const body=testGLB();
  const {manifest,url}=publishedManifest(body);
  let requests=0;
  await page.route(url,route=>{
    requests++;
    return route.fulfill({status:200,contentType:'model/gltf-binary',
      headers:{'access-control-allow-origin':'*'},body});
  });
  await page.goto('/');
  const result=await runFixture(page,{
    manifest,explored:['3,7','4,7','5,7','6,7','7,7']
  }) as {loaded:string[];failed:string[];meshCount:number;
    disposeWorked:boolean;error?:string};
  expect(result.error).toBeUndefined();
  expect(result.loaded).toEqual(['south-industrial-shell']);
  expect(result.failed).toEqual([]);
  expect(result.meshCount).toBeGreaterThanOrEqual(1);
  expect(result.disposeWorked).toBe(true);
  expect(requests).toBe(1);
  // The test does not mutate the active episode. Normal gameplay remains
  // available after the isolated art probe.
  await expect(page.getByTestId('captain-controls')).toBeVisible();
 });
}
test('undiscovered art does not fetch, invalid CDN response is fallback',async({page})=>{
 test.setTimeout(100_000);
 const body=testGLB(),{manifest,url}=publishedManifest(body);
 let requests=0;
 await page.route(url,route=>{
   requests++;
   return route.fulfill({status:503,body:'unavailable'});
 });
 await page.goto('/');
 const hidden=await runFixture(page,{
   manifest,explored:['3,7','4,7','5,7','6,7']
 }) as {loaded:string[];failed:string[];meshCount:number;error?:string};
 expect(hidden.error).toBeUndefined();
 expect(hidden.loaded).toEqual([]);
 expect(hidden.failed).toEqual([]);
 expect(requests).toBe(0);
 // Reload is necessary because an ES-module script with the same URL only
 // executes once in a browser document; the new run is a distinct page.
 await page.reload();
 const failed=await runFixture(page,{
   manifest,explored:['3,7','4,7','5,7','6,7','7,7']
 }) as {loaded:string[];failed:string[];meshCount:number;error?:string};
 expect(failed.error).toBeUndefined();
 expect(failed.loaded).toEqual([]);
 expect(failed.failed).toEqual(['south-industrial-shell']);
 expect(requests).toBe(1);
});

for(const width of [390,1280]){
 test('dev art candidate renders in the REAL landing canvas before R2 publication '+width,
 async({page})=>{
  test.setTimeout(125_000);
  await page.setViewportSize({width,height:850});
  const body=testGLB(),{manifest,url}=publishedManifest(body);
  // Only the development server consumes this override. It must still pass
  // the exact production SHA, R2 origin, footprint and fog gates.
  await page.addInitScript(value=>{
    (window as typeof window & {__k47ArtPreviewManifest?:unknown})
      .__k47ArtPreviewManifest=value;
  },manifest);
  let requests=0;
  await page.route(url,route=>{
    requests++;
    return route.fulfill({status:200,contentType:'model/gltf-binary',
      headers:{'access-control-allow-origin':'*'},body});
  });
  await page.goto('/');
  await page.getByTestId('captain-transport').click();
  await page.getByTestId('transport-confirm').click();
  const board=page.getByTestId('ground-squad-board');
  const court=page.getByTestId('ground-landing-court-3d');
  await expect(court).toHaveAttribute('data-published-art-slots','1');
  await expect(court).toHaveAttribute('data-renderer-state','ready',{timeout:20000});
  // Actually explore the front of the south shell instead of inventing
  // exploration state or bypassing the normal fog.
  await stepMiraAside(page);
  await board.locator('[data-cell-id="5,6"]').click({button:'right'});
  await expect(court).toHaveAttribute('data-authored-art-ready',
    'south-industrial-shell',{timeout:35000});
  await expect(court).toHaveAttribute('data-authored-art-state','ready');
  // The new contiguous SVG factory is the genuine visual fallback for
  // exactly these blocked wall cells. The verified GLB must REPLACE it,
  // never stack another opaque building on top.
  await expect(board.getByTestId('ground-south-industrial-wing'))
    .toHaveCSS('opacity','0');
  expect(requests).toBeGreaterThanOrEqual(1);
  await expect(board.locator('[data-cell-id]')).toHaveCount(216);
  await board.screenshot({path:'test-results/k47-authored-preview-'+width+'.png'});
  await page.reload();
  await expect(court).toHaveAttribute('data-authored-art-ready',
    'south-industrial-shell',{timeout:35000});
  await expect(board.locator('[data-cell-id]')).toHaveCount(216);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    .toBe(true);
 });
}

test('live published K-47 falls back to normal scenery during public R2 outage',async({page})=>{
 test.setTimeout(110_000);
 await page.setViewportSize({width:390,height:850});
 let failedRequests=0;
 await page.route('https://pub-0e83bbe83562412182441ed82173d704.r2.dev/environment/*.glb',route=>{
   failedRequests++;
   return route.fulfill({status:503,body:'CDN unavailable'});
 });
 await page.goto('/');
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 const board=page.getByTestId('ground-squad-board');
 const court=page.getByTestId('ground-landing-court-3d');
 await expect(court).toHaveAttribute('data-published-art-slots','3');
 await stepMiraAside(page);
 await board.locator('[data-cell-id="5,6"]').click({button:'right'});
 await expect(page.getByTestId('ground-unit-venn'))
   .toHaveAttribute('data-grid-y','6',{timeout:35000});
 await expect.poll(()=>failedRequests,{timeout:40000}).toBeGreaterThan(0);
 await expect(court).not.toHaveAttribute('data-authored-art-ready',/south-industrial-shell/);
 await expect(board.getByTestId('ground-south-industrial-wing')).toHaveCSS('opacity','1');
 await expect(board.locator('[data-cell-id]')).toHaveCount(216);
 await page.reload();
 await expect(board.getByTestId('ground-south-industrial-wing')).toHaveCSS('opacity','1');
 await expect(board.locator('[data-cell-id]')).toHaveCount(216);
});

test('invalid dev art preview is ignored instead of blanking the landing',async({page})=>{
 const body=testGLB(),{manifest}=publishedManifest(body);
 manifest.slots[0].asset!.url='https://invalid.example/not-authorized.glb';
 await page.addInitScript(value=>{
   (window as typeof window & {__k47ArtPreviewManifest?:unknown})
     .__k47ArtPreviewManifest=value;
 },manifest);
 await page.route('**/environment/*.glb',route=>
   route.abort('failed'));
 await page.goto('/');
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 const court=page.getByTestId('ground-landing-court-3d');
 // An invalid development override must fall back to the real published
 // manifest, not silently disable/replace the verified production art.
 await expect(court).toHaveAttribute('data-published-art-slots','3');
 await expect(court).toHaveAttribute('data-authored-art-ready','');
 // With actual GLB network errors, existing scenery must remain visible.
 // Invalid art must never blank the real connected industrial facility.
 await expect(page.getByTestId('ground-south-industrial-wing'))
   .toHaveCSS('opacity','1');
 await expect(page.getByTestId('ground-squad-board')
   .locator('[data-cell-id]')).toHaveCount(216);
});

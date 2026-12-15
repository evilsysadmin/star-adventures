import {expect,test,type Page} from '@playwright/test';

// Real Web Audio with a listener on what is actually started: each sound must
// follow something that really happened, and nothing plays before a gesture.
test.use({storageState:{cookies:[],origins:[]}});
type Heard={contexts:number;notes:number[];loops:number;stopped:number};

async function listen(page:Page){
 await page.addInitScript(()=>{
  const heard={contexts:0,notes:[] as number[],loops:0,stopped:0};
  Object.assign(window,{heard});
  const Real=window.AudioContext;
  window.AudioContext=class extends Real{constructor(){super();heard.contexts++;}};
  const set=AudioParam.prototype.setValueAtTime;
  AudioParam.prototype.setValueAtTime=function(value,at){
   (this as AudioParam&{first?:number}).first??=value;return set.call(this,value,at);};
  const start=OscillatorNode.prototype.start;
  OscillatorNode.prototype.start=function(at){
   heard.notes.push((this.frequency as AudioParam&{first?:number}).first!);start.call(this,at);};
  const play=AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start=function(){if(this.loop)heard.loops++;play.call(this);};
  const stop=AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.stop=function(at){heard.stopped++;stop.call(this,at);};
 });
}
const heard=(page:Page)=>page.evaluate(()=>(window as unknown as {heard:Heard}).heard);
const count=async(page:Page,hertz:number)=>(await heard(page)).notes.filter(note=>note===hertz).length;
const ORDER=520,TRANSPORT=120,ALERT=392;

test('the bridge hums, transport and accepted orders are audible, and F5 is silent',async({page})=>{
 test.setTimeout(120_000);
 await listen(page);
 await page.setViewportSize({width:390,height:844});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 expect(await heard(page)).toEqual({contexts:0,notes:[],loops:0,stopped:0});
 // Opening a station starts the hum; only the order itself is confirmed.
 await page.getByTestId('captain-science').click();
 await expect.poll(async()=>(await heard(page)).loops).toBe(1);
 expect(await count(page,ORDER)).toBe(0);
 await page.getByTestId('choice-scan').click();
 expect(await count(page,ORDER)).toBe(1);
 await page.getByTestId('game-journal-close').click();
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-decline').click();
 expect(await count(page,TRANSPORT)).toBe(0);
 await page.getByTestId('captain-transport').click();
 await page.getByTestId('transport-confirm').click();
 await expect(page.getByTestId('ground-squad-board')).toBeVisible();
 await expect.poll(()=>count(page,TRANSPORT)).toBe(1);
 expect(await heard(page)).toMatchObject({contexts:1,loops:1,stopped:1});
 // A route is only planned on the first tap: it sounds when it is accepted.
 await page.getByTestId('ground-select-venn').click();
 const board=page.getByTestId('ground-squad-board');
 const floor=(x:number,y:number)=>board.locator('polygon[data-cell-id="'+x+','+y+'"]');
 await floor(7,4).click({force:true});
 await expect(page.getByTestId('ground-move-preview')).toHaveAttribute('data-preview-mode','planned');
 expect(await count(page,ORDER)).toBe(1);
 await floor(7,4).click({force:true});
 await expect.poll(()=>count(page,ORDER)).toBe(2);
 expect(await count(page,ALERT)).toBe(0);
 await page.reload();
 await expect(board).toBeVisible({timeout:25_000});
 expect(await heard(page)).toEqual({contexts:0,notes:[],loops:0,stopped:0});
});

test('the hum has its own option and mute silences everything',async({page})=>{
 // A cold start plus a reload exceed the 30 s default on CI.
 test.setTimeout(90_000);
 await listen(page);
 await page.setViewportSize({width:1280,height:850});
 await page.goto('/');
 await expect(page.getByTestId('captain-controls')).toBeVisible({timeout:25_000});
 await page.getByTestId('game-menu-open').click();
 await expect.poll(async()=>(await heard(page)).loops).toBe(1);
 await page.getByTestId('game-audio').click();
 await page.screenshot({path:'test-results/game-sound-options-1280.png'});
 await page.getByTestId('game-ambience').uncheck();
 await expect.poll(async()=>(await heard(page)).stopped).toBe(1);
 await page.getByTestId('game-ambience').check();
 await expect.poll(async()=>(await heard(page)).loops).toBe(2);
 await page.getByTestId('game-mute').check();
 await expect.poll(async()=>(await heard(page)).stopped).toBe(2);
 await page.keyboard.press('Escape');await page.getByTestId('game-resume').click();
 await page.getByTestId('captain-science').click();
 await page.getByTestId('choice-scan').click();
 await expect(page.getByTestId('choice-broadcast')).toBeVisible();
 expect((await heard(page)).notes).toEqual([]);
 // Both options persist.
 await page.reload();
 await page.getByTestId('game-menu-open').click({timeout:25_000});
 await page.getByTestId('game-audio').click();
 await expect(page.getByTestId('game-mute')).toBeChecked();
 await expect(page.getByTestId('game-ambience')).toBeChecked();
 expect(await heard(page)).toMatchObject({contexts:0,loops:0});
});

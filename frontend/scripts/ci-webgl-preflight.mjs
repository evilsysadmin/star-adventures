// Fail before hundreds of application assertions if this runner cannot render WebGL2.
import {chromium} from 'playwright';
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  const result = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return {available:false};
    gl.clearColor(1,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const pixel = new Uint8Array(4);
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    return {available:true, pixel:Array.from(pixel), error:gl.getError()};
  });
  console.log('Pinned Chromium',browser.version(),JSON.stringify(result));
  if (!result.available || result.error !== 0 || result.pixel?.join(',') !== '255,0,0,255') {
    throw new Error('Runner cannot render the required WebGL2 pixel');
  }
} finally {
  await browser.close();
}

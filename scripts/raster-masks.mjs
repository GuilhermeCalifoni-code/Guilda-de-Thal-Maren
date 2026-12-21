// Collect only actual visible raster rectangles. Leave foreground UI in the comparison.
export async function collectRasterMasks(page) {
 return page.evaluate(() => {
  const clip = (a,b) => ({x:Math.max(a.x,b.x),y:Math.max(a.y,b.y),right:Math.min(a.right,b.right),bottom:Math.min(a.bottom,b.bottom)});
  const view = {x:0,y:0,right:innerWidth,bottom:innerHeight};
  const rect = el => {const r=el.getBoundingClientRect();return {x:r.left,y:r.top,right:r.right,bottom:r.bottom};};
  const visible = el => {const s=getComputedStyle(el),r=rect(el);return s.display!=='none'&&s.visibility!=='hidden'&&Number(s.opacity)>0&&r.right>r.x&&r.bottom>r.y;};
  const raster = /url\(["']?[^)]*\.(webp|png|jpe?g|avif)(?:[?"')]|$)/i;
  const elements=[...document.querySelectorAll('body,body *')].filter(visible);
  const shapes=[];
  for (const el of elements) {
   const img=el instanceof HTMLImageElement && /\.(webp|png|jpe?g|avif)(?:[?]|$)/i.test(el.currentSrc||el.src);
   const background=raster.test(getComputedStyle(el).backgroundImage);
   if(!img&&!background)continue;
   let box=clip(rect(el),view);
   for(let p=el.parentElement;p;p=p.parentElement){
    const s=getComputedStyle(p);if(/hidden|clip|auto|scroll/.test(s.overflow+s.overflowX+s.overflowY))box=clip(box,rect(p));
   }
   if(box.right<=box.x||box.bottom<=box.y)continue;
   // Background layers must never conceal a foreground label, panel, control or token.
   const protect=background?elements.filter(e=>!e.contains(el)&&e!==el&&(
      e.matches('button,a,input,textarea,select,dialog,[role="button"],[role="progressbar"],.hall-welcome,.hall-journal,.hall-bottom,.hall-location,.panel,.contract-dossier,.vtt-cell,.vtt-token')||
      [...e.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent?.trim())||
      (el.contains(e)&&getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)'&&getComputedStyle(e).backgroundColor!=='transparent'&&!e.matches('img'))
   )).map(e=>clip(rect(e),box)).filter(r=>r.right>r.x&&r.bottom>r.y):[];
   shapes.push({box,protect,source:img?el.currentSrc:getComputedStyle(el).backgroundImage});
  }
  return shapes;
 });
}

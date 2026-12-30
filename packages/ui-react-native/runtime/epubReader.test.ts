import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {describe,it,expect} from 'vitest';
const load=()=>{const d=new JSDOM('',{runScripts:'outside-only'});d.window.eval(readFileSync('packages/ui-react-native/runtime/epubReader.js','utf8'));return (d.window as any).PapyrusEpubReader;};
describe('EPUB reading policy',()=>{
 it('defaults to real paginated default manager and one visual page',()=>{const p=load();expect(p.options('paged')).toMatchObject({manager:'default',flow:'paginated',spread:'none'});expect(p.mode()).toBe('paged');expect(p.options('chapter-scroll').flow).toBe('scrolled-doc');});
 it('recognizes one swipe with RTL reversal, excluding selection/interactivity/multitouch',()=>{const p=load(),start={x:200,y:100,time:0},end={x:40,y:108,time:200};expect(p.gesture(start,end,{mode:'paged'})).toBe('next');expect(p.gesture(start,end,{mode:'paged',rtl:true})).toBe('prev');for(const k of ['selected','interactive','multitouch'])expect(p.gesture(start,end,{mode:'paged',[k]:true})).toBe(null);expect(p.gesture(start,{x:202,y:103,time:600},{mode:'paged'})).toBe(null);expect(p.gesture(start,{x:202,y:103,time:100},{mode:'paged'})).toBe('tap');});
 it('separates chapter and visual page and never treats spine count as pages',()=>{const p=load();expect(p.location({start:{index:2,cfi:'epubcfi(/6/6!/4/2)',displayed:{page:4,total:12}}},10,'paged')).toMatchObject({chapter:3,chapterCount:10,visualPage:4,visualPageCount:12,cfi:'epubcfi(/6/6!/4/2)'});expect(p.location({start:{index:2,cfi:'epubcfi(/6/6!/4/2)'}},10,'chapter-scroll').visualPage).toBe(null);});
 it('rejects invalid location CFIs',()=>{expect(load().validCfi('javascript:bad')).toBe(false);expect(load().validCfi('epubcfi(/6/4!/4/2)')).toBe(true);});
});

describe('EPUB iframe gestures', () => {
 it('does not turn the page when a swipe starts on the ink capture canvas', () => {
  const d=new JSDOM('<canvas data-papyrus-ink-capture></canvas>',{runScripts:'outside-only'});
  d.window.eval(readFileSync('packages/ui-react-native/runtime/epubReader.js','utf8'));
  let turns=0;
  const cleanup=(d.window as any).PapyrusEpubReader.install({document:d.window.document,window:d.window},{mode:()=> 'paged',rtl:()=>false,blocked:()=>false,current:()=>true,tap:()=>{},turn:()=>turns++});
  const canvas=d.window.document.querySelector('canvas')!;
  for(const [type,x] of [['touchstart',200],['touchmove',40],['touchend',40]] as const){
   const point={clientX:x,clientY:100},event=new d.window.Event(type,{bubbles:true});
   Object.defineProperties(event,{touches:{value:type==='touchend'?[]:[point]},changedTouches:{value:[point]}});
   canvas.dispatchEvent(event);
  }
  expect(turns).toBe(0);
  cleanup();
 });

 it('cleans listeners and excludes annotations and links from tap', () => {
  const d=new JSDOM('<p>text</p><a href="#">link</a>',{runScripts:'outside-only'});
  d.window.eval(readFileSync('packages/ui-react-native/runtime/epubReader.js','utf8'));
  const p=(d.window as any).PapyrusEpubReader;
  let taps=0,hit=true;
  const cleanup=p.install({document:d.window.document,window:d.window},{mode:()=> 'paged',rtl:()=>false,blocked:()=>false,current:()=>true,annotationHit:()=>hit,tap:()=>taps++,turn:()=>{}});
  function touch(target:Element){for(const type of ['touchstart','touchend']){const e=new d.window.Event(type,{bubbles:true});Object.defineProperties(e,{touches:{value:type==='touchend'?[]:[{clientX:30,clientY:40}]},changedTouches:{value:[{clientX:30,clientY:40}]}});target.dispatchEvent(e);}}
  touch(d.window.document.querySelector('p')!);expect(taps).toBe(0);hit=false;touch(d.window.document.querySelector('a')!);expect(taps).toBe(0);touch(d.window.document.querySelector('p')!);expect(taps).toBe(1);cleanup();touch(d.window.document.querySelector('p')!);expect(taps).toBe(1);
 });
});

describe('EPUB subpixel column boundaries',()=>{
 it('normalizes only a nearby LTR boundary and updates start/end',()=>{
  const p=load(),raw={start:{index:0,cfi:'epubcfi(/6/2!/4/12)',displayed:{page:1,total:17}},atStart:true,atEnd:false};
  expect(p.location(raw,3,'paged',{offset:411.4285888671875,pageWidth:412,direction:'ltr'})).toMatchObject({visualPage:2,atStart:false});
  expect(p.location({...raw,start:{...raw.start,index:1}},4,'paged',{offset:0,pageWidth:412,direction:'ltr',firstIndex:1,lastIndex:2})).toMatchObject({atStart:true});
  expect(p.location(raw,3,'paged',{offset:400,pageWidth:412,direction:'ltr'}).visualPage).toBe(1);
  expect(p.location(raw,3,'paged',{offset:411.5,pageWidth:412,direction:'rtl'}).visualPage).toBe(1);
  expect(p.location({...raw,start:{...raw.start,index:2,displayed:{page:16,total:17}}},3,'paged',{offset:6591.5,pageWidth:412,direction:'ltr'})).toMatchObject({visualPage:17,atEnd:true});
 });
});

describe('EPUB resize anchors',()=>{
 it('keeps the scrolled chapter on a height-only resize and still relayouts on width changes',()=>{
  const p=load(),calls:any[]=[];let scrolled=true;
  const manager:any={_stageSize:{width:412,height:708},viewSettings:{height:708},stage:{size:(w:number,h:number)=>({width:w,height:h})},bounds:()=>'bounds',resize(w:any,h:any,target:any){calls.push([w,h,target]);}};
  const anchor=p.installResizeAnchor(manager,()=>'epubcfi(/6/4!/4/2)',()=>scrolled);
  manager.resize(412,651,undefined);
  expect(calls).toHaveLength(0);expect(manager._stageSize).toEqual({width:412,height:651});expect(manager.viewSettings.height).toBe(651);expect(manager._bounds).toBe('bounds');
  manager.resize(600,651,undefined);expect(calls).toHaveLength(1);
  scrolled=false;manager.resize(600,500,undefined);expect(calls).toHaveLength(2);
  anchor.destroy();
 });
 it('preserves a logical CFI through transient resize until real interaction',()=>{
  const p=load(),calls:any[]=[];let current='epubcfi(/6/2!/4/12/1:149)';
  const original=function(this:any,w:any,h:any,target:any){calls.push([this,w,h,target]);return 'resized';};
  const manager={resize:original};const anchor=p.installResizeAnchor(manager,()=>current);
  expect(manager.resize(412,889,undefined)).toBe('resized');
  current='epubcfi(/6/2!/4/12/1:97)';manager.resize(412,863,undefined);
  expect(calls.map(c=>c[3])).toEqual(['epubcfi(/6/2!/4/12/1:149)','epubcfi(/6/2!/4/12/1:149)']);
  expect(anchor.cfi()).toBe('epubcfi(/6/2!/4/12/1:149)');anchor.invalidate();
  current='epubcfi(/6/2!/4/22/1:149)';manager.resize(863,412,undefined);
  expect(calls.at(-1)[3]).toBe(current);expect(calls.every(c=>c[0]===manager)).toBe(true);
  anchor.destroy();expect(manager.resize).toBe(original);
 });
 it('honors explicit valid targets and does not pass invalid CFIs',()=>{
  const p=load(),calls:any[]=[];const manager={resize:(w:any,h:any,target:any)=>calls.push(target)};
  const anchor=p.installResizeAnchor(manager,()=>null);manager.resize(1,2,undefined);expect(calls[0]).toBeUndefined();
  manager.resize(1,2,'epubcfi(/6/4!/4/2)');expect(anchor.cfi()).toBe('epubcfi(/6/4!/4/2)');anchor.destroy();
 });
});

it('does not discard a resize anchor for tap, selection or note marker',()=>{
 const d=new JSDOM('<p>text</p><a href="#">link</a><button data-papyrus-overlay>note</button>',{runScripts:'outside-only'});
 d.window.eval(readFileSync('packages/ui-react-native/runtime/epubReader.js','utf8'));
 let invalidations=0,readingMode='paged';const p=(d.window as any).PapyrusEpubReader;
 const cleanup=p.install({document:d.window.document,window:d.window},{mode:()=>readingMode,rtl:()=>false,blocked:()=>false,current:()=>true,tap:()=>{},turn:()=>invalidations++,interact:()=>invalidations++});
 function touch(target:Element,y=40){for(const type of ['touchstart','touchend']){const point={clientX:30,clientY:type==='touchend'?y:40};const e=new d.window.Event(type,{bubbles:true});Object.defineProperties(e,{touches:{value:type==='touchend'?[]:[point]},changedTouches:{value:[point]}});target.dispatchEvent(e);}}
 touch(d.window.document.querySelector('p')!);touch(d.window.document.querySelector('button')!);expect(invalidations).toBe(0);
 readingMode='chapter-scroll';touch(d.window.document.querySelector('p')!,200);expect(invalidations).toBe(1);
 d.window.document.querySelector('a')!.dispatchEvent(new d.window.Event('click',{bubbles:true}));expect(invalidations).toBe(2);cleanup();
});

it('invalidates chapter-scroll before relocation and ignores stale iframe callbacks',()=>{
 const d=new JSDOM('<p>text</p><a href="#">link</a>',{runScripts:'outside-only'});
 d.window.eval(readFileSync('packages/ui-react-native/runtime/epubReader.js','utf8'));
 let invalidations=0,current=true;
 const cleanup=(d.window as any).PapyrusEpubReader.install({document:d.window.document,window:d.window},{mode:()=> 'chapter-scroll',rtl:()=>false,blocked:()=>false,current:()=>current,tap:()=>{},turn:()=>{},interact:()=>invalidations++});
 function dispatch(type:string,y:number){const point={clientX:30,clientY:y},e=new d.window.Event(type,{bubbles:true});Object.defineProperties(e,{touches:{value:type==='touchend'?[]:[point]},changedTouches:{value:[point]}});d.window.document.querySelector('p')!.dispatchEvent(e);}
 dispatch('touchstart',40);dispatch('touchmove',120);expect(invalidations).toBe(1);
 current=false;dispatch('touchend',180);d.window.document.querySelector('a')!.dispatchEvent(new d.window.Event('click',{bubbles:true}));expect(invalidations).toBe(1);cleanup();
});

describe('EPUB chapter-scroll edge pull',()=>{
 const start={x:200,y:400,time:0};
 it('continues only when the drag starts at the matching chapter edge',()=>{
  const p=load();
  expect(p.chapterPull(start,{x:205,y:300,time:200},{mode:'chapter-scroll',edge:{top:false,bottom:true}})).toEqual({direction:'next',progress:100/96>1?1:100/96});
  expect(p.chapterPull(start,{x:205,y:352,time:200},{mode:'chapter-scroll',edge:{top:false,bottom:true}}).progress).toBeCloseTo(0.5);
  expect(p.chapterPull(start,{x:200,y:520,time:200},{mode:'chapter-scroll',edge:{top:true,bottom:false}})).toMatchObject({direction:'prev',progress:1});
  expect(p.chapterPull(start,{x:200,y:300,time:200},{mode:'chapter-scroll',edge:{top:true,bottom:false}})).toBe(null);
  expect(p.chapterPull(start,{x:200,y:300,time:200},{mode:'chapter-scroll',edge:{top:false,bottom:false}})).toBe(null);
  expect(p.chapterPull(start,{x:200,y:300,time:200},{mode:'chapter-scroll',edge:null})).toBe(null);
 });
 it('ignores paged mode, horizontal drags, selection, links and multitouch',()=>{
  const p=load(),edge={top:true,bottom:true};
  expect(p.chapterPull(start,{x:200,y:300,time:200},{mode:'paged',edge})).toBe(null);
  expect(p.chapterPull(start,{x:40,y:330,time:200},{mode:'chapter-scroll',edge})).toBe(null);
  for(const k of ['selected','interactive','multitouch'])expect(p.chapterPull(start,{x:200,y:300,time:200},{mode:'chapter-scroll',edge,[k]:true})).toBe(null);
 });
 it('turns to the next chapter after a full pull from the bottom edge and reports progress',()=>{
  const d=new JSDOM('<p>end of chapter</p>',{runScripts:'outside-only'});
  d.window.eval(readFileSync('packages/ui-react-native/runtime/epubReader.js','utf8'));
  const turns:Array<[number,string|undefined]>=[],pulls:unknown[]=[];let taps=0,edge={top:false,bottom:true};
  const cleanup=(d.window as any).PapyrusEpubReader.install({document:d.window.document,window:d.window},{mode:()=> 'chapter-scroll',rtl:()=>false,blocked:()=>false,current:()=>true,edge:()=>edge,pull:(v:unknown)=>pulls.push(v),tap:()=>taps++,turn:(dir:number,source?:string)=>turns.push([dir,source])});
  const target=d.window.document.querySelector('p')!;
  const drag=(ys:number[])=>ys.forEach((y,i)=>{const type=i===0?'touchstart':i===ys.length-1?'touchend':'touchmove',e=new d.window.Event(type,{bubbles:true}),pt={clientX:200,clientY:y};Object.defineProperties(e,{touches:{value:type==='touchend'?[]:[pt]},changedTouches:{value:[pt]}});target.dispatchEvent(e);});
  drag([500,460,420,380]);
  expect(turns).toEqual([[1,'chapter-pull']]);
  expect(pulls.some(v=>v&&(v as any).direction==='next'&&(v as any).progress<1)).toBe(true);
  expect(pulls.at(-1)).toBe(null);
  drag([500,470,450]);
  expect(turns).toHaveLength(1);
  edge={top:false,bottom:false};drag([500,300,200]);
  expect(turns).toHaveLength(1);
  expect(taps).toBe(0);
  cleanup();
 });
});

describe('EPUB selection rect',()=>{
 it('maps the chapter range rect into WebView viewport coordinates through the iframe offset',()=>{
  const p=load();
  const range={getBoundingClientRect:()=>({left:30.4,top:500,width:120,height:18})};
  // A chapter-scroll iframe scrolled up by 300px, or a paged column shifted left.
  expect(p.selectionRect(range,{getBoundingClientRect:()=>({left:-360,top:-300})})).toEqual({x:-330,y:200,width:120,height:18});
  expect(p.selectionRect(range,null)).toEqual({x:30,y:500,width:120,height:18});
 });
 it('ignores empty or unmeasurable ranges',()=>{
  const p=load();
  expect(p.selectionRect({getBoundingClientRect:()=>({left:0,top:0,width:0,height:0})},null)).toBe(null);
  expect(p.selectionRect({},null)).toBe(null);
  expect(p.selectionRect(null,null)).toBe(null);
 });
});

describe('EPUB typography CSS',()=>{
 it('emits nothing for the publisher defaults or invalid input',()=>{
  const p=load();
  expect(p.typographyCss({fontFamily:'original',lineHeight:null,margin:'original',textAlign:'original'})).toBe('');
  expect(p.typographyCss(undefined)).toBe('');
  expect(p.typographyCss({fontFamily:'comic',lineHeight:9,margin:'huge',textAlign:'right'})).toBe('');
 });
 it('overrides font, line height, margins and alignment without touching the annotation layer',()=>{
  const css=load().typographyCss({fontFamily:'serif',lineHeight:1.6,margin:'wide',textAlign:'justify'});
  expect(css).toContain('font-family: Georgia');
  expect(css).toContain(':not(code)');
  expect(css).toContain('line-height: 1.6 !important');
  expect(css).toContain('margin-left: 3em !important');
  expect(css).toContain('text-align: justify !important');
  expect(css).toContain('hyphens: auto');
  // Every rule excludes the Papyrus overlay.
  for(const rule of css.split('}').filter(rule=>rule.trim()&&!rule.includes('hyphens')))expect(rule).toContain(':not([data-papyrus-overlay])');
 });
 it('aligns left and picks the sans and monospace stacks',()=>{
  const p=load();
  expect(p.typographyCss({textAlign:'left'})).toContain('text-align: left !important');
  expect(p.typographyCss({fontFamily:'sans'})).toContain('sans-serif');
  expect(p.typographyCss({fontFamily:'mono'})).toContain('monospace');
 });
});

describe('EPUB host fonts',()=>{
 const src='data:font/ttf;base64,AAEAAAALAIAAAwAw';
 it('embeds a registered host font and uses it for the book text',()=>{
  const p=load();p.registerFonts([{id:'manrope',family:'Papel Manrope',src}]);
  const css=p.typographyCss({fontFamily:'custom:manrope'});
  expect(css).toContain("@font-face { font-family: 'Papel Manrope'; src: url("+src+")");
  expect(css).toContain("font-family: 'Papel Manrope',");
 });
 it('keeps a custom id before its font arrives and rejects unsafe fonts',()=>{
  const p=load();p.registerFonts([{id:'bad',family:'X',src:'https://evil.test/font.ttf'},{id:'x;y',family:'X',src}]);
  expect(p.typography({fontFamily:'custom:bad'}).fontFamily).toBe('custom:bad');
  expect(p.typographyCss({fontFamily:'custom:bad'})).not.toContain('evil');
  expect(p.typography({fontFamily:'custom:../x'}).fontFamily).toBe('original');
 });
});

describe('EPUB paged turns',()=>{
 // The WebView snaps scrollLeft to device pixels: at dpr 2.75 a 393px turn
 // lands on 393.09, so relative turns drift a little more on every page.
 const snapToDevicePixel=(v:number)=>Math.round(v*2.75)/2.75;
 const makeManager=(pages:number,direction='ltr')=>{
  const container:any={_l:0,offsetWidth:393,scrollWidth:393*pages,get scrollLeft(){return this._l;},set scrollLeft(v:number){this._l=snapToDevicePixel(Math.max(0,Math.min(v,this.scrollWidth-this.offsetWidth)));}};
  const calls:string[]=[];
  const manager:any={isPaginated:true,settings:{axis:'horizontal',direction},layout:{delta:393},views:{length:1},container,
   scrollBy(x:number){container.scrollLeft+=x;},scrollTo(x:number){container.scrollLeft=x;},
   next(){if(container.scrollLeft+container.offsetWidth+393<=container.scrollWidth)this.scrollBy(393);else calls.push('next-section');},
   prev(){if(container.scrollLeft>0)this.scrollBy(-393);else calls.push('prev-section');}};
  return {manager,container,calls};
 };
 it('lands every turn on a page boundary and reaches the last page of the chapter',()=>{
  const p=load(),{manager,container,calls}=makeManager(31);
  const snap=p.installPageSnap(manager);
  for(let i=0;i<30;i++)manager.next();
  expect(Math.abs(container.scrollLeft-30*393)).toBeLessThan(0.5);
  expect(calls).toEqual([]);
  manager.next();expect(calls).toEqual(['next-section']);
  for(let i=0;i<30;i++)manager.prev();
  expect(container.scrollLeft).toBe(0);
  manager.prev();expect(calls).toEqual(['next-section','prev-section']);
  snap.destroy();
 });
 it('recovers a page that already drifted and still leaves the chapter from its first page',()=>{
  const p=load(),{manager,container,calls}=makeManager(10);
  p.installPageSnap(manager);
  container._l=3*393+14;manager.next();expect(container.scrollLeft).toBeCloseTo(4*393,0);
  container._l=0.09;manager.prev();expect(calls).toEqual(['prev-section']);expect(container.scrollLeft).toBe(0);
 });
 it('leaves RTL and scrolled layouts to epub.js and restores the originals',()=>{
  const p=load(),{manager}=makeManager(10,'rtl');const next=manager.next;
  const snap=p.installPageSnap(manager);manager.next();expect(manager.container.scrollLeft).toBe(snapToDevicePixel(393));
  snap.destroy();expect(manager.next).toBe(next);
 });
});

it('does not take a flick over a page still scrolling for a tap',()=>{
 const p=load(),state={mode:'chapter-scroll'},at=(y:number,screenY:number,time:number)=>({x:50,y,screenX:50,screenY,time});
 expect(p.gesture(at(900,600,0),at(902,240,200),state)).toBe(null);
 expect(p.gesture(at(900,600,0),at(902,602,200),state)).toBe('tap');
});
describe('EPUB continuous scroll', () => {
 const HEIGHT=800;
 // One column of chapters with a scroller, enough of epub.js "default" to run on.
 const stack=(heights:number[],start:number)=>{
  const d=new JSDOM('<div id="c"></div>',{runScripts:'outside-only'}),w=d.window as any;
  w.eval(readFileSync('packages/ui-react-native/runtime/epubReader.js','utf8'));
  const container=d.window.document.querySelector('#c') as any;let top=0;
  Object.defineProperty(container,'clientHeight',{value:HEIGHT});
  Object.defineProperty(container,'scrollHeight',{get:()=>views.reduce((sum:number,v:any)=>sum+v.h,0)});
  Object.defineProperty(container,'scrollTop',{get:()=>top,set:v=>{top=Math.max(0,Math.min(v,Math.max(0,container.scrollHeight-HEIGHT)));}});
  container.getBoundingClientRect=()=>({top:0,height:HEIGHT});
  const views:any[]=[];
  const section=(index:number):any=>({index,href:`${index}.xhtml`,next:()=>index+1<heights.length?section(index+1):undefined,prev:()=>index>0?section(index-1):undefined});
  class Manager{
   settings={axis:'vertical'};layout={name:'reflowable'};isPaginated=false;container=container;ignore=false;emitted:string[]=[];
   views={first:()=>views[0],last:()=>views[views.length-1],find:(s:any)=>views.find(v=>v.section.index===s.index),indexOf:(v:any)=>views.indexOf(v),displayed:()=>views,remove:(v:any)=>{views.splice(views.indexOf(v),1);v.element.remove();},get length(){return views.length;}};
   emit(name:string){this.emitted.push(name);}
   render(){}
   destroy(){}
   clear(){views.splice(0).forEach(v=>v.element.remove());}
   currentLocation(){}
   scrolledLocation(){return [];}
   afterDisplayed(){}
   next(){}
   prev(){}
   createView(s:any){const element=d.window.document.createElement('div');const v:any={section:s,element,h:0,_height:0,displayed:false,show(){},
    locationOf:()=>({top:300}),expand(){v.reframe(0,heights[s.index]);},reframe(_:number,h:number){v.h=v._height=h;}};
    element.getBoundingClientRect=()=>{const at=views.slice(0,views.indexOf(v)).reduce((sum,x)=>sum+x.h,0)-top;return {top:at,height:v.h,bottom:at+v.h} as any;};return v;}
   async add(s:any,first:boolean){const v=(this as any).createView(s);if(first){views.unshift(v);container.prepend(v.element);}else{views.push(v);container.append(v.element);}await Promise.resolve();v.displayed=true;v.contents={document:d.window.document,window:d.window};v.expand();return v;}
   append(s:any){return this.add(s,false);}
   prepend(s:any){return this.add(s,true);}
   async display(s:any){this.clear();await this.add(s,false);}
  }
  const rendition={requireManager:()=>Manager} as any;
  w.PapyrusEpubReader.installContinuous(rendition);
  const m=new (rendition.requireManager())({}) as any;m.render();
  const scroll=(to:number)=>{container.scrollTop=to;container.dispatchEvent(new d.window.Event('scroll'));};
  const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
  return {m,views,scroll,wait,container,section,open:()=>m.display(section(start)),ids:()=>views.map(v=>v.section.index)};
 };
 it('keeps the next chapter ready below and adds the previous one without moving the text',async()=>{
  const s=stack([3000,3000,3000,3000,3000,3000],2);await s.open();
  const screenTop=()=>s.views.find(v=>v.section.index===2).element.getBoundingClientRect().top;
  await s.wait(20);expect(s.ids()).toEqual([1,2]);expect(screenTop()).toBe(0);
  s.scroll(3000+1600);await s.wait(10);
  expect(s.ids()).toEqual([1,2,3]);expect(screenTop()).toBe(-1600);
 });
 it('never changes what is above the reader while the page is moving',async()=>{
  const s=stack(Array(12).fill(3000),0);await s.open();await s.wait(20);
  for(let i=1;i<=60;i++){s.scroll(i*400);await s.wait(5);expect(s.ids()[0]).toBe(0);}
  await s.wait(500);
  // Still: far chapters are closed and the text stays where it was.
  expect(s.ids()[0]).toBeGreaterThan(0);expect(s.views.length).toBeLessThan(8);
 });
 it('reports only what the reader moved when chapters enter or leave above',async()=>{
  const s=stack(Array(12).fill(3000),4);await s.open();const start=s.m.papyrusTravel();
  await s.wait(300);expect(s.ids()[0]).toBeLessThan(4);expect(s.m.papyrusTravel()).toBe(start);
  const from=s.container.scrollTop;for(let i=1;i<=40;i++){s.scroll(from+i*400);await s.wait(2);}
  expect(s.m.papyrusTravel()).toBe(start+16000);const first=s.ids()[0];
  await s.wait(500);expect(s.ids()[0]).toBeGreaterThan(first);expect(s.m.papyrusTravel()).toBe(start+16000);
  const top=stack([3000,3000],0);await top.open();expect(top.m.papyrusTravel()).toBe(0);
 });
 it('goes to a target in an open chapter without rebuilding the column',async()=>{
  const s=stack([3000,3000,3000],0);await s.open();s.scroll(1500);await s.wait(20);const open=s.views[1];
  await s.m.display(s.section(1),'epubcfi(/6/4!/4/2)');
  expect(s.views.indexOf(open)).toBe(1);expect(s.container.scrollTop).toBe(3300);
 });
 it('keeps fixed layout and vertical writing on one chapter at a time',async()=>{
  const s=stack([3000,3000],0);s.m.layout.name='pre-paginated';await s.open();s.scroll(2200);await s.wait(300);expect(s.ids()).toEqual([0]);
 });
});

it('counts sibling positions once per parsed chapter with the same result',()=>{
 const p=load(),d=new JSDOM('<body><p>a</p>x<b>b</b>y<i>c</i></body>');let slow=0;
 class CFI{position(node:any){slow++;const list=node.nodeType===1?Array.from(node.parentNode.children):Array.from(node.parentNode.childNodes).filter((n:any)=>n.nodeType===3);return list.indexOf(node);}}
 const nodes=Array.from(d.window.document.body.childNodes),read=()=>nodes.map(n=>new CFI().position(n));
 const original=CFI.prototype.position,expected=read(),locations={parse:read};slow=0;
 p.installFastLocations(locations,CFI);
 expect(locations.parse()).toEqual(expected);expect(slow).toBe(0);expect(CFI.prototype.position).toBe(original);
});

describe('chapters on WebKit',()=>{
 const chapter=(body:string)=>new JSDOM(`<html xmlns="http://www.w3.org/1999/xhtml"><head><title>t</title></head><body>${body}</body></html>`,{contentType:'application/xhtml+xml'}).window.document;
 it('takes the book code out and adds the policy before anything else, for a document or its root',()=>{
  for(const pick of [(d:Document)=>d,(d:Document)=>d.documentElement]){
   const doc=chapter('<script>a()</script><svg xmlns="http://www.w3.org/2000/svg" onload="b()"><script>c()</script></svg><img src="x" onerror="d()"/><iframe srcdoc="x"></iframe><a href=" java&#9;script:e()">x</a><a href="c2.xhtml">ok</a>');
   load().disarm(pick(doc));
   expect(doc.getElementsByTagName('*').length).toBeGreaterThan(5);
   expect(doc.documentElement.outerHTML).not.toMatch(/<script|<iframe|onload|onerror|e\(\)/);
   expect(doc.querySelector('a[href="c2.xhtml"]')).not.toBeNull();
   const first=doc.getElementsByTagName('head')[0].firstElementChild!;
   expect(first.getAttribute('http-equiv')).toBe('Content-Security-Policy');expect(first.getAttribute('content')).toContain("script-src 'none'");
  }
 });
 it('only allows scripted frames on WebKit, with the filter in place',()=>{
  const p=load(),hooks:any[]=[],book={spine:{hooks:{content:{register:(fn:any)=>hooks.push(fn)}}}};
  expect(p.installScriptedFrames(book,'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36')).toBe(false);expect(hooks).toHaveLength(0);
  expect(p.installScriptedFrames(book,'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148')).toBe(true);expect(hooks).toEqual([p.disarm]);
  expect(p.installScriptedFrames({},'AppleWebKit')).toBe(false);
 });
});
it('takes places and highlights from a reader that names files from the archive root',()=>{
 const p=load(),items=[{href:'t/c1.xhtml',cfiBase:'/6/2'},{href:'t/c2.xhtml',cfiBase:'/6/4'}];
 expect(p.placeTarget('OEBPS/t/c2.xhtml#papyrus-progress=0.5',items)).toBe('t/c2.xhtml#papyrus-progress=0.5');
 expect(p.placeTarget('epubcfi(/6/4!/4)',items)).toBe('epubcfi(/6/4!/4)');expect(p.placeTarget('zz.xhtml#papyrus-progress=0.5',items)).toBe(null);
 expect(p.localAnnotation({id:'a',anchor:{href:'OEBPS/t/c2.xhtml',quote:'oi'}},items)).toMatchObject({id:'a',anchor:{version:1,kind:'epub-cfi',href:'t/c2.xhtml',spineIndex:1,quote:'oi'}});
 expect(p.localAnnotation({id:'r',readiumLocator:{href:'OEBPS/t/c1.xhtml',text:{before:'a ',highlight:'oi',after:' b'}}},items).anchor).toMatchObject({href:'t/c1.xhtml',quote:'oi',prefix:'a ',suffix:' b'});
 const own={id:'b',anchor:{cfiRange:'epubcfi(/6/2!/4)',quote:'x'}};expect(p.localAnnotation(own,items)).toBe(own);
});

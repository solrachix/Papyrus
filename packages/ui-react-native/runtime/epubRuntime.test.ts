import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {describe,it,expect,vi} from 'vitest';

function runtime() {
 const dom=new JSDOM('<head><meta name="viewport" content="width=device-width, initial-scale=1"></head><div id="viewer"></div>',{runScripts:'outside-only'});
 const messages:any[]=[], renditions:any[]=[];
 (dom.window as any).ReactNativeWebView={postMessage:(raw:string)=>messages.push(JSON.parse(raw))};
 for (const helper of ['epubReader.js','epubAnnotations.js']) {
  dom.window.eval(readFileSync(`packages/ui-react-native/runtime/${helper}`,'utf8'));
 }
 const book:any={ready:Promise.resolve(),spine:{items:[{href:'a.xhtml'},{href:'b.xhtml'}]},loaded:{navigation:Promise.resolve({toc:[]})},destroy:vi.fn(),renderTo:vi.fn((_viewer,options)=>{
  const events:any={};
  const r:any={options,manager:{resize:vi.fn(),on:vi.fn(),off:vi.fn()},hooks:{content:{register:vi.fn()},unloaded:{register:vi.fn()}},on:(name:string,fn:any)=>events[name]=fn,themes:{fontSize:vi.fn()},destroy:vi.fn(),display:vi.fn(async()=>{}),next:vi.fn(async()=>{}),prev:vi.fn(async()=>{}),emit:(name:string,data:any)=>events[name]?.(data)};
  renditions.push(r);return r;
 })};
 (dom.window as any).ePub=()=>book;
 dom.window.eval(readFileSync('packages/ui-react-native/runtime/runtime.js','utf8'));
 const send=async(id:string,kind:string,payload:any)=>{
  dom.window.dispatchEvent(new dom.window.MessageEvent('message',{data:JSON.stringify({id,kind,payload})}));
  for(let n=0;n<100;n++){const result=messages.find(m=>m.type==='response'&&m.id===id);if(result)return result;await new Promise(r=>setTimeout(r,1));}
  throw new Error('No response: '+id);
 };
 return {send,messages,renditions,book,dom};
}
describe('EPUB runtime bridge',()=>{
 it('turns off the page pinch for books and gives it back to other documents',async()=>{
  const r=runtime();const meta=()=>r.dom.window.document.querySelector("meta[name='viewport']")!.getAttribute('content');
  await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  expect(meta()).toContain('user-scalable=no');
  await r.send('text','load',{type:'text',source:{kind:'text',text:'sample'}});
  expect(meta()).toContain('maximum-scale=1');
 });
 it('loads paginated by default and emits visual location within the same chapter',async()=>{
  const r=runtime();expect((await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}})).ok).toBe(true);
  expect(r.renditions[0].options.flow).toBe('paginated');
  r.renditions[0].emit('relocated',{start:{index:0,href:'a.xhtml',cfi:'epubcfi(/6/2!/4/2:10)',displayed:{page:2,total:8}}});
  expect(r.messages).toContainEqual(expect.objectContaining({name:'EPUB_LOCATION',payload:expect.objectContaining({location:expect.objectContaining({visualPage:2,chapter:1})})}));
 });
 it('rebuilds chapter scroll at the current CFI and rejects a stale session',async()=>{
  const r=runtime();await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  const cfi='epubcfi(/6/2!/4/2:10)';r.renditions[0].emit('relocated',{start:{index:0,cfi,displayed:{page:2,total:8}}});
  expect((await r.send('mode','set-epub-view-mode',{epubMode:'chapter-scroll',documentSessionId:'s'})).ok).toBe(true);
  expect(r.renditions[1].options.flow).toBe('scrolled-doc');expect(r.renditions[1].display).toHaveBeenCalledWith(cfi);
  expect((await r.send('old','epub-go-to-location',{cfi,documentSessionId:'old'})).ok).toBe(false);
 });
 it('serializes rapid mode changes and restores on the rebuilt rendition',async()=>{
  const r=runtime();await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  const cfi='epubcfi(/6/2!/4/2:10)';
  await Promise.all([r.send('scroll','set-epub-view-mode',{epubMode:'chapter-scroll',documentSessionId:'s'}),r.send('paged','set-epub-view-mode',{epubMode:'paged',documentSessionId:'s'}),r.send('restore','epub-go-to-location',{cfi,documentSessionId:'s'})]);
  expect(r.renditions.at(-1).options.flow).toBe('paginated');
  expect(r.renditions.at(-1).display).toHaveBeenCalledWith(cfi);
 });
 it('keeps a positive page for relative chapter anchors and never turns an unresolved href into page zero',async()=>{
  const r=runtime();r.book.spine.items=[{href:'OPS/chapter.xhtml'}];
  await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  const resolved=await r.send('resolved','epub-go-to-destination',{dest:{kind:'href',value:'OPS/chapter.xhtml#part-1'},documentSessionId:'s'});
  expect(r.renditions[0].display).toHaveBeenCalledWith('OPS/chapter.xhtml#part-1');
  expect(resolved.data).toBe(0);
  const unresolved=await r.send('unresolved','epub-go-to-destination',{dest:{kind:'href',value:'../OPS/chapter.xhtml#part-1'},documentSessionId:'s'});
  expect(r.renditions[0].display).toHaveBeenLastCalledWith('../OPS/chapter.xhtml#part-1');
  expect(unresolved.data).toBeNull();
  const latestState=r.messages.filter(message=>message.type==='state').at(-1);
  expect(latestState?.payload.currentPage).toBe(1);
 });
 it('finds matches without accents and gives each one its exact CFI',async()=>{
  const r=runtime();
  const chapter=new r.dom.window.DOMParser().parseFromString('<html><body><p>De domínio <em>público</em>.</p><p>Outro Publico aqui.</p></body></html>','application/xhtml+xml');
  const section:any={contents:null,load:vi.fn(async()=>{section.contents=chapter.documentElement;section.document=chapter;return chapter.documentElement;}),unload:vi.fn(()=>{section.contents=null;}),
   cfiFromRange:(range:any)=>`epubcfi(/6/2!/${range.startContainer.nodeValue.trim()}:${range.startOffset})`};
  r.book.spine.items=[{href:'a.xhtml'}];r.book.spine.get=vi.fn(()=>section);r.book.load=vi.fn();
  await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  const found=await r.send('search','search-text',{query:'publico'});
  expect(found.data.map((result:any)=>result.cfi)).toEqual(['epubcfi(/6/2!/público:0)','epubcfi(/6/2!/Outro Publico aqui.:6)']);
  expect(found.data.map((result:any)=>result.matchIndex)).toEqual([0,1]);
 });
 it('keeps TXT zoom independent of EPUB state',async()=>{const r=runtime();await r.send('load','load',{type:'text',source:{kind:'text',text:'sample'}});expect((await r.send('zoom','set-zoom',{zoom:1.2})).ok).toBe(true);});
 it('applies typography to chapter documents and keeps the reader on its CFI',async()=>{
  const r=runtime();await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  const cfi='epubcfi(/6/2!/4/2:10)';r.renditions[0].emit('relocated',{start:{index:0,cfi,displayed:{page:2,total:8}}});
  const chapter=new JSDOM('<html><head><style id="publisher">p{}</style></head><body><p>text</p></body></html>');
  const contents={document:chapter.window.document,window:chapter.window,sectionIndex:0};
  r.renditions[0].getContents=()=>[contents];
  r.renditions[0].display.mockClear();
  expect((await r.send('type','set-epub-typography',{typography:{fontFamily:'serif',lineHeight:1.8,margin:'narrow',textAlign:'left'}})).ok).toBe(true);
  const style=chapter.window.document.getElementById('papyrus-typography')!;
  expect(style.textContent).toContain('line-height: 1.8');
  expect(chapter.window.document.head.lastElementChild).toBe(style);
  expect(r.renditions[0].display).toHaveBeenCalledWith(cfi);
  // Same values: no reflow, no navigation.
  r.renditions[0].display.mockClear();
  await r.send('same','set-epub-typography',{typography:{fontFamily:'serif',lineHeight:1.8,margin:'narrow',textAlign:'left'}});
  expect(r.renditions[0].display).not.toHaveBeenCalled();
  // Back to the publisher CSS removes the style.
  await r.send('reset','set-epub-typography',{typography:{}});
  expect(chapter.window.document.getElementById('papyrus-typography')).toBeNull();
 });
 it('lets the reader select text the publisher locked with user-select',async()=>{
  const r=runtime();await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  const chapter=new JSDOM('<html><head><style>body,.lock{user-select:none !important}</style></head><body><p class="lock">text</p><div data-papyrus-overlay style="user-select:none"><b>n</b></div></body></html>');
  const hook=r.renditions[0].hooks.content.register.mock.calls.map((call:any)=>call[0]).find((fn:any)=>String(fn).includes('makeEpubTextSelectable'));
  const contents={document:chapter.window.document,window:chapter.window,sectionIndex:0};
  hook(contents);hook(contents);
  const doc=chapter.window.document,styles=doc.querySelectorAll('#papyrus-selectable-text');
  expect(styles).toHaveLength(1);
  const css=styles[0].textContent!;
  expect(css).toContain('user-select: text !important');
  const selector=css.slice(0,css.indexOf('{'));
  expect(doc.querySelector('.lock')!.matches(selector)).toBe(true);
  // The annotation layer keeps its own behaviour.
  expect(doc.querySelector('[data-papyrus-overlay]')!.matches(selector)).toBe(false);
  expect(doc.querySelector('[data-papyrus-overlay] b')!.matches(selector)).toBe(false);
 });
 it('applies the current typography to chapters loaded later',async()=>{
  const r=runtime();await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  r.renditions[0].getContents=()=>[];
  await r.send('type','set-epub-typography',{typography:{textAlign:'justify'}});
  const chapter=new JSDOM('<html><head></head><body><p>text</p></body></html>');
  const hook=r.renditions[0].hooks.content.register.mock.calls.map((call:any)=>call[0]).find((fn:any)=>String(fn).includes('applyEpubTypographyToContents'));
  hook({document:chapter.window.document,window:chapter.window,sectionIndex:0});
  expect(chapter.window.document.getElementById('papyrus-typography')?.textContent).toContain('text-align: justify');
 });
 it('lands TOC targets below the top chrome in chapter scroll only',async()=>{
  const r=runtime();await r.send('load','load',{type:'epub',documentSessionId:'s',source:{kind:'base64',data:'AA=='}});
  await r.send('inset','set-epub-target-inset',{top:64});
  // Paged mode: no spacer, no offset.
  r.renditions[0].manager.container={scrollTop:0};
  r.renditions[0].display.mockImplementation(async()=>{r.renditions[0].manager.container.scrollTop=500;});
  await r.send('paged','epub-go-to-destination',{dest:{kind:'href',value:'b.xhtml#part'},documentSessionId:'s'});
  expect(r.renditions[0].manager.container.scrollTop).toBe(500);
  await r.send('mode','set-epub-view-mode',{epubMode:'chapter-scroll',documentSessionId:'s'});
  const scroll=r.renditions[1];scroll.manager.container={scrollTop:0};
  scroll.display.mockImplementation(async()=>{scroll.manager.container.scrollTop=500;});
  await r.send('toc','epub-go-to-destination',{dest:{kind:'href',value:'b.xhtml#part'},documentSessionId:'s'});
  expect(scroll.manager.container.scrollTop).toBe(436);
  // Chapter documents get the spacer so a chapter-start heading clears the chrome too.
  const chapter=new JSDOM('<html><head></head><body><h1>Capítulo</h1></body></html>');
  const hook=scroll.hooks.content.register.mock.calls.map((call:any)=>call[0]).find((fn:any)=>String(fn).includes('applyEpubTargetInsetToContents'));
  hook({document:chapter.window.document,window:chapter.window,sectionIndex:1});
  expect(chapter.window.document.getElementById('papyrus-target-inset')?.textContent).toBe('html { padding-top: 64px !important; }');
 });
});

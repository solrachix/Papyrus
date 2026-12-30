/* @papyrus-comic-runtime:start */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PapyrusComicRuntime = Object.assign(
      factory(),
      root.PapyrusComicRuntime || {}
    );
  }
})(typeof self === "object" ? self : this, function () {
  var IMAGE_EXTENSIONS = /\.(?:gif|jpe?g|png|svg|webp)$/i;

  function isComicImageName(name) {
    return typeof name === "string" && IMAGE_EXTENSIONS.test(name);
  }

  function naturalCompare(left, right) {
    var leftParts = String(left).split(/(\d+)/);
    var rightParts = String(right).split(/(\d+)/);
    var length = Math.max(leftParts.length, rightParts.length);

    for (var index = 0; index < length; index += 1) {
      var leftPart = leftParts[index] || "";
      var rightPart = rightParts[index] || "";
      if (leftPart === rightPart) continue;

      var leftNumber = /^\d+$/.test(leftPart) ? Number(leftPart) : null;
      var rightNumber = /^\d+$/.test(rightPart) ? Number(rightPart) : null;
      if (leftNumber !== null && rightNumber !== null) {
        return leftNumber - rightNumber;
      }
      return leftPart.localeCompare(rightPart, undefined, {
        numeric: true,
        sensitivity: "base",
      });
    }

    return 0;
  }

  function sortComicPageNames(names) {
    return names.slice().sort(naturalCompare);
  }

  function patchCbrWorkerSource(workerSource, wasmUrl) {
    return workerSource.replace(
      /new URL\("libarchive\.wasm",import\.meta\.url\)\.href/g,
      JSON.stringify(wasmUrl)
    );
  }

  function getComicPreviewSize(width, height, maxWidth, maxHeight) {
    var safeWidth = Math.max(1, Number(width) || 1);
    var safeHeight = Math.max(1, Number(height) || 1);
    var widthLimit = maxWidth || 240;
    var heightLimit = maxHeight || 360;
    var scale = Math.min(1, widthLimit / safeWidth, heightLimit / safeHeight);
    return {
      width: Math.max(1, Math.round(safeWidth * scale)),
      height: Math.max(1, Math.round(safeHeight * scale)),
    };
  }

  function getComicPageAspectRatio(width, height) {
    var safeWidth = Math.max(1, Number(width) || 1);
    var safeHeight = Math.max(1, Number(height) || 1);
    return safeWidth + " / " + safeHeight;
  }

  function getProtectedComicPageIndexes(
    currentPage,
    visiblePageIndexes,
    loadingPageIndexes
  ) {
    var protectedIndexes = new Set([
      currentPage - 1,
      currentPage,
      currentPage - 2,
    ]);
    (visiblePageIndexes || []).forEach(function (pageIndex) {
      protectedIndexes.add(pageIndex);
    });
    (loadingPageIndexes || []).forEach(function (pageIndex) {
      protectedIndexes.add(pageIndex);
    });
    return protectedIndexes;
  }

  function isCurrentComicPageLoad(
    loadGeneration,
    currentGeneration,
    entry,
    currentEntry
  ) {
    return loadGeneration === currentGeneration && entry === currentEntry;
  }

  return {
    isComicImageName: isComicImageName,
    sortComicPageNames: sortComicPageNames,
    patchCbrWorkerSource: patchCbrWorkerSource,
    getComicPreviewSize: getComicPreviewSize,
    getComicPageAspectRatio: getComicPageAspectRatio,
    getProtectedComicPageIndexes: getProtectedComicPageIndexes,
    isCurrentComicPageLoad: isCurrentComicPageLoad,
  };
});
/* @papyrus-comic-runtime:end */

(function () {
/* @papyrus-epub-reader:start */
(function(root){
  function mode(value){return value==='chapter-scroll'?'chapter-scroll':'paged';}
  function validCfi(value){return typeof value==='string' && value.length<=4096 && /^epubcfi\([^\n<>]+\)$/.test(value);}
  function options(value){return {manager:'default',flow:mode(value)==='paged'?'paginated':'scrolled-doc',spread:'none',width:'100%',height:'100%',allowScriptedContent:false};}
  function gesture(start,end,state){
    if(!start || !end || state.selected || state.interactive || state.multitouch)return null;
    // The page may slide under the finger (a scroll still running): measure on the screen.
    var onScreen=[start.screenX,start.screenY,end.screenX,end.screenY].every(Number.isFinite);
    var dx=onScreen?end.screenX-start.screenX:end.x-start.x,dy=onScreen?end.screenY-start.screenY:end.y-start.y,elapsed=end.time-start.time;
    if(state.mode==='paged' && Math.abs(dx)>=48 && Math.abs(dx)>Math.abs(dy)*1.5 && elapsed>=0 && elapsed<1500)return (dx<0)!==Boolean(state.rtl)?'next':'prev';
    if(elapsed>=0 && elapsed<450 && Math.hypot(dx,dy)<=12)return 'tap';
    return null;
  }
  // Chapter-scroll renders one spine item at a time. A vertical drag that
  // starts at a chapter edge and pulls past it continues into the neighbour.
  var CHAPTER_PULL_DISTANCE=96;
  function chapterPull(start,point,state){
    if(!start || !point || !state || mode(state.mode)!=='chapter-scroll' || state.selected || state.interactive || state.multitouch || !state.edge)return null;
    var dx=point.x-start.x,dy=point.y-start.y;
    if(Math.abs(dy)<12 || Math.abs(dy)<=Math.abs(dx)*1.5)return null;
    var direction=dy<0 && state.edge.bottom?'next':dy>0 && state.edge.top?'prev':null;
    if(!direction)return null;
    return {direction:direction,progress:Math.min(1,Math.abs(dy)/CHAPTER_PULL_DISTANCE)};
  }
  function location(raw,count,readingMode,geometry){
    var start=raw && raw.start;if(!start || !validCfi(start.cfi))return null;
    var displayed=start.displayed||{},chapter=Math.max(1,(Number(start.index)||0)+1);
    var visualPage=mode(readingMode)==='paged' && Number.isFinite(displayed.page)?displayed.page:null;
    var total=mode(readingMode)==='paged' && Number.isFinite(displayed.total)?displayed.total:null;
    var atStart=Boolean(raw.atStart),atEnd=Boolean(raw.atEnd);
    // Chromium may round a column offset down by a fraction of a CSS pixel.
    // Keep epub.js authoritative outside a 1px boundary, and for RTL layouts.
    if(visualPage!==null && total>0 && geometry && geometry.direction==='ltr' && geometry.pageWidth>0 && Number.isFinite(geometry.offset)){
      var boundary=Math.round(geometry.offset/geometry.pageWidth);
      if(Math.abs(geometry.offset-boundary*geometry.pageWidth)<=1){
        visualPage=Math.min(total,Math.max(1,boundary+1));
        atStart=chapter===(geometry.firstIndex ?? 0)+1 && visualPage===1;
        atEnd=chapter===(geometry.lastIndex ?? count-1)+1 && visualPage===total;
      }
    }
    var fraction=total?Math.max(0,(visualPage-1)/total):0;
    return {version:1,cfi:start.cfi,href:start.href||'',chapter:chapter,chapterCount:count,visualPage:visualPage,visualPageCount:total,progress:Math.min(1,Math.max(0,(chapter-1+fraction)/Math.max(1,count))),mode:mode(readingMode),atStart:atStart,atEnd:atEnd};
  }
  function installResizeAnchor(manager,readCfi,keepLayoutOnHeightChange){
    var original=manager.resize,anchor=null;
    function resize(width,height,target){
      // Scrolled chapters lay out by width only. A height-only change (a
      // status bar, the keyboard, a dialog) must not clear and redisplay the
      // whole chapter, which flashes it from the top before restoring.
      if(keepLayoutOnHeightChange && keepLayoutOnHeightChange() && this && this.stage && typeof this.stage.size==='function' && this._stageSize){
        var next=this.stage.size(width,height);
        if(next && next.width===this._stageSize.width){
          this._stageSize=next;
          if(this.viewSettings)this.viewSettings.height=next.height;
          if(typeof this.bounds==='function')this._bounds=this.bounds();
          return;
        }
      }
      if(validCfi(target))anchor=target;
      if(!anchor){var current=readCfi();if(validCfi(current))anchor=current;}
      // epub.js accepts a logical target as its third argument. Keep it across
      // keyboard/dialog reflows instead of adopting each new viewport start.
      return original.call(this,width,height,anchor || target);
    }
    manager.resize=resize;
    return {cfi:function(){return anchor;},invalidate:function(){anchor=null;},destroy:function(){if(manager.resize===resize)manager.resize=original;anchor=null;}};
  }
  // Paged LTR turns land on an absolute page boundary. epub.js turns with
  // `container.scrollLeft += delta`, and the WebView snaps every scroll offset
  // to a device pixel (393.09 instead of 393 at dpr 2.75), so the error adds up
  // page after page: the text slides sideways, slivers of the neighbouring
  // columns show at the edges (a long-press there selects across pages) and
  // the last page of a chapter can be skipped. Other cases stay with epub.js.
  function installPageSnap(manager){
    var next=manager.next,prev=manager.prev;
    function geometry(self){
      var settings=self.settings||{},layout=self.layout,container=self.container;
      if(!self.isPaginated || settings.axis!=='horizontal' || (settings.direction && settings.direction!=='ltr') || settings.fullsize)return null;
      if(!container || !layout || !(layout.delta>0) || !self.views || !self.views.length)return null;
      return {container:container,delta:layout.delta,index:Math.round(container.scrollLeft/layout.delta)};
    }
    function snappedNext(){
      var g=geometry(this);
      if(g && g.index*g.delta+g.container.offsetWidth+g.delta<=g.container.scrollWidth+1){
        this.scrollLeft=g.container.scrollLeft;
        this.scrollTo((g.index+1)*g.delta,0,true);
        return;
      }
      return next.apply(this,arguments);
    }
    function snappedPrev(){
      var g=geometry(this);
      if(g && g.index>0){
        this.scrollLeft=g.container.scrollLeft;
        this.scrollTo((g.index-1)*g.delta,0,true);
        return;
      }
      // A drifted first page (scrollLeft 0.09) must still go back a chapter.
      if(g && g.container.scrollLeft>0)g.container.scrollLeft=0;
      return prev.apply(this,arguments);
    }
    manager.next=snappedNext;manager.prev=snappedPrev;
    return {destroy:function(){if(manager.next===snappedNext)manager.next=next;if(manager.prev===snappedPrev)manager.prev=prev;}};
  }
  // Another reader names chapters from the root of the file ("OEBPS/c1.xhtml")
  // where epub.js names them from the package ("c1.xhtml").
  function spineHref(href,items){
    function clean(value){value=String(value||'').split('#')[0].replace(/^\/+/,'');try{return decodeURIComponent(value);}catch(_){return value;}}
    var wanted=clean(href),found=null;
    if(!wanted)return null;
    (items||[]).some(function(item){if(clean(item.href)===wanted){found=item;return true;}return false;});
    if(!found){
      var close=(items||[]).filter(function(item){var own=clean(item.href);return own && (wanted.slice(-own.length-1)==='/'+own || own.slice(-wanted.length-1)==='/'+wanted);});
      if(close.length)found=close.sort(function(a,b){return b.href.length-a.href.length;})[0];
    }
    return found;
  }
  // A place is a CFI, or a chapter and how far into it: "c1.xhtml#papyrus-progress=0.42".
  function placeTarget(place,items){
    var match=/^(.+)#papyrus-progress=([\d.]+)$/.exec(place||'');
    if(!match)return place;
    var item=spineHref(match[1],items),fraction=Number(match[2]);
    return item?item.href+'#papyrus-progress='+(fraction>=0 && fraction<=1?fraction:0):null;
  }
  function placeFraction(target){var match=/#papyrus-progress=([\d.]+)$/.exec(typeof target==='string'?target:'');return match?Number(match[1]):null;}
  // A highlight made in another reader comes with its quote and no CFI: the
  // text is found by the quote and its surroundings (resolveRange).
  function localAnnotation(annotation,items){
    var anchor=annotation && annotation.anchor,readium=annotation && annotation.readiumLocator;
    if(!anchor && readium && readium.text && readium.text.highlight)anchor={href:readium.href,quote:readium.text.highlight,prefix:readium.text.before,suffix:readium.text.after};
    if(!anchor || anchor.cfiRange || !anchor.quote)return annotation;
    var item=spineHref(anchor.href,items);
    if(!item)return annotation;
    var index=items.indexOf(item),local={};
    for(var key in annotation)local[key]=annotation[key];
    local.anchor={version:1,kind:'epub-cfi',cfiRange:'epubcfi('+(item.cfiBase || '/6/'+(index+1)*2)+'!/4)',href:item.href,spineIndex:index,documentId:anchor.documentId,quote:anchor.quote,prefix:anchor.prefix,suffix:anchor.suffix};
    return local;
  }
  // WebKit never calls listeners inside a frame whose sandbox forbids scripts,
  // not even the reader's own (https://bugs.webkit.org/show_bug.cgi?id=218086):
  // taps, selection and highlights would be dead on the iPhone. There the
  // frame allows scripts and the book's own code is stopped twice: it is taken
  // out of the chapter, and a policy inside the chapter refuses any left over.
  function needsScriptedFrames(userAgent){
    return /AppleWebKit/i.test(userAgent||'') && !/Chrome|Chromium|CriOS|Android|jsdom/i.test(userAgent||'');
  }
  function disarm(root){
    // epub.js hands over the chapter's document.
    if(root && root.nodeType===9)root=root.documentElement;
    var doc=root && root.ownerDocument;
    if(!doc)throw new Error('EPUB chapter could not be made safe');
    var all=Array.prototype.slice.call(root.getElementsByTagName('*'));
    all.concat(root).forEach(function(node){
      var name=(node.localName||'').toLowerCase();
      if(/^(script|iframe|frame|object|embed|base)$/.test(name) || (name==='meta' && node.getAttribute('http-equiv'))){if(node.parentNode)node.parentNode.removeChild(node);return;}
      Array.prototype.slice.call(node.attributes||[]).forEach(function(attribute){
        var key=(attribute.localName||attribute.name).toLowerCase(),value=String(attribute.value).replace(/[\u0000-\u0020]+/g,'');
        if(/^on/.test(key) || key==='srcdoc' || /^(javascript|vbscript):/i.test(value))node.removeAttributeNode(attribute);
      });
    });
    var head=all.filter(function(node){return (node.localName||'').toLowerCase()==='head';})[0];
    if(!head){head=doc.createElementNS(root.namespaceURI,'head');root.insertBefore(head,root.firstChild);}
    var policy=doc.createElementNS(root.namespaceURI,'meta');
    policy.setAttribute('http-equiv','Content-Security-Policy');
    policy.setAttribute('content',"script-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'");
    head.insertBefore(policy,head.firstChild);
  }
  // True when chapters may run in a frame that lets the reader listen.
  function installScriptedFrames(book,userAgent){
    var hooks=book && book.spine && book.spine.hooks;
    if(!needsScriptedFrames(userAgent) || !hooks || !hooks.content || typeof hooks.content.register!=='function')return false;
    hooks.content.register(disarm);
    return true;
  }
  // Book percentages need a CFI every 150 characters. epub.js counts a node's
  // siblings from the first one for each CFI, which blocked the page for
  // seconds in chapters with thousands of paragraphs. While one chapter is
  // parsed (a detached document that does not change) count them once.
  function installFastLocations(locations,CFI){
    var proto=CFI && CFI.prototype;
    if(!locations || typeof locations.parse!=='function' || !proto || typeof proto.position!=='function')return;
    var parse=locations.parse;
    locations.parse=function(){
      var position=proto.position,parents=new Map();
      proto.position=function(node){
        var parent=node && node.parentNode;
        if(!parent || (node.nodeType!==1 && node.nodeType!==3))return position.apply(this,arguments);
        var index=parents.get(parent);
        if(!index){
          var elements=0,texts=0;index=new Map();parents.set(parent,index);
          for(var child=parent.firstChild;child;child=child.nextSibling){
            if(child.nodeType===1)index.set(child,elements++);
            else if(child.nodeType===3)index.set(child,texts++);
          }
        }
        return index.has(node)?index.get(node):position.apply(this,arguments);
      };
      try{return parse.apply(this,arguments);}finally{proto.position=position;}
    };
  }
  // Continuous scroll: chapters stacked in one column, like a single long
  // sheet. epub.js "default" shows one chapter at a time and its own
  // "continuous" manager changes the content above the reader while it moves,
  // which stalls the page (writing scrollTop cancels the momentum on iOS).
  // Here the next chapter is always ready below, and whatever happens above
  // the reader (adding the previous chapter, dropping far ones) waits until
  // the page is still.
  var FLOW_AHEAD=2.5,FLOW_BEHIND=3,FLOW_KEEP=8,FLOW_STILL_MS=180;
  function installContinuous(rendition){
    var requireManager=rendition.requireManager;
    rendition.requireManager=function(){
      var Manager=requireManager.apply(this,arguments);
      return function(options){return continuous(new Manager(options));};
    };
  }
  function continuous(m){
    var run=0,loading=null,timer=null,movedAt=0,touching=false,failed={},base={},shift=0;
    ['render','display','next','prev','clear','destroy','afterDisplayed','createView','currentLocation'].forEach(function(name){base[name]=m[name];});
    // Vertical writing and fixed layout keep one chapter at a time.
    function active(){return Boolean(m.container && m.views && !m.isPaginated && m.settings.axis==='vertical' && m.layout && m.layout.name!=='pre-paginated');}
    function height(){return Math.max(1,m.container.clientHeight);}
    function topOf(view){return view.element.getBoundingClientRect().top-m.container.getBoundingClientRect().top+m.container.scrollTop;}
    function setTop(value){
      var before=m.container.scrollTop;m.ignore=true;m.container.scrollTop=value;
      // Nothing moved: no scroll event will come to clear the flag.
      if(m.container.scrollTop===before)m.ignore=false;
      m.scrollTop=m.container.scrollTop;
    }
    // The height above the reader changed, not the reader's place.
    function hold(at,delta){setTop(at+delta);shift+=m.container.scrollTop-at;}
    function still(){return !touching && Date.now()-movedAt>=FLOW_STILL_MS;}
    function selected(view){try{var s=view.contents.window.getSelection();return Boolean(s && !s.isCollapsed);}catch(_){return false;}}
    function later(){clearTimeout(timer);timer=setTimeout(function(){timer=null;grow();},FLOW_STILL_MS+20);}
    // WebKit postpones the layout callbacks of a frame that is off screen, so a
    // chapter would only take its real height when the reader reaches it, and
    // the text would jump. Measure it here, before it is seen.
    function measure(view){
      for(var i=0;i<12 && view.displayed && view.contents;i++){
        var before=view._height;
        try{view.expand();}catch(_){return;}
        if(Math.abs(view._height-before)<1)return;
      }
    }
    function watch(view){
      var doc=view.contents && view.contents.document,mine=run;
      if(!doc)return;
      function again(){if(mine===run && m.views.indexOf(view)>=0)measure(view);}
      Array.prototype.forEach.call(doc.images || [],function(image){if(!image.complete){image.addEventListener('load',again);image.addEventListener('error',again);}});
      if(doc.fonts && doc.fonts.ready)doc.fonts.ready.then(again);
      measure(view);
    }
    function add(section,above){
      var mine=run,view;
      loading=(above?m.prepend(section):m.append(section)).then(function(){
        if(mine!==run)return;
        view=above?m.views.first():m.views.last();watch(view);view.show();
      },function(){failed[section.index]=true;}).then(function(){if(mine===run){loading=null;grow();}});
      // A chapter that fails to load must not leave a hole that is retried forever.
      return loading;
    }
    function drop(view,above){
      var size=above?view.element.getBoundingClientRect().height:0,at=m.container.scrollTop;
      m.emit('removed',view);m.views.remove(view);
      if(above)hold(at,-size);
    }
    function grow(){
      if(loading || !active() || !m.views.length)return;
      var at=m.container.scrollTop,h=height(),first=m.views.first(),last=m.views.last(),section;
      if(!first.displayed || !last.displayed)return;
      if(m.container.scrollHeight-at-h<h*FLOW_AHEAD && (section=last.section.next()) && !failed[section.index]){add(section,false);return;}
      if(!still()){later();return;}
      if(at<h*FLOW_BEHIND && (section=first.section.prev()) && !failed[section.index]){add(section,true);return;}
      while(m.views.length>1 && (first=m.views.first()) && topOf(first)+first.element.getBoundingClientRect().height<m.container.scrollTop-h*FLOW_KEEP && !selected(first))drop(first,true);
      while(m.views.length>1 && (last=m.views.last()) && topOf(last)>m.container.scrollTop+h*(FLOW_KEEP+1) && !selected(last))drop(last,false);
    }
    function moved(){movedAt=Date.now();if(!loading)grow();later();}
    function touch(e){touching=Boolean(e.touches && e.touches.length);if(!touching)later();}
    m.render=function(){
      var result=base.render.apply(m,arguments);
      // Browsers that anchor the scroll themselves would compensate twice.
      m.container.style.overflowAnchor='none';
      m.container.setAttribute('data-papyrus-continuous','');
      var doc=m.container.ownerDocument;
      if(doc && doc.head && !doc.getElementById('papyrus-continuous')){
        var style=doc.createElement('style');style.id='papyrus-continuous';
        // Drawn over the page so it takes no height from the chapters.
        style.textContent='[data-papyrus-continuous]>.epub-view{position:relative}[data-papyrus-continuous]>.epub-view+.epub-view::before{content:"";position:absolute;z-index:1;top:28px;left:0;right:0;height:1px;background:currentColor;opacity:.16;pointer-events:none}';
        doc.head.appendChild(style);
      }
      m.container.addEventListener('scroll',moved,{passive:true});
      return result;
    };
    m.clear=function(){run+=1;loading=null;failed={};touching=false;clearTimeout(timer);timer=null;return base.clear.apply(m,arguments);};
    m.destroy=function(){if(m.container)m.container.removeEventListener('scroll',moved);var result=base.destroy.apply(m,arguments);clearTimeout(timer);return result;};
    m.afterDisplayed=function(view){
      var doc=view.contents && view.contents.document;
      if(doc)['touchstart','touchend','touchcancel'].forEach(function(name){doc.addEventListener(name,touch,{passive:true});});
      return base.afterDisplayed.apply(m,arguments);
    };
    // A chapter above the reader changed height: keep the text in place. The
    // offset is read before the change because a shrinking chapter clamps it.
    m.counter=function(){};
    m.createView=function(){
      var view=base.createView.apply(m,arguments),reframe=view.reframe;
      view.reframe=function(){
        if(!active() || !view.element.parentNode)return reframe.apply(view,arguments);
        var at=m.container.scrollTop,box=view.element.getBoundingClientRect(),top=topOf(view),bottom=top+box.height;
        // With only its last lines on screen, a chapter is anchored by its end.
        var above=view!==m.views.last() && (bottom<=at+1 || top<at && bottom<=at+height());
        var result=reframe.apply(view,arguments),delta=above?view.element.getBoundingClientRect().height-box.height:0;
        if(delta)hold(at,delta);
        return result;
      };
      return view;
    };
    function offsetIn(view,target){
      var fraction=placeFraction(target);
      return fraction===null?view.locationOf(target).top:fraction*view.element.getBoundingClientRect().height;
    }
    m.display=function(section,target){
      var view=active() && section?m.views.find(section):null;
      if(!view || !view.displayed)return base.display.apply(m,arguments).then(function(result){
        if(active() && m.views.length){
          watch(m.views.first());
          if(placeFraction(target)!==null)setTop(offsetIn(m.views.first(),target));
        }
        setTimeout(grow,0);return result;
      });
      // After a font or spacing change the open chapters still have old heights.
      m.views.displayed().forEach(measure);
      var top=topOf(view);
      if(target && target!==section.href && typeof target!=='number')top+=offsetIn(view,target);
      setTop(top);later();
      return Promise.resolve();
    };
    // No pages to turn: move by almost a screen, keeping the last lines in view.
    function screen(direction){
      if(!active())return direction>0?base.next.call(m):base.prev.call(m);
      return Promise.resolve(loading).then(function(){m.container.scrollBy({top:direction*Math.round(height()*.88),behavior:'smooth'});});
    }
    m.next=function(){return screen(1);};
    m.prev=function(){return screen(-1);};
    // Every stop asks for the location, and epub.js lays all open chapters out
    // again first. Sizes only change through resize(), which already does it.
    m.currentLocation=function(){return active()?(m.location=m.scrolledLocation()):base.currentLocation.apply(m,arguments);};
    m.papyrusContinuous=active;
    // How far the reader moved, whatever chapters came or went above: only
    // near the start of the book does it read as the top.
    m.papyrusTravel=function(){
      var at=m.container.scrollTop;
      return !m.views.length || !m.views.first().section.prev() && at<48?at:Math.max(48,100000+at-shift);
    };
    m.papyrusPlace=function(index){
      var view=active()?m.views.displayed().filter(function(item){return item.section.index===index;})[0]:null,size=view?view.element.getBoundingClientRect().height:0;
      return size>0?Math.max(0,Math.min(1,(m.container.scrollTop-topOf(view))/size)):null;
    };
    return m;
  }
  // Bounding rect of a chapter selection in the WebView viewport. The range
  // rect is relative to the chapter iframe; the iframe rect already includes
  // the manager container scroll (paged columns and chapter-scroll alike).
  function selectionRect(range,frame){
    if(!range || typeof range.getBoundingClientRect!=='function')return null;
    var r=range.getBoundingClientRect();
    if(!r || !(r.width>0 || r.height>0))return null;
    var f=frame && typeof frame.getBoundingClientRect==='function'?frame.getBoundingClientRect():null;
    var x=(f?f.left:0)+r.left,y=(f?f.top:0)+r.top;
    if(![x,y,r.width,r.height].every(Number.isFinite))return null;
    return {x:Math.round(x),y:Math.round(y),width:Math.round(r.width),height:Math.round(r.height)};
  }
  // Reader typography. Every rule skips the annotation layer so highlights,
  // ink and note buttons keep their own geometry and fonts.
  var TYPE_FONTS={serif:'Georgia, "Iowan Old Style", "Times New Roman", "Noto Serif", serif',sans:'-apple-system, Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',mono:'ui-monospace, Menlo, "Roboto Mono", "DejaVu Sans Mono", monospace'};
  var TYPE_MARGINS={narrow:'0.5em',medium:'1.5em',wide:'3em'};
  var NOT_OVERLAY=':not([data-papyrus-overlay]):not([data-papyrus-overlay] *)';
  // Host fonts (the app's own typefaces), embedded as data URLs.
  var CUSTOM_FONTS={};
  function registerFonts(list){
    CUSTOM_FONTS={};
    (Array.isArray(list)?list:[]).forEach(function(f){
      if(!f||!/^[a-z0-9-]{1,40}$/.test(f.id)||!/^[A-Za-z0-9 _-]{1,60}$/.test(f.family)||typeof f.src!=='string'||!/^data:(font\/(ttf|otf|woff2?)|application\/(x-font-ttf|font-woff2?|octet-stream));base64,[A-Za-z0-9+\/=]+$/.test(f.src))return;
      CUSTOM_FONTS['custom:'+f.id]={family:f.family,src:f.src};
    });
  }
  function customFamily(id){return CUSTOM_FONTS[id]?"'"+CUSTOM_FONTS[id].family+"', "+TYPE_FONTS.sans:null;}
  function typography(value){
    var v=value||{},line=Number(v.lineHeight);
    var custom=typeof v.fontFamily==='string'&&/^custom:[a-z0-9-]{1,40}$/.test(v.fontFamily);
    return {fontFamily:TYPE_FONTS[v.fontFamily]||custom?v.fontFamily:'original',lineHeight:Number.isFinite(line)&&line>=1&&line<=2.5?Math.round(line*100)/100:null,
      margin:TYPE_MARGINS[v.margin]?v.margin:'original',textAlign:v.textAlign==='justify'||v.textAlign==='left'?v.textAlign:'original'};
  }
  function typographyCss(value){
    var t=typography(value),css='';
    var family=TYPE_FONTS[t.fontFamily]||customFamily(t.fontFamily);
    if(CUSTOM_FONTS[t.fontFamily])css+="@font-face { font-family: '"+CUSTOM_FONTS[t.fontFamily].family+"'; src: url("+CUSTOM_FONTS[t.fontFamily].src+"); font-display: block; } ";
    if(t.fontFamily!=='original'&&family){
      // Code keeps a monospace face unless the reader chose monospace anyway.
      css+='html, body, body *'+NOT_OVERLAY+':not(code):not(pre):not(kbd):not(samp):not(code *):not(pre *) { font-family: '+family+' !important; }';
    }
    if(t.lineHeight!==null)css+=' body, body *'+NOT_OVERLAY+' { line-height: '+t.lineHeight+' !important; }';
    if(t.margin!=='original')css+=' body > *'+NOT_OVERLAY+':not(img):not(svg):not(hr) { margin-left: '+TYPE_MARGINS[t.margin]+' !important; margin-right: '+TYPE_MARGINS[t.margin]+' !important; }';
    if(t.textAlign!=='original'){
      css+=' body p, body li, body blockquote, body dd, body div'+NOT_OVERLAY+' { text-align: '+t.textAlign+' !important; }';
      if(t.textAlign==='justify')css+=' body p { -webkit-hyphens: auto; hyphens: auto; }';
    }
    return css.trim();
  }
  function install(contents,config){
    var doc=contents.document,win=contents.window,start=null,blocked=false,edge=null,pull=null;
    function point(e){var t=e.changedTouches&&e.changedTouches[0]||e.touches&&e.touches[0];return t?{x:t.clientX,y:t.clientY,screenX:t.screenX,screenY:t.screenY,time:Date.now()}:null;}
    function selected(){return Boolean(String(win.getSelection()||'').trim()) || config.blocked();}
    function interactive(target){return Boolean(target && target.closest && target.closest('a,button,input,textarea,select,[contenteditable="true"],[data-papyrus-overlay],[data-papyrus-ink-capture]'));}
    function showPull(next){if(next===pull || next && pull && next.direction===pull.direction && next.progress===pull.progress)return;pull=next;if(config.pull)config.pull(next);}
    function begin(e){start=point(e);blocked=e.touches.length!==1 || selected() || interactive(e.target);edge=!blocked && config.mode()==='chapter-scroll' && config.edge?config.edge():null;showPull(null);}
    function pullAt(finish){return config.current()?chapterPull(start,finish,{mode:config.mode(),edge:edge,selected:selected(),interactive:blocked,multitouch:blocked}):null;}
    function invalidateScroll(finish){if(config.current() && start && finish && config.mode()==='chapter-scroll' && !blocked && !selected() && Math.abs(finish.y-start.y)>12 && Math.abs(finish.y-start.y)>Math.abs(finish.x-start.x) && config.interact)config.interact();}
    function move(e){if(e.touches.length!==1)blocked=true;var finish=point(e);invalidateScroll(finish);showPull(blocked?null:pullAt(finish));}
    function end(e){var finish=point(e);invalidateScroll(finish);var chapter=blocked?null:pullAt(finish);showPull(null);var action=gesture(start,finish,{mode:config.mode(),rtl:config.rtl(),selected:selected(),interactive:blocked||interactive(e.target)||Boolean(config.annotationHit && config.annotationHit(point(e))),multitouch:blocked});start=null;edge=null;if(!config.current())return;if(chapter && chapter.progress>=1)config.turn(chapter.direction==='next'?1:-1,'chapter-pull');else if(action==='tap')config.tap();else if(action)config.turn(action==='next'?1:-1);}
    function cancel(){start=null;blocked=true;edge=null;showPull(null);}
    function link(e){if(config.current() && e.target?.closest?.('a') && config.interact)config.interact();}
    doc.addEventListener('touchstart',begin,{passive:true});doc.addEventListener('touchmove',move,{passive:true});doc.addEventListener('touchend',end,{passive:true});doc.addEventListener('touchcancel',cancel,{passive:true});doc.addEventListener('click',link);
    return function(){showPull(null);doc.removeEventListener('touchstart',begin);doc.removeEventListener('touchmove',move);doc.removeEventListener('touchend',end);doc.removeEventListener('touchcancel',cancel);doc.removeEventListener('click',link);};
  }
  root.PapyrusEpubReader={mode:mode,validCfi:validCfi,options:options,gesture:gesture,chapterPull:chapterPull,location:location,installResizeAnchor:installResizeAnchor,installPageSnap:installPageSnap,installContinuous:installContinuous,installFastLocations:installFastLocations,installScriptedFrames:installScriptedFrames,disarm:disarm,placeTarget:placeTarget,localAnnotation:localAnnotation,selectionRect:selectionRect,typography:typography,typographyCss:typographyCss,registerFonts:registerFonts,install:install};
})(typeof window==='undefined'?globalThis:window);

/* @papyrus-epub-reader:end */
/* @papyrus-epub-annotations:start */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PapyrusEpubAnnotations = factory();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  function validAnchor(anchor) {
    return anchor && anchor.version === 1 && anchor.kind === 'epub-cfi' &&
      typeof anchor.cfiRange === 'string' && anchor.cfiRange.length <= 4096 && /^epubcfi\([^\n<>]+\)$/.test(anchor.cfiRange) &&
      typeof anchor.href === 'string' && !/^(javascript|data):/i.test(anchor.href) &&
      typeof anchor.quote === 'string' && anchor.quote.length > 0 && anchor.quote.length <= 100000;
  }
  function simplifyPath(points, tolerance, maxPoints) {
    if (!Array.isArray(points) || points.length <= 2) return Array.isArray(points) ? points.slice() : [];
    tolerance = Number.isFinite(tolerance) ? Math.max(0, tolerance) : 1.5;
    maxPoints = Number.isSafeInteger(maxPoints) ? Math.max(2, maxPoints) : 512;
    var keep = new Uint8Array(points.length); keep[0] = 1; keep[points.length - 1] = 1;
    var stack = [[0, points.length - 1]], toleranceSquared = tolerance * tolerance;
    while (stack.length) {
      var interval = stack.pop(), first = interval[0], last = interval[1], a = points[first], b = points[last];
      var dx = b.x - a.x, dy = b.y - a.y, lengthSquared = dx * dx + dy * dy, maxDistance = toleranceSquared, split = -1;
      for (var i = first + 1; i < last; i++) {
        var p = points[i], ratio = lengthSquared ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)) : 0;
        var px = a.x + ratio * dx, py = a.y + ratio * dy, ox = p.x - px, oy = p.y - py, distance = ox * ox + oy * oy;
        if (distance > maxDistance) { maxDistance = distance; split = i; }
      }
      if (split >= 0) { keep[split] = 1; stack.push([first, split], [split, last]); }
    }
    var result = []; for (var j = 0; j < points.length; j++) if (keep[j]) result.push(points[j]);
    if (result.length <= maxPoints) return result;
    var capped = []; for (var k = 0; k < maxPoints; k++) capped.push(result[Math.round(k * (result.length - 1) / (maxPoints - 1))]);
    return capped;
  }
  function compactGesturePoints(points, maxPoints) {
    if (!Array.isArray(points)) return [];
    maxPoints = Number.isSafeInteger(maxPoints) ? Math.max(2, maxPoints) : 1024;
    if (points.length <= maxPoints) return points.slice();
    var compacted = [];
    for (var i = 0; i < maxPoints; i++) compacted.push(points[Math.round(i * (points.length - 1) / (maxPoints - 1))]);
    return compacted;
  }
  function densifyPath(points, maxStep, maxPoints) {
    if (!Array.isArray(points) || !points.length) return [];
    if (points.length === 1) return points.slice();
    maxStep = Number.isFinite(maxStep) ? Math.max(1, maxStep) : 12;
    maxPoints = Number.isSafeInteger(maxPoints) ? Math.max(2, maxPoints) : 512;
    var cumulative = [0], total = 0;
    for (var i = 1; i < points.length; i++) {
      if (![points[i-1].x,points[i-1].y,points[i].x,points[i].y].every(Number.isFinite)) return [];
      total += Math.hypot(points[i].x-points[i-1].x, points[i].y-points[i-1].y);
      cumulative.push(total);
    }
    if (!total) return [points[0], points[points.length-1]];
    var intervals = Math.min(maxPoints-1, Math.max(1, Math.ceil(total/maxStep))), result = [], segment = 1;
    for (var sample = 0; sample <= intervals; sample++) {
      var distance = total*sample/intervals;
      while (segment < cumulative.length-1 && cumulative[segment] < distance) segment++;
      var start = points[segment-1], end = points[segment], span = cumulative[segment]-cumulative[segment-1];
      var ratio = span ? (distance-cumulative[segment-1])/span : 0;
      result.push({x:start.x+(end.x-start.x)*ratio,y:start.y+(end.y-start.y)*ratio});
    }
    return result;
  }
  function createSpatialIndex(entries, cellSize) {
    cellSize = Number.isFinite(cellSize) ? Math.max(8, cellSize) : 64;
    var cells = new Map();
    entries.forEach(function(entry) {
      var left = Math.floor(entry.left / cellSize), right = Math.floor(entry.right / cellSize);
      var top = Math.floor(entry.top / cellSize), bottom = Math.floor(entry.bottom / cellSize);
      for (var x = left; x <= right; x++) for (var y = top; y <= bottom; y++) {
        var key = x + ':' + y, bucket = cells.get(key); if (!bucket) { bucket = []; cells.set(key, bucket); } bucket.push(entry);
      }
    });
    return {cells:cells,cellSize:cellSize};
  }
  function queryNearestTextRect(index, x, y, maxDistance) {
    if (!index || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(maxDistance) || maxDistance < 0) return null;
    var size = index.cellSize, minX = Math.floor((x-maxDistance)/size), maxX = Math.floor((x+maxDistance)/size);
    var minY = Math.floor((y-maxDistance)/size), maxY = Math.floor((y+maxDistance)/size), seen = new Set(), best = null;
    for (var cx=minX; cx<=maxX; cx++) for (var cy=minY; cy<=maxY; cy++) {
      var bucket = index.cells.get(cx+':'+cy); if (!bucket) continue;
      bucket.forEach(function(entry) {
        if (seen.has(entry)) return; seen.add(entry);
        var nearestX = Math.max(entry.left,Math.min(entry.right,x)), nearestY = Math.max(entry.top,Math.min(entry.bottom,y));
        var dx=x-nearestX,dy=y-nearestY,distance=Math.sqrt(dx*dx+dy*dy);
        if (distance<=maxDistance && (!best || distance<best.distance)) best={entry:entry,distance:distance,x:nearestX,y:nearestY};
      });
    }
    return best;
  }
  function textNodes(document) {
    var walker = document.createTreeWalker(document.body, 4);
    var nodes = [], text = '', node;
    while ((node = walker.nextNode())) {
      if (node.parentElement.closest('script,style,[data-papyrus-overlay]')) continue;
      nodes.push({node:node, start:text.length}); text += node.textContent;
    }
    return {nodes:nodes,text:text};
  }
  function recoverRange(document, anchor) {
    var source = textNodes(document), match = null, start = source.text.indexOf(anchor.quote);
    while (start >= 0) {
      var end = start + anchor.quote.length;
      if ((!anchor.prefix || source.text.slice(Math.max(0,start-anchor.prefix.length),start) === anchor.prefix) &&
          (!anchor.suffix || source.text.slice(end,end+anchor.suffix.length) === anchor.suffix)) {
        if (match) return null; match = {start:start,end:end};
      }
      start = source.text.indexOf(anchor.quote,start+1);
    }
    if (!match) return null;
    var range = document.createRange();
    var first = source.nodes.find(function(n){return n.start+n.node.length > match.start;});
    var last = source.nodes.find(function(n){return n.start+n.node.length >= match.end;});
    if (!first || !last) return null;
    range.setStart(first.node,match.start-first.start); range.setEnd(last.node,match.end-last.start);
    return range;
  }
  function resolveRange(contents, anchor) {
    if (!validAnchor(anchor)) return null;
    try { var range = contents.range(anchor.cfiRange); if (range && range.toString() === anchor.quote) return range; } catch (_) {}
    return recoverRange(contents.document,anchor);
  }
  // Context around a boundary, read from the neighbouring text nodes only.
  // Same text as Range#toString() over body, without copying the whole
  // section on every selectionchange (a long chapter froze iOS WKWebView).
  function nodeAfterBoundary(root, container, offset) {
    if (container.nodeType !== 3 && offset < container.childNodes.length) return container.childNodes[offset];
    var node = container;
    while (node && node !== root && !node.nextSibling) node = node.parentNode;
    return !node || node === root ? null : node.nextSibling;
  }
  function textBefore(root, container, offset, limit) {
    var doc = root.ownerDocument, walker = doc.createTreeWalker(root, 4), text = '', node;
    if (container.nodeType === 3) { text = container.data.slice(0, offset); walker.currentNode = container; }
    else {
      var next = nodeAfterBoundary(root, container, offset);
      if (next) walker.currentNode = next;
      else { walker.currentNode = root; node = walker.lastChild(); while (node && walker.lastChild()) node = walker.currentNode; if (node) { text = node.data; walker.currentNode = node; } }
    }
    while (text.length < limit && (node = walker.previousNode())) text = node.data + text;
    return text.slice(-limit);
  }
  function textAfter(root, container, offset, limit) {
    var doc = root.ownerDocument, walker = doc.createTreeWalker(root, 4), text = '', node;
    if (container.nodeType === 3) { text = container.data.slice(offset); walker.currentNode = container; }
    else {
      var next = nodeAfterBoundary(root, container, offset);
      if (!next) return '';
      if (next.nodeType === 3) text = next.data;
      walker.currentNode = next;
    }
    while (text.length < limit && (node = walker.nextNode())) text += node.data;
    return text.slice(0, limit);
  }
  function selection(contents, cfiRange, href, documentId) {
    var range;
    try { range = contents.range(cfiRange); } catch (_) { return null; }
    if (!range || !range.toString()) return null;
    var body = contents.document.body;
    var anchor = {version:1,kind:'epub-cfi',cfiRange:cfiRange,href:href,spineIndex:contents.sectionIndex,documentId:documentId,quote:range.toString(),prefix:textBefore(body,range.startContainer,range.startOffset,48),suffix:textAfter(body,range.endContainer,range.endOffset,48)};
    return validAnchor(anchor) ? anchor : null;
  }
  // Ink eraser hit test: rendered stroke polylines (body coordinates) keyed by
  // annotation id. Returns the id of the top-most stroke within reach.
  function inkHitAt(entries, x, y, slop) {
    var found = null;
    entries.forEach(function(entry, id) {
      var reach = Math.max(0, slop || 0) + (entry.stroke || 0) / 2;
      entry.paths.forEach(function(points) {
        for (var i = 0; i < points.length; i++) {
          var a = points[i], b = points[i + 1] || a;
          var dx = b.x - a.x, dy = b.y - a.y, length = dx * dx + dy * dy;
          var t = length ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length)) : 0;
          if (Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)) <= reach) { found = id; return; }
        }
      });
    });
    return found;
  }
  function install(contents, options) {
    var doc = contents.document, win = contents.window, alive = true, frame = 0;
    var overlay = doc.createElement('div'); overlay.dataset.papyrusOverlay = 'annotations';
    overlay.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:0;pointer-events:none;z-index:3';
    var originalPosition=doc.body.style.position;
    if(win.getComputedStyle(doc.body).position==='static')doc.body.style.position='relative';
    doc.body.appendChild(overlay);
    var registry = new Map(), hitRegions = [];
    var inkRegistry = new Map(), inkHitPaths = new Map(), rangeCache = new Map(), spatialIndex = null, activeGesture = null, inkConfig = {enabled:false,preset:'ink'};
    var inkSvg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
    inkSvg.setAttribute('data-papyrus-ink-overlay','');
    inkSvg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none;z-index:1';
    overlay.appendChild(inkSvg);
    var previewSvg = doc.createElementNS('http://www.w3.org/2000/svg','svg');
    previewSvg.setAttribute('data-papyrus-ink-preview-overlay','');
    previewSvg.style.cssText = 'position:fixed;left:0;top:0;overflow:hidden;pointer-events:none;z-index:2147482999';
    doc.documentElement.appendChild(previewSvg);
    var inkCanvas = doc.createElement('canvas');
    inkCanvas.dataset.papyrusInkCapture = '';
    inkCanvas.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;z-index:2147483000;background:transparent;pointer-events:none;touch-action:none';
    doc.documentElement.appendChild(inkCanvas);
    var inkContext = null; try { if(typeof win.CanvasRenderingContext2D==='function')inkContext = inkCanvas.getContext('2d'); } catch (_) {}
    function resizeCanvas() {
      // The capture canvas covers the whole chapter: with the pen off it stays
      // 1x1 instead of holding tens of megabytes per open chapter.
      if(!inkConfig.enabled){inkCanvas.style.width=inkCanvas.style.height='1px';inkCanvas.width=inkCanvas.height=1;return;}
      var ratio = Math.max(1,Math.min(3,win.devicePixelRatio || 1));
      var width=Math.max(1,Math.min(4096,win.innerWidth||1));
      var height=Math.max(1,Math.min(4096,win.innerHeight||1));
      inkCanvas.style.width=width+'px';inkCanvas.style.height=height+'px';
      previewSvg.setAttribute('width',String(width));previewSvg.setAttribute('height',String(height));
      previewSvg.setAttribute('viewBox','0 0 '+width+' '+height);
      inkCanvas.width = Math.round(width*ratio); inkCanvas.height = Math.round(height*ratio);
      if (inkContext) { inkContext.setTransform(ratio,0,0,ratio,0,0); inkContext.clearRect(0,0,width,height); }
    }
    function collectTextRects() {
      var walker = doc.createTreeWalker(doc.body,4), node, entries=[];
      while ((node=walker.nextNode())) {
        var parent=node.parentElement;
        if (!parent || parent.closest('script,style,noscript,textarea,[data-papyrus-overlay],[data-papyrus-ink-capture]')) continue;
        var text=node.nodeValue || '', style=win.getComputedStyle(parent), computed=parseFloat(style.lineHeight);
        for (var start=0; start<text.length;) {
          var end=Math.min(text.length,start+24), last=text.charCodeAt(end-1), next=text.charCodeAt(end);
          if(end<text.length&&last>=0xD800&&last<=0xDBFF&&next>=0xDC00&&next<=0xDFFF)end++;
          var range=doc.createRange(); range.setStart(node,start); range.setEnd(node,end);
          var rects=[]; try { rects=Array.from(range.getClientRects()); } catch (_) {}
          rects.forEach(function(rect) {
            if (!(rect.width>0 && rect.height>0)) return;
            entries.push({left:rect.left+win.scrollX,top:rect.top+win.scrollY,right:rect.right+win.scrollX,bottom:rect.bottom+win.scrollY,width:rect.width,height:rect.height,
              node:node,start:start,end:end,lineHeight:Number.isFinite(computed)&&computed>0?computed:rect.height});
          });
          start=end;
        }
      }
      return entries;
    }
    // Only the pen reads the index, and measuring every line of a chapter is
    // slow: build it with the pen on, drop it otherwise.
    function rebuildSpatialIndex() { spatialIndex=inkConfig.enabled?createSpatialIndex(collectTextRects(),64):null; rangeCache.clear(); }
    function inkViewportExtent() {
      var root=doc.documentElement,body=doc.body,bodyRect=body.getBoundingClientRect();
      var width=root.clientWidth||body.clientWidth||bodyRect.width||win.innerWidth||1;
      var height=root.clientHeight||body.clientHeight||bodyRect.height||win.innerHeight||1;
      return Math.max(1,Math.min(4096,width),Math.min(4096,height));
    }
    function inkStrokeWidthPx(width,preset) {
      var scale=preset==='highlight'?0.8:preset==='underline'?0.1:0.15;
      return Math.max(1,Math.min(24,(Number.isFinite(width)?width:0.006)*inkViewportExtent()*scale));
    }
    function closestGlyph(entry,x,y,maxDistance) {
      var source=(entry.node.nodeValue || '').slice(entry.start,entry.end), best=null, offset=0;
      for (var glyph of source) {
        var range=doc.createRange(); range.setStart(entry.node,entry.start+offset); range.setEnd(entry.node,entry.start+offset+glyph.length); offset+=glyph.length;
        var rects=[]; try { rects=Array.from(range.getClientRects()); } catch (_) {}
        rects.forEach(function(rect) {
          if (!(rect.width>0 && rect.height>0)) return;
          var nx=Math.max(rect.left+win.scrollX,Math.min(rect.right+win.scrollX,x)), ny=Math.max(rect.top+win.scrollY,Math.min(rect.bottom+win.scrollY,y));
          var dx=x-nx,dy=y-ny,distance=Math.sqrt(dx*dx+dy*dy);
          if (distance<=maxDistance && (!best || distance<best.distance)) best={range:range,rect:rect,distance:distance};
        });
      }
      if (!best || typeof contents.cfiFromRange!=='function') return null;
      var quote=best.range.toString(), cfiRange; try { cfiRange=contents.cfiFromRange(best.range); } catch (_) { return null; }
      if (!quote || typeof cfiRange!=='string' || !/^epubcfi\([^\n<>]+\)$/.test(cfiRange)) return null;
      var lineHeight=Math.max(1,entry.lineHeight || best.rect.height), px=x-(best.rect.left+win.scrollX), py=y-(best.rect.top+win.scrollY);
      return {cfiRange:cfiRange,quote:quote,x:Math.max(-3,Math.min(3,px/lineHeight)),y:Math.max(-3,Math.min(3,py/lineHeight))};
    }
    function renderInkAnnotation(annotation,keep,bodyRect) {
      var baseRect=bodyRect || doc.body.getBoundingClientRect() || {left:0,top:0};
      var data=annotation.epubInk;
      if (!data || data.version!==1 || data.kind!=='epub-ink' || !Array.isArray(data.segments)) return;
      keep.add(annotation.id);
      var group=inkRegistry.get(annotation.id);
      if (!group) { group=doc.createElementNS('http://www.w3.org/2000/svg','g'); group.setAttribute('data-epub-ink-id',annotation.id); inkSvg.appendChild(group); inkRegistry.set(annotation.id,group); }
      group.replaceChildren();group.style.display='';
      var color=/^#[0-9a-f]{6}$/i.test(annotation.color)?annotation.color:'#2563eb';
      var opacity=Number.isFinite(annotation.opacity)?Math.max(0,Math.min(1,annotation.opacity)):1;
      var preset=['ink','highlight','underline'].indexOf(data.preset)>=0?data.preset:'ink';
      var stroke=inkStrokeWidthPx(annotation.strokeWidth,preset), hitPaths=[];
      inkHitPaths.set(annotation.id,{stroke:stroke,paths:hitPaths});
      data.segments.forEach(function(segment) {
        if (segment.href!==options.href || !Array.isArray(segment.points)) return;
        var paths=[], current=[];
        segment.points.forEach(function(point) {
          var range=rangeCache.get(point.cfiRange);
          if (!range) { try { range=contents.range(point.cfiRange); } catch (_) { range=null; } if (range) rangeCache.set(point.cfiRange,range); }
          if (!range || range.toString()!==point.quote) { if(current.length>1)paths.push(current);current=[];return; }
          var rect; try { rect=range.getBoundingClientRect(); } catch (_) { rect=null; }
          if (!rect || !(rect.width>0 && rect.height>0)) { if(current.length>1)paths.push(current);current=[];return; }
          var lineHeight=Math.max(1,rect.height), x=rect.left-baseRect.left+point.x*lineHeight, y=rect.top-baseRect.top+point.y*lineHeight;
          var previous=current[current.length-1], jumpLimit=Math.max(24,lineHeight*2.5);
          if (previous && Math.hypot(x-previous.x,y-previous.y)>jumpLimit) { if(current.length>1)paths.push(current);current=[]; }
          current.push({x:x,y:y,lineHeight:lineHeight});
        });
        if(current.length>1)paths.push(current);
        paths.forEach(function(points) {
          hitPaths.push(points);
          var d='M '+points[0].x.toFixed(1)+' '+points[0].y.toFixed(1);
          for(var i=1;i<points.length;i++){var prev=points[i-1],point=points[i],mx=(prev.x+point.x)/2,my=(prev.y+point.y)/2;d+=' Q '+prev.x.toFixed(1)+' '+prev.y.toFixed(1)+' '+mx.toFixed(1)+' '+my.toFixed(1);}
          var last=points[points.length-1];d+=' L '+last.x.toFixed(1)+' '+last.y.toFixed(1);
          var path=doc.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);path.setAttribute('fill','none');path.setAttribute('stroke',color);path.setAttribute('stroke-width',String(stroke));path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');path.setAttribute('opacity',String(opacity));group.appendChild(path);
        });
      });
    }
    function clearPreview() {
      if(inkContext)inkContext.clearRect(0,0,inkCanvas.width,inkCanvas.height);
      previewSvg.replaceChildren();
    }
    function createPreviewPath(x,y) {
      var path=doc.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('data-papyrus-ink-preview','');path.setAttribute('d','M '+x.toFixed(1)+' '+y.toFixed(1));path.setAttribute('fill','none');
      path.setAttribute('stroke',inkConfig.color);path.setAttribute('stroke-width',String(inkStrokeWidthPx(inkConfig.strokeWidth,inkConfig.preset)));
      path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round');path.setAttribute('opacity',String(inkConfig.opacity));
      path.style.pointerEvents='none';previewSvg.appendChild(path);return path;
    }
    function updatePreviewPath(clientX,clientY) {
      var x=clientX,y=clientY;
      var gesture=activeGesture;
      var startsSegment=!gesture.previewPath||gesture.previewPathPoints>=32;
      if(startsSegment){
        gesture.previewPath=createPreviewPath(gesture.previewLast?gesture.previewLast.x:x,gesture.previewLast?gesture.previewLast.y:y);
        gesture.previewPathPoints=1;
      }
      if(!startsSegment||gesture.previewLast){
        var pathData=gesture.previewPath.getAttribute('d')||'';
        gesture.previewPath.setAttribute('d',pathData+' L '+x.toFixed(1)+' '+y.toFixed(1));
        gesture.previewPathPoints++;
      }
      gesture.previewLast={x:x,y:y};
    }
    function cancelGesture() {
      var gesture=activeGesture; activeGesture=null; clearPreview();
      if(gesture)try{inkCanvas.releasePointerCapture(gesture.pointerId);}catch(_){}
    }
    function commitGesture() {
      var gesture=activeGesture; activeGesture=null; clearPreview();
      if(!gesture || !alive || !options.isCurrent() || !inkConfig.enabled || !spatialIndex) return;
      var simplified=simplifyPath(gesture.points,1.5,512), anchorSamples=densifyPath(simplified,12,512), segments=[], current=[];
      anchorSamples.forEach(function(point) {
        var coarse=queryNearestTextRect(spatialIndex,point.x,point.y,28);
        var cutoff=coarse?Math.max(12,Math.min(28,0.8*coarse.entry.lineHeight)):12;
        var anchored=coarse && closestGlyph(coarse.entry,point.x,point.y,cutoff);
        if(!anchored){if(current.length>1)segments.push({href:options.href,spineIndex:options.spineIndex,points:current});current=[];return;}
        current.push(anchored);
      });
      if(current.length>1)segments.push({href:options.href,spineIndex:options.spineIndex,points:current});
      segments=segments.slice(0,64);
      var pointCount=segments.reduce(function(total,segment){return total+segment.points.length;},0);
      if(!pointCount)return;
      var width=Math.max(1,doc.documentElement.scrollWidth,win.innerWidth),height=Math.max(1,doc.documentElement.scrollHeight,win.innerHeight);
      var normalized=simplified.map(function(p){return {x:Math.max(0,Math.min(1,p.x/width)),y:Math.max(0,Math.min(1,p.y/height))};});
      var minX=Math.min.apply(null,normalized.map(function(p){return p.x;})),maxX=Math.max.apply(null,normalized.map(function(p){return p.x;}));
      var minY=Math.min.apply(null,normalized.map(function(p){return p.y;})),maxY=Math.max.apply(null,normalized.map(function(p){return p.y;}));
      var first=segments[0].points[0], href=segments[0].href, documentId=typeof options.documentId==='function'?options.documentId():options.documentId;
      var annotation={id:'epub-ink-'+Date.now()+'-'+Math.random().toString(36).slice(2,9),type:'ink',pageIndex:(options.spineIndex||0)+1,
        rect:{x:minX,y:minY,width:Math.min(1-minX,Math.max(0.001,maxX-minX)),height:Math.min(1-minY,Math.max(0.001,maxY-minY))},path:normalized,color:inkConfig.color,opacity:inkConfig.opacity,strokeWidth:inkConfig.strokeWidth,createdAt:Date.now(),content:first.quote,
        anchor:{version:1,kind:'epub-cfi',cfiRange:first.cfiRange,href:href,spineIndex:options.spineIndex,documentId:documentId,quote:first.quote},
        epubInk:{version:1,kind:'epub-ink',documentId:documentId,preset:inkConfig.preset,segments:segments}};
      if(typeof options.onInkCommit==='function')options.onInkCommit(annotation);
    }
    function eraseAt(event) {
      var bodyRect=doc.body.getBoundingClientRect() || {left:0,top:0};
      var id=inkHitAt(inkHitPaths,event.clientX-bodyRect.left,event.clientY-bodyRect.top,12);
      if(!id || activeGesture.erased.has(id))return;
      activeGesture.erased.add(id);
      // Hide at once; the host removes the annotation and resyncs the layer.
      var group=inkRegistry.get(id);if(group)group.style.display='none';
      if(typeof options.onInkErase==='function')options.onInkErase(id);
    }
    function pointerDown(event) {
      if(!inkConfig.enabled || !alive || !options.isCurrent() || event.button!==undefined && event.button!==0)return;
      if(activeGesture){cancelGesture();return;}
      if(inkConfig.preset==='eraser'){
        // Tap or scrub across strokes to erase them; nothing is drawn.
        event.preventDefault();event.stopPropagation();
        activeGesture={pointerId:event.pointerId,eraser:true,erased:new Set()};
        try{inkCanvas.setPointerCapture(event.pointerId);}catch(_){}
        eraseAt(event);return;
      }
      event.preventDefault();event.stopPropagation();
      activeGesture={pointerId:event.pointerId,points:[{x:event.clientX+win.scrollX,y:event.clientY+win.scrollY}],last:{x:event.clientX,y:event.clientY},previewPath:null,previewPathPoints:0,previewLast:null};
      updatePreviewPath(event.clientX,event.clientY);
      try{inkCanvas.setPointerCapture(event.pointerId);}catch(_){}
    }
    function pointerMove(event) {
      if(!activeGesture || activeGesture.pointerId!==event.pointerId)return;
      if(!options.isCurrent()||!inkConfig.enabled){cancelGesture();return;}
      event.preventDefault();event.stopPropagation();
      if(activeGesture.eraser){eraseAt(event);return;}
      var point={x:event.clientX+win.scrollX,y:event.clientY+win.scrollY};activeGesture.points.push(point);
      if(activeGesture.points.length>2048)activeGesture.points=compactGesturePoints(activeGesture.points,1024);
      if(inkContext){inkContext.beginPath();inkContext.moveTo(activeGesture.last.x,activeGesture.last.y);inkContext.lineTo(event.clientX,event.clientY);inkContext.strokeStyle=inkConfig.color;inkContext.globalAlpha=inkConfig.opacity;inkContext.lineWidth=inkStrokeWidthPx(inkConfig.strokeWidth,inkConfig.preset);inkContext.lineCap='round';inkContext.lineJoin='round';inkContext.stroke();}
      updatePreviewPath(event.clientX,event.clientY);
      activeGesture.last={x:event.clientX,y:event.clientY};
    }
    function pointerUp(event) {if(!activeGesture || activeGesture.pointerId!==event.pointerId)return;event.preventDefault();event.stopPropagation();if(activeGesture.eraser){cancelGesture();return;}var end={x:event.clientX+win.scrollX,y:event.clientY+win.scrollY},last=activeGesture.points[activeGesture.points.length-1];if(Math.hypot(end.x-last.x,end.y-last.y)>0.5){activeGesture.points.push(end);updatePreviewPath(event.clientX,event.clientY);}commitGesture();}
    function pointerCancel(event) {if(activeGesture && (event.pointerId===undefined || activeGesture.pointerId===event.pointerId))cancelGesture();}
    resizeCanvas();rebuildSpatialIndex();
    inkCanvas.addEventListener('pointerdown',pointerDown);inkCanvas.addEventListener('pointermove',pointerMove);inkCanvas.addEventListener('pointerup',pointerUp);inkCanvas.addEventListener('pointercancel',pointerCancel);inkCanvas.addEventListener('lostpointercapture',pointerCancel);
    win.addEventListener('blur',pointerCancel);
    function render() {
      frame = 0; if (!alive || !options.isCurrent()) return;
      var keep = new Set(), keepInk = new Set(), noteGroups = new Map();
      hitRegions = [];
      var bodyRect=doc.body.getBoundingClientRect() || {left:0,top:0};
      inkSvg.setAttribute('width',String(Math.max(doc.documentElement.scrollWidth,win.innerWidth)));
      inkSvg.setAttribute('height',String(Math.max(doc.documentElement.scrollHeight,win.innerHeight)));
      options.annotations().forEach(function(annotation) {
        var anchor = annotation.anchor;
        if (!validAnchor(anchor) || anchor.href !== options.href || anchor.documentId && options.documentId && anchor.documentId !== options.documentId) return;
        if(annotation.type==='ink' && annotation.epubInk){renderInkAnnotation(annotation,keepInk,bodyRect);return;}
        var range = resolveRange(contents,anchor); if (!range) return;
        var rects = Array.from(range.getClientRects()).filter(function(r){return r.width>0 && r.height>0;});
        if (!rects.length) return;
        keep.add(annotation.id);
        var group = registry.get(annotation.id);
        if (!group) { group = doc.createElement('div'); group.dataset.annotationId = annotation.id; overlay.appendChild(group); registry.set(annotation.id,group); if (!doc.defaultView.matchMedia || !doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches) { if (typeof group.animate === 'function') group.animate([{opacity:0},{opacity:1}],{duration:180,easing:'ease-out'}); } }
        group.replaceChildren();
        hitRegions.push({id:annotation.id,rects:rects});
        var color = /^#[0-9a-f]{6}$/i.test(annotation.color) ? annotation.color : '#FFC928';
        var style = annotation.markupStyle || annotation.type;
        var opacity = Number.isFinite(annotation.opacity) ? Math.max(0,Math.min(1,annotation.opacity)) : 0.35;
        if(style === 'highlight')opacity=Math.min(0.35,opacity);
        rects.forEach(function(rect) {
          var mark = doc.createElement('div');
          var bodyRect=doc.body.getBoundingClientRect();
          var height = style === 'highlight' ? rect.height : 2;
          var y = style === 'strikeout' ? rect.top+rect.height/2 : style === 'underline' ? rect.bottom-2 : rect.top;
          mark.style.cssText = 'position:absolute;pointer-events:none;left:'+(rect.left-bodyRect.left)+'px;top:'+(y-bodyRect.top)+'px;width:'+rect.width+'px;height:'+height+'px;background:'+color+';opacity:'+opacity;
          if (['highlight','underline','strikeout'].includes(style)) group.appendChild(mark);
        });
        var hasNote = annotation.noteContent !== undefined || annotation.type === 'comment' || annotation.type === 'text';
        if (hasNote) {
          var last = rects[rects.length-1], button = doc.createElement('button');
          button.textContent = '●'; button.setAttribute('aria-label',options.labels().comment || '');
          var pageWidth=Math.max(44, options.pageWidth ? options.pageWidth() : win.innerWidth);
          var bodyRect=doc.body.getBoundingClientRect(), column=Math.max(0,Math.floor((last.left-bodyRect.left)/pageWidth));
          button.style.cssText = 'position:absolute;pointer-events:auto;border:0;background:transparent;color:'+color+';width:44px;height:44px;left:'+((column+1)*pageWidth-44)+'px;top:'+(Math.floor(last.top/44)*44-doc.body.getBoundingClientRect().top)+'px';
          var key = column+":"+Math.floor(last.top/44);
          var neighbors=noteGroups.get(key);
          if(!neighbors){neighbors={button:button,ids:[]};noteGroups.set(key,neighbors);group.appendChild(button);}
          neighbors.ids.push(annotation.id);
        }
      });
      noteGroups.forEach(function(group){
        group.button.textContent=group.ids.length>1?String(group.ids.length):'●';
        group.button.addEventListener('click',function(e){e.stopPropagation();if(options.isCurrent())options.onTap(group.ids[0],group.ids);});
      });
      registry.forEach(function(group,id){if (!keep.has(id)) {group.remove();registry.delete(id);}});
      inkRegistry.forEach(function(group,id){if (!keepInk.has(id)) {group.remove();inkRegistry.delete(id);inkHitPaths.delete(id);}});
    }
    function schedule() { if (alive && !frame) frame = win.requestAnimationFrame(render); }
    function rebuildAndSchedule(){if(!alive)return;rebuildSpatialIndex();schedule();}
    function handleResize(){resizeCanvas();rebuildAndSchedule();}
    function handleDocumentLoad(){rebuildAndSchedule();}
    function tapMarkup(event) {
      if(!alive || !options.isCurrent() || String(win.getSelection() || '').length || event.target.closest('[data-papyrus-overlay]'))return;
      var hit=hitRegions.find(function(item){return item.rects.some(function(r){return event.clientX>=r.left && event.clientX<=r.right && event.clientY>=r.top && event.clientY<=r.bottom;});});
      if(hit) {event.stopPropagation();options.onTap(hit.id);}
    }
    doc.addEventListener('click',tapMarkup);
    var observer = typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(rebuildAndSchedule) : null;
    if (observer) observer.observe(doc.body);
    win.addEventListener('resize',handleResize);win.addEventListener('scroll',schedule); doc.addEventListener('load',handleDocumentLoad,true);
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(function(){if(alive){rebuildSpatialIndex();schedule();}});
    schedule();
    return {schedule:schedule, setInkMode:function(config){var wasEnabled=inkConfig.enabled;var preset=['ink','highlight','underline','eraser'].indexOf(config?.preset)>=0?config.preset:'ink';inkConfig={enabled:!!config?.enabled,preset:preset,color:/^#[0-9a-f]{6}$/i.test(config?.color)?config.color:'#2563eb',opacity:Number.isFinite(config?.opacity)?Math.max(0,Math.min(1,config.opacity)):1,strokeWidth:Number.isFinite(config?.strokeWidth)?Math.max(0.0025,Math.min(0.02,config.strokeWidth)):0.006};inkCanvas.style.pointerEvents=inkConfig.enabled?'auto':'none';if(!inkConfig.enabled)cancelGesture();if(inkConfig.enabled!==wasEnabled){resizeCanvas();rebuildSpatialIndex();}}, invalidateLayout:rebuildAndSchedule, hit:function(x,y){return hitRegions.some(function(item){return item.rects.some(function(r){return x>=r.left && x<=r.right && y>=r.top && y<=r.bottom;});});}, range:function(anchor){return resolveRange(contents,anchor);}, destroy:function(){alive=false;cancelGesture();if(frame)win.cancelAnimationFrame(frame);if(observer)observer.disconnect();win.removeEventListener('resize',handleResize);win.removeEventListener('scroll',schedule);win.removeEventListener('blur',pointerCancel);doc.removeEventListener('load',handleDocumentLoad,true);doc.removeEventListener('click',tapMarkup);inkCanvas.removeEventListener('pointerdown',pointerDown);inkCanvas.removeEventListener('pointermove',pointerMove);inkCanvas.removeEventListener('pointerup',pointerUp);inkCanvas.removeEventListener('pointercancel',pointerCancel);inkCanvas.removeEventListener('lostpointercapture',pointerCancel);inkCanvas.remove();previewSvg.remove();overlay.remove();doc.body.style.position=originalPosition;registry.clear();inkRegistry.clear();inkHitPaths.clear();rangeCache.clear();}};
  }
  return {validAnchor:validAnchor,simplifyPath:simplifyPath,compactGesturePoints:compactGesturePoints,densifyPath:densifyPath,createSpatialIndex:createSpatialIndex,queryNearestTextRect:queryNearestTextRect,recoverRange:recoverRange,resolveRange:resolveRange,selection:selection,inkHitAt:inkHitAt,install:install};
});

/* @papyrus-epub-annotations:end */
  const viewer = document.getElementById('viewer');
  const DEFAULT_FONT_SIZE = 16;
  const TEXT_PAGE_CHUNK = 1600;

  let currentType = null;
  let book = null;
  let rendition = null;
  let epubResizeAnchor = null;
  let epubPageSnap = null;
  let documentSessionId = null;
  let annotationDocumentId;
  let annotationLabels = {};
  let epubAnnotations = [];
  let epubInkMode = {enabled:false,color:'#2563eb',opacity:1,strokeWidth:0.006};
  const epubAnnotationRenderers = new Map();
  let spineItems = [];
  let textPages = [];
  let textContainer = null;
  let currentPage = 1;
  let pageCount = 0;
  let zoom = 1.0;
  let rotation = 0;
  let comicArchive = null;
  let comicEntries = [];
  let comicContainer = null;
  let comicPages = [];
  let comicObserver = null;
  let comicScrollFrame = null;
  const comicVisiblePages = new Set();
  const comicObjectUrls = new Map();
  const comicLoading = new Map();
  const comicDimensions = new Map();
  const comicPreviewCache = new Map();
  const comicPreviewLoading = new Map();
  const COMIC_CACHE_LIMIT = 16;
  const COMIC_PREVIEW_CACHE_LIMIT = 8;
  const comicHelpers = window.PapyrusComicRuntime || {};
  const runtimeConfig = window.__PAPYRUS_RUNTIME_CONFIG__ || {};
  const epubDiagnosticsEnabled =
    runtimeConfig.epubDiagnostics === true ||
    runtimeConfig.epubDiagnostics === 'true';
  const EPUB_STAGE_TIMEOUT_MS = 10000;
  let comicDispose = null;
  let comicGeneration = 0;
  let epubInteractionCleanup = null;
  const epubSelectionCleanups = new Set();
  let epubScrollDiagnostics = null;
  // Shared generation for all document formats. The historical variable name
  // is kept because the shipped runtime tests and diagnostics refer to it.
  let epubLoadGeneration = 0;

  const sendMessage = (payload) => {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      return;
    }
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(payload, '*');
    }
  };

  const sendResponse = (id, ok, data, error) => {
    sendMessage({ type: 'response', id, ok, data, error });
  };

  const runtimeAssetRequests = new Map();
  const fileChunkRequests = new Map();

  const requestRuntimeAsset = (url, encoding) =>
    new Promise((resolve, reject) => {
      const id = `runtime-asset-${Date.now()}-${Math.random()}`;
      const timeout = setTimeout(() => {
        runtimeAssetRequests.delete(id);
        reject(new Error(`Tempo esgotado ao carregar asset CBR: ${url}`));
      }, 15000);
      runtimeAssetRequests.set(id, {resolve, reject, timeout});
      sendMessage({type: 'asset-request', id, url, encoding});
    });

  const encodeArrayBufferAsDataUrl = async (buffer) => {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(
        ...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)),
      );
    }
    return `data:application/wasm;base64,${btoa(binary)}`;
  };

  const fetchRuntimeAsset = async (url, encoding) => {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`status ${response.status}`);
      if (encoding === 'text') return await response.text();
      return await encodeArrayBufferAsDataUrl(await response.arrayBuffer());
    } catch {
      return await requestRuntimeAsset(url, encoding);
    }
  };

  const requestLocalFileChunk = (uri, offset, length) =>
    new Promise((resolve, reject) => {
      const id = `file-chunk-${Date.now()}-${Math.random()}`;
      const timeout = setTimeout(() => {
        fileChunkRequests.delete(id);
        reject(new Error(`Tempo esgotado ao ler arquivo local: ${uri}`));
      }, 30000);
      fileChunkRequests.set(id, {resolve, reject, timeout});
      sendMessage({type: 'file-chunk-request', id, uri, offset, length});
    });

  const readLocalFile = async (uri) => {
    const chunkSize = 1024 * 1024;
    const chunks = [];
    let offset = 0;
    let totalLength = 0;
    while (true) {
      const result = await requestLocalFileChunk(uri, offset, chunkSize);
      const bytes = decodeBase64(result.data || '');
      if (bytes.length === 0 && !result.done) {
        throw new Error('Leitura nativa retornou um chunk vazio.');
      }
      chunks.push(bytes);
      totalLength += bytes.length;
      offset += bytes.length;
      if (result.done) break;
    }

    const output = new Uint8Array(totalLength);
    let outputOffset = 0;
    chunks.forEach((chunk) => {
      output.set(chunk, outputOffset);
      outputOffset += chunk.length;
    });
    return output.buffer;
  };

  const sendState = (extra) => {
    sendMessage({
      type: 'state',
      payload: {
        pageCount,
        currentPage,
        zoom,
        ...(extra || {}),
      },
    });
  };

  const sendEvent = (name, payload) => {
    sendMessage({ type: 'event', name, payload });
  };

  const sendEpubDiagnostic = (name, payload) => {
    if (!epubDiagnosticsEnabled) return;
    sendEvent(name, {
      loadId: payload.loadId,
      timestamp: Date.now(),
      sourceKind: payload.sourceKind,
      byteLength: payload.byteLength,
      currentType: currentType,
      durationMs: payload.durationMs,
      uri: payload.uri,
      status: payload.status,
      contentLength: payload.contentLength,
      contentType: payload.contentType,
      transferEncoding: payload.transferEncoding,
      error: payload.error,
    });
  };

  const withEpubStageTimeout = (promise, stage, payload) =>
    new Promise((resolve, reject) => {
      let settled = false;
      const startedAt = performance.now();
      const timeout = setTimeout(() => {
        if (settled) return;
        settled = true;
        const error = new Error(`EPUB ${stage} excedeu ${EPUB_STAGE_TIMEOUT_MS}ms`);
        sendEpubDiagnostic('epub.load.timeout', {
          ...payload,
          error: { message: error.message, stage },
          durationMs: performance.now() - startedAt,
        });
        reject(error);
      }, EPUB_STAGE_TIMEOUT_MS);

      Promise.resolve(promise).then(
        (value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          resolve(value);
        },
        (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          reject(error);
        },
      );
    });

  const isEpubDiagnosticsEnabled = () => {
    const configured = runtimeConfig.epubScrollDiagnostics;
    return configured === true || configured === '1' || configured === 'true' ||
      Boolean(window.__PAPYRUS_EPUB_SCROLL_DIAGNOSTICS__);
  };

  const createEpubScrollDiagnostics = (manager) => {
    if (!isEpubDiagnosticsEnabled()) return null;

    const state = {
      lastScrollTop: null,
      lastTouchY: null,
      lastTouchX: null,
      lastInputDeltaY: 0,
      touchActive: false,
      selectionActive: false,
      gestureLock: false,
      consecutiveStallSamples: 0,
      firstStallTimestamp: null,
      stallReported: false,
    };
    const container = manager && manager.container;

    const getSnapshot = () => {
      const scrollTop = Number(container && container.scrollTop) || 0;
      const scrollHeight = Number(container && container.scrollHeight) || 0;
      const clientHeight = Number(container && container.clientHeight) || 0;
      let scrollEnabled = true;
      try {
        const overflowY = window.getComputedStyle(container).overflowY;
        scrollEnabled = overflowY !== 'hidden' && overflowY !== 'clip';
      } catch (_) {}
      return { scrollTop, scrollHeight, clientHeight, scrollEnabled };
    };

    const emit = (name, payload) => {
      sendEvent(name, {
        timestamp: Date.now(),
        documentType: currentType,
        currentPage,
        spineIndex: Math.max(0, currentPage - 1),
        progress: pageCount > 0 ? currentPage / pageCount : null,
        ...(payload || {}),
      });
    };

    const resetStall = () => {
      state.consecutiveStallSamples = 0;
      state.firstStallTimestamp = null;
      state.stallReported = false;
    };

    const recordScroll = (event) => {
      const snapshot = getSnapshot();
      const previousScrollTop = state.lastScrollTop === null
        ? snapshot.scrollTop
        : state.lastScrollTop;
      const deltaY = state.lastInputDeltaY;
      const inputDirection = deltaY > 4 ? 'up' : deltaY < -4 ? 'down' : 'none';
      const offsetUnchanged = Math.abs(snapshot.scrollTop - previousScrollTop) <= 1;
      const validStallSample = inputDirection === 'up' &&
        snapshot.scrollTop > 2 &&
        snapshot.scrollEnabled &&
        !state.selectionActive &&
        !state.gestureLock &&
        offsetUnchanged;

      if (validStallSample) {
        state.consecutiveStallSamples += 1;
        if (state.firstStallTimestamp === null) {
          state.firstStallTimestamp = Date.now();
        }
        const durationMs = Date.now() - state.firstStallTimestamp;
        if (!state.stallReported && state.consecutiveStallSamples >= 3 && durationMs >= 150) {
          state.stallReported = true;
          emit('epub.scroll.stall', {
            ...snapshot,
            previousScrollTop,
            deltaY,
            direction: 'up',
            consecutiveSamples: state.consecutiveStallSamples,
            durationMs,
            selectionActive: state.selectionActive,
            gestureLock: state.gestureLock,
          });
        }
      } else if (!offsetUnchanged || inputDirection !== 'up') {
        resetStall();
      }

      state.lastScrollTop = snapshot.scrollTop;
      emit('epub.scroll', {
        ...snapshot,
        previousScrollTop,
        deltaY,
        direction: snapshot.scrollTop < previousScrollTop ? 'up' :
          snapshot.scrollTop > previousScrollTop ? 'down' : 'none',
        touchActive: state.touchActive,
        selectionActive: state.selectionActive,
        gestureLock: state.gestureLock,
      });
    };

    return {
      setSelectionActive(active) {
        state.selectionActive = Boolean(active);
        emit('epub.selection', { selectionActive: state.selectionActive });
      },
      setGestureLock(active) {
        state.gestureLock = Boolean(active);
        emit('epub.gesture-lock', { gestureLock: state.gestureLock });
      },
      touchStart(event) {
        const touch = event && event.touches && event.touches[0];
        state.touchActive = true;
        state.lastTouchY = touch ? Number(touch.clientY) : null;
        state.lastTouchX = touch ? Number(touch.clientX) : null;
        state.lastInputDeltaY = 0;
        resetStall();
        emit('epub.touch.start', { x: state.lastTouchX, y: state.lastTouchY });
      },
      touchMove(event) {
        const touch = event && event.touches && event.touches[0];
        if (!touch) return;
        const previousY = state.lastTouchY;
        const previousX = state.lastTouchX;
        state.lastTouchY = Number(touch.clientY);
        state.lastTouchX = Number(touch.clientX);
        state.lastInputDeltaY = previousY === null ? 0 : previousY - state.lastTouchY;
        emit('epub.touch.move', {
          x: state.lastTouchX,
          y: state.lastTouchY,
          deltaY: previousY === null ? 0 : previousY - state.lastTouchY,
          deltaX: previousX === null ? 0 : previousX - state.lastTouchX,
        });
        recordScroll();
      },
      touchEnd(event) {
        const touch = event && event.changedTouches && event.changedTouches[0];
        state.touchActive = false;
        emit('epub.touch.end', {
          x: touch ? Number(touch.clientX) : state.lastTouchX,
          y: touch ? Number(touch.clientY) : state.lastTouchY,
        });
        state.lastTouchY = null;
        state.lastTouchX = null;
        state.lastInputDeltaY = 0;
        resetStall();
      },
      scroll: recordScroll,
      relocated(location) {
        emit('epub.relocated', {
          href: location && location.start ? location.start.href || null : null,
          cfi: location && location.start ? location.start.cfi || null : null,
        });
      },
      settled(event) {
        emit('epub.momentum.settled', {
          scrollTop: Number(event && event.top) || 0,
        });
      },
      command(name, payload) {
        emit('epub.programmatic-scroll', { command: name, ...(payload || {}) });
      },
    };
  };

  const reportError = (error, context) => {
    const message = error && error.message ? error.message : String(error);
    const stack = error && error.stack ? error.stack : null;
    sendEvent('RUNTIME_ERROR', { message, context, stack });
  };

  const shouldIgnoreError = (error) => {
    const message = error && error.message ? error.message : String(error || '');
    return message.includes('ResizeObserver loop');
  };

  window.addEventListener('error', (event) => {
    const error = event.error || event.message;
    if (shouldIgnoreError(error)) return;
    reportError(error, 'window.error');
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (shouldIgnoreError(event.reason)) return;
    reportError(event.reason, 'unhandledrejection');
  });

  const clearComicState = () => {
    comicGeneration += 1;
    if (comicObserver) {
      comicObserver.disconnect();
      comicObserver = null;
    }
    if (comicScrollFrame !== null) {
      cancelAnimationFrame(comicScrollFrame);
      comicScrollFrame = null;
    }
    comicObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    comicObjectUrls.clear();
    comicLoading.clear();
    comicVisiblePages.clear();
    comicDimensions.clear();
    comicPreviewCache.clear();
    comicPreviewLoading.clear();
    if (comicDispose) {
      void comicDispose();
      comicDispose = null;
    }
    comicArchive = null;
    comicEntries = [];
    comicContainer = null;
    comicPages = [];
  };

  const clearViewer = () => {
    if(epubResizeAnchor){epubResizeAnchor.destroy();epubResizeAnchor=null;}
    if(epubPageSnap){epubPageSnap.destroy();epubPageSnap=null;}
    epubAnnotationRenderers.forEach(renderer => renderer.destroy());
    epubAnnotationRenderers.clear();
    if (epubInteractionCleanup) {
      epubInteractionCleanup();
      epubInteractionCleanup = null;
    }
    epubSelectionCleanups.forEach((cleanup) => cleanup());
    epubSelectionCleanups.clear();
    clearComicState();
    while (viewer.firstChild) {
      viewer.removeChild(viewer.firstChild);
    }
  };

   const decodeBase64 = (value) => {
     const clean = value.replace(/\s/g, '');
     const binary = atob(clean);
     const len = binary.length;
     const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
     return bytes;
   };

   const toExactArrayBuffer = (bytes) => {
     if (
       bytes.byteOffset === 0 &&
       bytes.byteLength === bytes.buffer.byteLength
     ) {
       return bytes.buffer;
     }
     return bytes.buffer.slice(
       bytes.byteOffset,
       bytes.byteOffset + bytes.byteLength
     );
   };

  const decodeBase64ToText = (value) => {
    const bytes = decodeBase64(value);
    return new TextDecoder('utf-8').decode(bytes);
  };

  const isMetroAssetUri = (value) => {
    try {
      const url = new URL(value);
      return (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        url.pathname.startsWith('/assets/') &&
        url.searchParams.has('platform') &&
        url.searchParams.has('hash')
      );
    } catch {
      return false;
    }
  };

  const sourceToArrayBuffer = async (source) => {
    if (source.kind === 'uri') {
      if (/^(?:file|content|android\.resource):\/\//i.test(source.uri)) {
        return readLocalFile(source.uri);
      }
      const isEpubHttpSource = isMetroAssetUri(source.uri);
      if (isEpubHttpSource) {
        sendEpubDiagnostic('epub.source.fetch.start', {uri: source.uri});
      }
      const response = await fetch(source.uri);
      if (isEpubHttpSource) {
        sendEpubDiagnostic('epub.source.fetch.response', {
          uri: source.uri,
          status: response.status,
          contentLength: response.headers.get('content-length'),
          contentType: response.headers.get('content-type'),
          transferEncoding: response.headers.get('transfer-encoding'),
        });
      }
      if (!response.ok && response.status !== 0) {
        throw new Error(`Falha ao carregar quadrinho (${response.status})`);
      }
      if (isEpubHttpSource) {
        sendEpubDiagnostic('epub.source.body.start', {uri: source.uri});
      }
      const body = await response.arrayBuffer();
      if (isEpubHttpSource) {
        sendEpubDiagnostic('epub.source.body.end', {
          uri: source.uri,
          byteLength: body.byteLength,
        });
      }
      return body;
     }
     if (source.kind === 'base64') {
       return toExactArrayBuffer(decodeBase64(source.data));
     }
    throw new Error('Fonte de quadrinho inválida.');
  };

  const comicMimeType = (name) => {
    const extension = name.split('.').pop()?.toLowerCase();
    if (extension === 'png') return 'image/png';
    if (extension === 'gif') return 'image/gif';
    if (extension === 'svg') return 'image/svg+xml';
    if (extension === 'webp') return 'image/webp';
    return 'image/jpeg';
  };

  const updateComicCurrentPage = () => {
    if (!comicContainer || comicPages.length === 0) return;
    const viewportTop = comicContainer.scrollTop;
    let closestIndex = currentPage - 1;
    let closestDistance = Number.POSITIVE_INFINITY;
    comicPages.forEach((page, index) => {
      const distance = Math.abs(page.offsetTop - viewportTop);
      if (distance < closestDistance) {
        closestDistance = distance;
        closestIndex = index;
      }
    });
    const nextPage = Math.max(1, Math.min(pageCount, closestIndex + 1));
    if (nextPage !== currentPage) {
      currentPage = nextPage;
      sendState();
    }
  };

  const scheduleComicCurrentPage = () => {
    if (comicScrollFrame !== null) return;
    comicScrollFrame = requestAnimationFrame(() => {
      comicScrollFrame = null;
      updateComicCurrentPage();
    });
  };

  const evictComicUrls = () => {
    if (comicObjectUrls.size <= COMIC_CACHE_LIMIT) return;
    const protectedIndexes = comicHelpers.getProtectedComicPageIndexes(
      currentPage,
      Array.from(comicVisiblePages),
      Array.from(comicLoading.keys())
    );
    for (const [index, url] of comicObjectUrls) {
      if (comicObjectUrls.size <= COMIC_CACHE_LIMIT) break;
      if (protectedIndexes.has(index)) continue;
      URL.revokeObjectURL(url);
      comicObjectUrls.delete(index);
      const image = comicPages[index]?.querySelector('img');
      const page = comicPages[index];
      const dimensions = comicDimensions.get(index);
      const width = dimensions?.width || image?.naturalWidth || 0;
      const height = dimensions?.height || image?.naturalHeight || 0;
      if (page && width > 0 && height > 0) {
        page.style.aspectRatio = comicHelpers.getComicPageAspectRatio(
          width,
          height
        );
      }
      if (image) image.removeAttribute('src');
    }
  };

  const ensureComicPage = async (pageIndex) => {
    if (comicObjectUrls.has(pageIndex)) {
      const image = comicPages[pageIndex]?.querySelector('img');
      if (image && !image.src) image.src = comicObjectUrls.get(pageIndex);
      return comicObjectUrls.get(pageIndex);
    }
    if (comicLoading.has(pageIndex)) return comicLoading.get(pageIndex);

    const entry = comicEntries[pageIndex];
    if (!entry) throw new Error(`Página de quadrinho inválida: ${pageIndex}`);
    const loadGeneration = comicGeneration;
    const pending = entry.async('blob').then((blob) => {
      if (
        !comicHelpers.isCurrentComicPageLoad(
          loadGeneration,
          comicGeneration,
          entry,
          comicEntries[pageIndex]
        )
      ) {
        return null;
      }
      const url = URL.createObjectURL(
        new Blob([blob], { type: comicMimeType(entry.name) })
      );
      comicObjectUrls.set(pageIndex, url);
      const image = comicPages[pageIndex]?.querySelector('img');
      if (image) image.src = url;
      evictComicUrls();
      return url;
    });
    comicLoading.set(pageIndex, pending);
    try {
      return await pending;
    } finally {
      if (comicLoading.get(pageIndex) === pending) {
        comicLoading.delete(pageIndex);
        evictComicUrls();
      }
    }
  };

  const renderComicPage = (pageIndex) => {
    const image = comicPages[pageIndex]?.querySelector('img');
    if (!image) return;
    image.style.width = `${Math.max(40, Math.round(100 * zoom))}%`;
    image.style.transform = `rotate(${rotation}deg)`;
  };

  const applyComicLayout = () => {
    comicPages.forEach((_, pageIndex) => renderComicPage(pageIndex));
  };

  const loadComic = async (source, format) => {
    clearViewer();
    let entries;
    if (format === 'cbr') {
      const clientUrl = runtimeConfig.cbrClientUrl;
      const workerUrl = runtimeConfig.cbrWorkerUrl;
      const wasmUrl = runtimeConfig.cbrWasmUrl;
      if (!clientUrl || !workerUrl || !wasmUrl) {
        throw new Error(
          'CBR no mobile exige o pacote opcional de runtime libarchive.'
        );
      }

            const [clientSource, workerSource, wasmSource] = await Promise.all([
              fetchRuntimeAsset(clientUrl, 'text'),
              fetchRuntimeAsset(workerUrl, 'text'),
              runtimeConfig.cbrWasmDataUrl ||
                fetchRuntimeAsset(wasmUrl, 'base64'),
            ]);
            const patchedWorkerSource = comicHelpers.patchCbrWorkerSource(
              workerSource,
              wasmSource
            );
      const workerObjectUrl = URL.createObjectURL(
        new Blob([patchedWorkerSource], { type: 'text/javascript' })
      );
      const clientObjectUrl = URL.createObjectURL(
        new Blob([clientSource], { type: 'text/javascript' })
      );
      try {
        const archiveModule = await import(clientObjectUrl);
        const createCbrWorker = () => {
          const worker = new Worker(workerObjectUrl, {type: 'module'});
          worker.addEventListener('error', (event) => {
            sendEvent('RUNTIME_ERROR', {
              message: `CBR worker: ${event?.message || 'falha ao executar o worker'}`,
              context: 'comic.worker',
            });
          });
          worker.addEventListener('messageerror', () => {
            sendEvent('RUNTIME_ERROR', {
              message: 'CBR worker: falha ao transferir mensagem',
              context: 'comic.worker',
            });
          });
          return worker;
        };
        archiveModule.Archive.init({ getWorker: createCbrWorker });
        const bytes = await sourceToArrayBuffer(source);
        const file = new Blob([bytes], {
          type: 'application/vnd.comicbook-rar',
        });
        const archive = await archiveModule.Archive.open(file);
        const files = await archive.getFilesArray();
        entries = files
          .filter(
            (item) => {
              const name = `${item?.path || ''}${item?.file?.name || ''}`;
              return item?.file && comicHelpers.isComicImageName(name);
            }
          )
          .map((item) => {
            const name = `${item.path || ''}${item.file.name}`;
            return {
              name,
              async: async () => item.file.extract(),
            };
          });
        comicDispose = async () => {
          await archive.close();
          URL.revokeObjectURL(workerObjectUrl);
          URL.revokeObjectURL(clientObjectUrl);
        };
      } catch (error) {
        URL.revokeObjectURL(workerObjectUrl);
        URL.revokeObjectURL(clientObjectUrl);
        throw error;
      }
    } else {
      if (!window.JSZip) {
        throw new Error('O runtime ZIP do leitor mobile não foi carregado.');
      }

      const bytes = await sourceToArrayBuffer(source);
      comicArchive = await window.JSZip.loadAsync(bytes);
      entries = Object.keys(comicArchive.files)
        .filter((name) => {
          const entry = comicArchive.files[name];
          return !entry.dir && comicHelpers.isComicImageName(name);
        })
        .map((name) => comicArchive.files[name]);
    }

    const names = comicHelpers.sortComicPageNames(
      entries.map((entry) => entry.name)
    );
    const entriesByName = new Map(entries.map((entry) => [entry.name, entry]));
    comicEntries = names.map((name) => entriesByName.get(name));
    if (comicEntries.length === 0) {
      if (comicDispose) {
        await comicDispose();
        comicDispose = null;
      }
      throw new Error('O arquivo não contém páginas de imagem.');
    }

    comicContainer = document.createElement('div');
    comicContainer.style.width = '100%';
    comicContainer.style.height = '100%';
    comicContainer.style.overflow = 'auto';
    comicContainer.style.padding = '16px 0 120px';
    comicContainer.style.boxSizing = 'border-box';
    comicContainer.style.background = '#ffffff';
    comicContainer.addEventListener('scroll', scheduleComicCurrentPage, {
      passive: true,
    });
    viewer.style.overflow = 'hidden';
    viewer.appendChild(comicContainer);

    comicPages = comicEntries.map((entry, pageIndex) => {
      const page = document.createElement('div');
      page.dataset.pageIndex = String(pageIndex);
      page.style.width = '100%';
      page.style.minHeight = '80px';
      page.style.display = 'flex';
      page.style.justifyContent = 'center';
      page.style.alignItems = 'flex-start';
      page.style.padding = '0 12px 20px';
      page.style.boxSizing = 'border-box';

      const image = document.createElement('img');
      image.alt = `Página ${pageIndex + 1}`;
      image.draggable = false;
      image.decoding = 'async';
      image.loading = 'lazy';
      image.style.display = 'block';
      image.style.maxWidth = 'none';
      image.style.height = 'auto';
      image.style.userSelect = 'none';
      image.addEventListener('load', () => {
        if (image.naturalWidth > 0 && image.naturalHeight > 0) {
          comicDimensions.set(pageIndex, {
            width: image.naturalWidth,
            height: image.naturalHeight,
          });
          page.style.aspectRatio = comicHelpers.getComicPageAspectRatio(
            image.naturalWidth,
            image.naturalHeight
          );
        }
      });
      page.appendChild(image);
      comicContainer.appendChild(page);
      return page;
    });

    if (typeof IntersectionObserver === 'function') {
      comicObserver = new IntersectionObserver(
        (observations) => {
          observations.forEach((observation) => {
            const pageIndex = Number(observation.target.dataset.pageIndex);
            if (!observation.isIntersecting) {
              comicVisiblePages.delete(pageIndex);
              return;
            }
            comicVisiblePages.add(pageIndex);
            void ensureComicPage(pageIndex).catch((error) =>
              sendEvent('RUNTIME_ERROR', {
                message: error?.message || String(error),
                context: 'comic.page',
              })
            );
          });
          scheduleComicCurrentPage();
        },
        { root: comicContainer, rootMargin: '600px 0px' }
      );
      comicPages.forEach((page) => comicObserver.observe(page));
    } else {
      for (let pageIndex = 0; pageIndex < Math.min(3, comicPages.length); pageIndex += 1) {
        void ensureComicPage(pageIndex);
      }
    }
    pageCount = comicPages.length;
    currentPage = 1;
    await ensureComicPage(0);
    applyComicLayout();
    return { pageCount };
  };

  const readComicBlobAsDataUrl = (blob, mimeType) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Falha ao gerar preview.'));
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(new Blob([blob], { type: mimeType }));
    });

  const createComicPagePreview = async (pageIndex) => {
    const entry = comicEntries[pageIndex];
    if (!entry) return null;
    const mimeType = comicMimeType(entry.name);
    const sourceUrl = await ensureComicPage(pageIndex);
    if (!sourceUrl) return null;
    try {
      const image = new Image();
      image.decoding = 'async';
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('Falha ao decodificar preview.'));
        image.src = sourceUrl;
      });
      const size = comicHelpers.getComicPreviewSize(
        image.naturalWidth || image.width,
        image.naturalHeight || image.height
      );
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas indisponível para preview.');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, size.width, size.height);
      context.drawImage(image, 0, 0, size.width, size.height);
      return canvas.toDataURL('image/jpeg', 0.78);
    } catch {
      try {
        const response = await fetch(sourceUrl);
        const blob = await response.blob();
        return await readComicBlobAsDataUrl(blob, mimeType);
      } catch {
        return null;
      }
    }
  };

  const getComicPagePreview = async (pageIndex) => {
    const entry = comicEntries[pageIndex];
    if (!entry) return null;
    if (comicPreviewCache.has(pageIndex)) {
      return comicPreviewCache.get(pageIndex);
    }
    if (comicPreviewLoading.has(pageIndex)) {
      return comicPreviewLoading.get(pageIndex);
    }
    const loadGeneration = comicGeneration;
    const pending = createComicPagePreview(pageIndex).then((preview) => {
      if (
        !comicHelpers.isCurrentComicPageLoad(
          loadGeneration,
          comicGeneration,
          entry,
          comicEntries[pageIndex]
        )
      ) {
        return null;
      }
      comicPreviewCache.set(pageIndex, preview);
      while (comicPreviewCache.size > COMIC_PREVIEW_CACHE_LIMIT) {
        comicPreviewCache.delete(comicPreviewCache.keys().next().value);
      }
      return preview;
    });
    comicPreviewLoading.set(pageIndex, pending);
    try {
      return await pending;
    } finally {
      if (comicPreviewLoading.get(pageIndex) === pending) {
        comicPreviewLoading.delete(pageIndex);
      }
    }
  };

  const getComicPageDimensions = async (pageIndex) => {
    const known = comicDimensions.get(pageIndex);
    if (known) return known;
    await ensureComicPage(pageIndex);
    const image = comicPages[pageIndex]?.querySelector('img');
    if (image && !image.complete) {
      await new Promise((resolve) => {
        image.addEventListener('load', resolve, { once: true });
        image.addEventListener('error', resolve, { once: true });
      });
    }
    return (
      comicDimensions.get(pageIndex) || {
        width: image?.naturalWidth || 0,
        height: image?.naturalHeight || 0,
      }
    );
  };

  const normalizeHref = (href) => {
    if (!href) return '';
    return href.split('#')[0];
  };

  const getSpineIndexByHref = (href) => {
    const normalized = normalizeHref(href);
    if (!normalized) return -1;
    return spineItems.findIndex((item) => normalizeHref(item.href) === normalized);
  };

  const buildOutline = async () => {
    if (!book || !book.loaded || !book.loaded.navigation) return [];
    const nav = await book.loaded.navigation;
    const toc = nav && nav.toc ? nav.toc : [];

    const mapItem = (item) => {
      const title = item.label || item.title || '';
      const href = item.href || '';
      const pageIndex = getSpineIndexByHref(href);
      const children = Array.isArray(item.subitems) ? item.subitems.map(mapItem) : [];
      const outlineItem = { title, pageIndex };
      if (href) outlineItem.dest = { kind: 'href', value: href };
      if (children.length > 0) outlineItem.children = children;
      return outlineItem;
    };

    return toc.map(mapItem);
  };

  let epubPageTheme = null;
  let epubScriptedFrames = false;
  const EPUB_THEME_STYLE_ID = 'papyrus-page-theme';
  const applyEpubThemeToContents = (contents) => {
    const doc = contents && contents.document;
    if (!doc || !doc.head) return;
    let style = doc.getElementById(EPUB_THEME_STYLE_ID);
    const theme = epubPageTheme;
    if (!theme || !theme.background) {
      if (style) style.remove();
      return;
    }
    if (!style) {
      style = doc.createElement('style');
      style.id = EPUB_THEME_STYLE_ID;
      doc.head.appendChild(style);
    }
    let css = 'html, body { background: ' + theme.background + ' !important; }';
    if (theme.foreground) {
      // The annotation layer keeps its own colours: highlights are backgrounds.
      css += ' html, body { color: ' + theme.foreground + ' !important; }' +
        ' body *:not(img):not(svg):not(svg *):not([data-papyrus-overlay]):not([data-papyrus-overlay] *) { color: inherit !important; background-color: transparent !important; border-color: currentColor; }' +
        ' a, a * { color: ' + (theme.link || theme.foreground) + ' !important; }';
    }
    style.textContent = css;
  };
  let epubTypography = null;
  const EPUB_TYPOGRAPHY_STYLE_ID = 'papyrus-typography';
  const applyEpubTypographyToContents = (contents) => {
    const doc = contents && contents.document;
    if (!doc || !doc.head) return;
    let style = doc.getElementById(EPUB_TYPOGRAPHY_STYLE_ID);
    const css = window.PapyrusEpubReader.typographyCss(epubTypography);
    if (!css) {
      if (style) style.remove();
      return;
    }
    if (!style) {
      style = doc.createElement('style');
      style.id = EPUB_TYPOGRAPHY_STYLE_ID;
    }
    // Last in <head> so it wins over the publisher sheets of equal weight.
    doc.head.appendChild(style);
    style.textContent = css;
  };
  // Chapter-scroll only: the host's floating top chrome covers the top of the
  // WebView. Chapters get a top spacer of that height, and navigations to a
  // target (TOC entry, annotation) land that far below the top, so headings
  // are not hidden. Ordinary scrolling is not offset.
  let epubTargetTopInset = 0;
  const EPUB_CHAPTER_GAP = 64;
  const EPUB_TARGET_INSET_STYLE_ID = 'papyrus-target-inset';
  const epubTargetInset = () => epubViewMode === 'single' ? 0 : epubTargetTopInset;
  const applyEpubTargetInsetToContents = (contents) => {
    const doc = contents && contents.document;
    if (!doc || !doc.head) return;
    let style = doc.getElementById(EPUB_TARGET_INSET_STYLE_ID);
    // Stacked chapters need air around the hairline that separates them.
    const first = contents.sectionIndex === (book?.spine?.first?.()?.index ?? 0);
    const inset = epubViewMode === 'single' ? 0 : first ? epubTargetTopInset : Math.max(EPUB_CHAPTER_GAP, epubTargetTopInset);
    if (!inset) {
      if (style) style.remove();
      return;
    }
    if (!style) {
      style = doc.createElement('style');
      style.id = EPUB_TARGET_INSET_STYLE_ID;
      doc.head.appendChild(style);
    }
    style.textContent = 'html { padding-top: ' + inset + 'px !important; }';
  };
  const offsetEpubTarget = (activeRendition) => {
    const container = activeRendition && activeRendition.manager && activeRendition.manager.container;
    const inset = epubTargetInset();
    if (!container || !inset) return;
    container.scrollTop = Math.max(0, container.scrollTop - inset);
  };
  const applyEpubTheme = () => {
    const background = epubPageTheme && epubPageTheme.background ? epubPageTheme.background : '#ffffff';
    document.documentElement.style.background = background;
    document.body.style.background = background;
    if (viewer) {
      viewer.style.background = background;
      // Colour of the hairline between chapters in continuous scroll.
      viewer.style.color = epubPageTheme && epubPageTheme.foreground ? epubPageTheme.foreground : '#000000';
    }
    if (!rendition || typeof rendition.getContents !== 'function') return;
    try { rendition.getContents().forEach(applyEpubThemeToContents); } catch (error) {}
  };

  const applyEpubZoom = () => {
    if (!rendition || !rendition.themes) return;
    const fontSize = `${Math.round(zoom * 100)}%`;
    if (typeof rendition.themes.fontSize === 'function') {
      rendition.themes.fontSize(fontSize);
    } else if (typeof rendition.themes.override === 'function') {
      rendition.themes.override('font-size', fontSize);
    }
  };

  const applyTextZoom = () => {
    if (!textContainer) return;
    const fontSize = Math.max(12, Math.round(DEFAULT_FONT_SIZE * zoom));
    textContainer.style.fontSize = `${fontSize}px`;
  };

  const renderTextPage = (pageIndex) => {
    const text = textPages[pageIndex] || '';
    if (!textContainer) {
      textContainer = document.createElement('div');
      textContainer.style.padding = '24px';
      textContainer.style.lineHeight = '1.6';
      textContainer.style.whiteSpace = 'pre-wrap';
      textContainer.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';
      viewer.appendChild(textContainer);
    }
    textContainer.textContent = text;
    applyTextZoom();
  };

  const paginateText = (text) => {
    const pages = [];
    for (let i = 0; i < text.length; i += TEXT_PAGE_CHUNK) {
      pages.push(text.slice(i, i + TEXT_PAGE_CHUNK));
    }
    return pages.length > 0 ? pages : [''];
  };

  const loadText = async (source, isCurrentLoad = () => true) => {
    let text = '';
    if (source.kind === 'uri') {
      const res = await fetch(source.uri);
      text = await res.text();
    } else if (source.kind === 'base64') {
      text = decodeBase64ToText(source.data);
    } else if (source.kind === 'text') {
      text = source.text || '';
    }

    if (!isCurrentLoad()) {
      throw new Error('Document load superseded by a newer load');
    }
    clearViewer();
    textPages = paginateText(text);
    pageCount = textPages.length;
    currentPage = 1;
    textContainer = null;
    renderTextPage(0);
    return { pageCount };
  };

  const loadEpub = async (source, loadId, generation, initialCfi = null) => {
    const diagnosticPayload = {
      loadId,
      sourceKind: source.kind,
    };
    const isCurrentLoad = () => generation === epubLoadGeneration;
    sendEpubDiagnostic('epub.load.start', diagnosticPayload);

    if (epubInteractionCleanup) {
      epubInteractionCleanup();
      epubInteractionCleanup = null;
    }
    if (rendition && typeof rendition.destroy === 'function') {
      rendition.destroy();
    }
    if (book && typeof book.destroy === 'function') {
      book.destroy();
    }

    let data = null;
    if (source.kind === 'uri') {
      data = await withEpubStageTimeout(
        sourceToArrayBuffer(source),
        'source',
        diagnosticPayload,
      );
    } else if (source.kind === 'base64') {
      // epub.js expects an ArrayBuffer for binary books. Passing the decoded
      // Uint8Array directly can leave `book.ready` pending in Android WebView.
      data = toExactArrayBuffer(decodeBase64(source.data));
    } else if (source.kind === 'text') {
      const encoder = new TextEncoder();
      data = encoder.encode(source.text || '').buffer;
    }

    if (!isCurrentLoad()) throw new Error('EPUB load superseded by a newer load');
    sendEpubDiagnostic('epub.source.received', {
      ...diagnosticPayload,
      byteLength: data?.byteLength,
    });
    sendEpubDiagnostic('epub.source.decoded', {
      ...diagnosticPayload,
      byteLength: data?.byteLength,
    });
    book = ePub(data);
    sendEpubDiagnostic('epub.book.created', {
      ...diagnosticPayload,
      byteLength: data?.byteLength,
    });
    sendEpubDiagnostic('epub.book.ready.start', diagnosticPayload);
    await withEpubStageTimeout(book.ready, 'book.ready', diagnosticPayload);
    if (!isCurrentLoad()) throw new Error('EPUB load superseded by a newer load');
    sendEpubDiagnostic('epub.book.ready.end', diagnosticPayload);
    epubScriptedFrames = window.PapyrusEpubReader.installScriptedFrames(book, navigator.userAgent);

    spineItems = book.spine && book.spine.items ? book.spine.items : [];
    pageCount = spineItems.length;
    currentPage = 1;
    sendEpubDiagnostic('epub.spine.ready', {
      ...diagnosticPayload,
      pageCount,
    });

    if (book.locations?.generate) {
      const activeBook=book;
      window.PapyrusEpubReader.installFastLocations(activeBook.locations,window.ePub?.CFI);
      activeBook.locations.generate(150).then(() => {
        if (isCurrentLoad() && activeBook===book && epubLocation) {
          epubLocation.progress=activeBook.locations.percentageFromCfi(epubLocation.cfi);
          sendEvent('EPUB_LOCATION',{documentSessionId,location:epubLocation});
        }
      }).catch(() => {});
    }
    // The first page is the reader's place: rendering the start and jumping
    // afterwards showed chapter 1 and reported it as the reader's location.
    return renderEpubRendition(loadId,generation,initialCfi);
  };

  const epubScrollEdge = (activeRendition) => {
    const container = activeRendition && activeRendition.manager && activeRendition.manager.container;
    // Chapters follow one another: there is no edge to pull past.
    if (!container || epubViewMode === 'single' || activeRendition.manager.papyrusContinuous?.()) return null;
    const top = container.scrollTop <= 2;
    const bottom = container.scrollTop + container.clientHeight >= container.scrollHeight - 2;
    const section = activeRendition.manager.views && typeof activeRendition.manager.views.first === 'function'
      ? activeRendition.manager.views.first()?.section
      : null;
    return {
      top: top && Boolean(section ? section.prev() : true),
      bottom: bottom && Boolean(section ? section.next() : true),
    };
  };

  let epubChapterPullIndicator = null;
  const showEpubChapterPull = (pull) => {
    if (!pull) {
      if (epubChapterPullIndicator) epubChapterPullIndicator.style.opacity = '0';
      return;
    }
    if (!epubChapterPullIndicator || !epubChapterPullIndicator.isConnected) {
      const indicator = document.createElement('div');
      indicator.setAttribute('data-papyrus-chapter-pull', '');
      indicator.setAttribute('aria-hidden', 'true');
      indicator.style.cssText = 'position:fixed;left:50%;width:44px;height:44px;margin-left:-22px;border-radius:22px;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:40;opacity:0;transition:opacity 120ms ease,background-color 120ms ease;box-shadow:0 4px 14px rgba(0,0,0,0.25);';
      indicator.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
      document.body.appendChild(indicator);
      epubChapterPullIndicator = indicator;
    }
    const indicator = epubChapterPullIndicator;
    const ready = pull.progress >= 1;
    const next = pull.direction === 'next';
    indicator.style.top = next ? '' : '96px';
    indicator.style.bottom = next ? '120px' : '';
    indicator.style.color = '#ffffff';
    indicator.style.backgroundColor = ready ? 'rgba(67,56,202,0.95)' : 'rgba(17,24,39,0.72)';
    indicator.style.opacity = String(Math.max(0.2, Math.min(1, pull.progress)));
    indicator.style.transform = `translateY(${(next ? 1 : -1) * (1 - pull.progress) * 24}px) rotate(${next ? 0 : 180}deg) scale(${0.75 + 0.25 * pull.progress})`;
  };

  const renderEpubRendition = async (loadId,generation,target) => {
    const diagnosticPayload={loadId};
    const isCurrentLoad=()=>generation===epubLoadGeneration;
    if(epubInteractionCleanup)epubInteractionCleanup();
    if(rendition)rendition.destroy();
    clearViewer();
    rendition = book.renderTo(viewer, {...window.PapyrusEpubReader.options(epubViewMode === 'single' ? 'paged' : 'chapter-scroll'), allowScriptedContent: epubScriptedFrames});
    if(rendition && epubViewMode !== 'single')window.PapyrusEpubReader.installContinuous(rendition);
    sendEpubDiagnostic('epub.rendition.created', diagnosticPayload);
    if (rendition && rendition.hooks && rendition.hooks.content) {
      rendition.hooks.content.register((contents) => applyEpubThemeToContents(contents));
      rendition.hooks.content.register((contents) => applyEpubTypographyToContents(contents));
      rendition.hooks.content.register((contents) => applyEpubTargetInsetToContents(contents));
    }
    applyEpubTheme();

    if (rendition && rendition.hooks && rendition.hooks.content) {
      const session = documentSessionId;
      const activeRendition = rendition;
      rendition.hooks.content.register((contents) => {
        const removeGestureListeners = window.PapyrusEpubReader.install(contents, {
          mode: () => epubViewMode === 'single' ? 'paged' : 'chapter-scroll',
          rtl: () => book.package?.metadata?.direction === 'rtl' || book.spine?.direction === 'rtl',
          blocked: () => Boolean(nativeMenuSelection && String(nativeMenuSelection.contents?.window?.getSelection() || '').trim()),
          annotationHit: point => epubAnnotationRenderers.get(contents)?.hit(point.x,point.y),
          current: () => session === documentSessionId && activeRendition === rendition,
          interact: () => epubResizeAnchor?.invalidate(),
          edge: () => epubScrollEdge(activeRendition),
          pull: pull => showEpubChapterPull(session === documentSessionId && activeRendition === rendition ? pull : null),
          tap: () => sendEvent('EPUB_CONTENT_TAP',{documentSessionId:session}),
          turn: (direction, source) => {
            epubNavigationQueue = epubNavigationQueue.catch(()=>{}).then(async () => {
              if(session !== documentSessionId || activeRendition !== rendition)return;
              epubResizeAnchor?.invalidate();
              if(direction>=0)return activeRendition.next();
              await activeRendition.prev();
              // Pulling back from a chapter start lands on the end of the
              // previous chapter, where the reader came from.
              const container=source==='chapter-pull' && activeRendition===rendition ? activeRendition.manager?.container : null;
              if(container)container.scrollTop=Math.max(0,container.scrollHeight-container.clientHeight);
            });
            epubNavigationQueue.catch(error => sendEvent('EPUB_NAVIGATION_ERROR',{message:String(error)}));
          },
        });
        const gestureCleanup = () => {removeGestureListeners();epubSelectionCleanups.delete(gestureCleanup);};
        epubSelectionCleanups.add(gestureCleanup);
        contents.__papyrusGestureCleanup=gestureCleanup;
        const href = spineItems[contents.sectionIndex]?.href;
        if (href && window.PapyrusEpubAnnotations) {
          const renderer = window.PapyrusEpubAnnotations.install(contents, {
            href, get documentId() { return annotationDocumentId; },
            spineIndex:contents.sectionIndex,
            isCurrent: () => session === documentSessionId && activeRendition === rendition,
            pageWidth: () => activeRendition.layout?.width || viewer.clientWidth,
            annotations: () => epubAnnotations, labels: () => annotationLabels,
            onInkCommit: annotation => sendEvent('EPUB_INK_CREATED',{documentSessionId:session,annotation}),
            onInkErase: id => sendEvent('EPUB_INK_ERASED',{documentSessionId:session,id}),
            onTap: (id, ids) => sendEvent("EPUB_ANNOTATION_TAP", {documentSessionId: session, id, ids}),
          });
          renderer.setInkMode(epubInkMode);
          epubAnnotationRenderers.set(contents,renderer);
        }
        const frame = contents && contents.document ? contents.document.defaultView.frameElement : null;
        if (frame) {
          frame.setAttribute('sandbox', 'allow-same-origin');
        }
        const selectionDocument = contents && contents.document;
        const selectionWindow = contents && contents.window;
        if (
          selectionDocument &&
          typeof selectionDocument.addEventListener === 'function' &&
          selectionWindow &&
          typeof selectionWindow.getSelection === 'function'
        ) {
          let selectionTimer = null;

          const reportSelection = () => {
            selectionTimer = null;
            if (session !== documentSessionId || activeRendition !== rendition) return;
            const selected = selectionWindow.getSelection();
            if (!selected || selected.isCollapsed || selected.rangeCount === 0 ||
                typeof contents.cfiFromRange !== 'function') return;
            const range = selected.getRangeAt(0).cloneRange();
            if (!range.toString().trim()) return;
            const href = spineItems[contents.sectionIndex]?.href;
            if (!href) return;
            let cfi;
            try { cfi = contents.cfiFromRange(range); } catch (_) { return; }
            const anchor = window.PapyrusEpubAnnotations?.selection(contents, cfi, href, annotationDocumentId);
            if (!anchor) return;
            if (nativeMenuSelection?.payload?.anchor?.cfiRange === anchor.cfiRange && nativeMenuSelection?.payload?.anchor?.quote === anchor.quote) return;
            const payload = {documentSessionId: session, text: anchor.quote,
              pageIndex: contents.sectionIndex + 1, anchor,
              rect: window.PapyrusEpubReader.selectionRect(range, frameOf(contents))};
            nativeMenuSelection = {contents, payload};
            sendEvent('EPUB_TEXT_SELECTED', payload);
          };
          const handleSelectionChange = () => {
            const selection = selectionWindow.getSelection();
            const text = selection ? selection.toString().trim() : '';
            epubScrollDiagnostics && epubScrollDiagnostics.setSelectionActive(Boolean(text));
            if (selectionTimer !== null) clearTimeout(selectionTimer);
            // epub.js "selected" is not reliable on every iOS WKWebView path.
            // The content document still emits selectionchange, so resolve its
            // live Range to a CFI before the native menu action can fire.
            // Coalesce: a drag fires selectionchange many times per second and
            // each report resolves a CFI, the anchor and its rects.
            if (text) {
              selectionTimer = setTimeout(reportSelection, 90);
              flushPendingSelection = () => {
                flushPendingSelection = null;
                if (selectionTimer === null) return;
                clearTimeout(selectionTimer);
                reportSelection();
              };
            }
            else if (nativeMenuSelection?.contents === contents) {
              // Tell the host the selection collapsed so a Papyrus-drawn menu
              // (Android) can dismiss itself.
              nativeMenuSelection = null;
              sendEvent('EPUB_SELECTION_CLEARED', {documentSessionId: session});
            }
          };
          selectionDocument.addEventListener('selectionchange', handleSelectionChange);
          const selectionCleanup = () => {
            if (selectionTimer !== null) clearTimeout(selectionTimer);
            selectionDocument.removeEventListener('selectionchange', handleSelectionChange);
            epubSelectionCleanups.delete(selectionCleanup);
          };
          epubSelectionCleanups.add(selectionCleanup);
          if (contents && typeof contents === 'object') {
            contents.__papyrusSelectionCleanup = selectionCleanup;
          }
        }
      });
    }

    if (
      rendition &&
      rendition.hooks &&
      rendition.hooks.unloaded &&
      typeof rendition.hooks.unloaded.register === 'function'
    ) {
      rendition.hooks.unloaded.register((view) => {
        view?.contents?.__papyrusGestureCleanup?.();
        const cleanup = view && view.contents && view.contents.__papyrusSelectionCleanup;
        if (typeof cleanup === 'function') cleanup();
        const renderer = epubAnnotationRenderers.get(view?.contents);
        if (renderer) renderer.destroy();
        epubAnnotationRenderers.delete(view?.contents);
      });
    }

    if (rendition && typeof rendition.on === 'function') {
      const selectionSession = documentSessionId;
      const selectionRendition = rendition;
      rendition.on('selected', (cfiRange, contents) => {
        if (selectionSession !== documentSessionId || selectionRendition !== rendition) return;
        const href = spineItems[contents.sectionIndex]?.href;
        const anchor = href && window.PapyrusEpubAnnotations?.selection(contents,cfiRange,href,annotationDocumentId);
        if (!anchor || nativeMenuSelection?.payload?.anchor?.cfiRange === anchor.cfiRange && nativeMenuSelection?.payload?.anchor?.quote === anchor.quote) return;
        epubScrollDiagnostics && epubScrollDiagnostics.setSelectionActive(true);
        const live = contents.window && contents.window.getSelection();
        const liveRange = live && live.rangeCount ? live.getRangeAt(0) : null;
        const payload = {documentSessionId: selectionSession, text: anchor.quote, pageIndex: contents.sectionIndex+1, anchor,
          rect: window.PapyrusEpubReader.selectionRect(liveRange, frameOf(contents))};
        nativeMenuSelection = {contents, payload};
        sendEvent('EPUB_TEXT_SELECTED', payload);
      });
      ['rendered','resized','layout','relocated'].forEach(name => rendition.on(name, () => {
        if (selectionSession === documentSessionId && selectionRendition === rendition) epubAnnotationRenderers.forEach(renderer => name==='relocated'?renderer.schedule():renderer.invalidateLayout());
      }));
      rendition.on('relocated', (location) => {
        if (selectionSession !== documentSessionId || selectionRendition !== rendition) return;
        const start = location && location.start;
        let index = start && Number.isInteger(start.index) ? start.index : -1;
        if (index < 0 && start && start.href) index = getSpineIndexByHref(start.href);
        if (index < 0 || index >= spineItems.length) return;
        epubScrollDiagnostics && epubScrollDiagnostics.relocated(location);
        let pageGeometry;
        const manager=rendition.manager,layout=manager?.layout;
        if(epubViewMode==='single' && layout?.divisor===1 && !manager?.settings?.fullsize && manager?.settings?.direction==='ltr'){
          const visible=manager.visible?.();
          const view=visible?.find(view=>view.index===index);
          if(view && manager.container){
            pageGeometry={direction:'ltr',firstIndex:book.spine.first()?.index,lastIndex:book.spine.last()?.index,pageWidth:layout.pageWidth,offset:manager.container.getBoundingClientRect().left-view.position().left};
          }
        }
        epubLocation=window.PapyrusEpubReader.location(location,spineItems.length,epubViewMode==='single'?'paged':'chapter-scroll',pageGeometry);
        if(epubLocation){
          epubLocation.cfi=epubResizeAnchor?.cfi() || epubLocation.cfi;
          // Where another reader can pick it up: the file and how far into it.
          const placed=manager?.papyrusPlace?.(index);
          if(placed!=null){
            epubLocation.chapterProgress=placed;
            epubLocation.fileHref=String(book.container?.directory||'').replace(/^[\/.]+|\/+$/g,'').replace(/(.)$/,'$1/')+(spineItems[index].href||'');
          }
          if(book.locations?.length?.()>0)epubLocation.progress=book.locations.percentageFromCfi(epubLocation.cfi);
          sendEvent('EPUB_LOCATION',{documentSessionId,location:epubLocation});
        }
        const nextPage = index + 1;
        if (nextPage === currentPage) return;
        currentPage = nextPage;
        sendState();
      });
    }

    applyEpubZoom();
    sendEpubDiagnostic('epub.display.start', diagnosticPayload);
    const displayAt = place => withEpubStageTimeout(
      rendition.display(window.PapyrusEpubReader.placeTarget(place, spineItems) || spineItems[0]?.href),
      'rendition.display',
      diagnosticPayload,
    );
    try {
      await displayAt(target);
    } catch (error) {
      // A saved place from another edition of the file opens the book at its
      // start, as before, instead of failing the load.
      if (!target || loadId === 'layout' || !isCurrentLoad()) throw error;
      sendEpubDiagnostic('epub.display.initial-location-failed', {...diagnosticPayload, message: String(error && error.message || error)});
      await displayAt(null);
    }
    if (!isCurrentLoad()) throw new Error('EPUB load superseded by a newer load');
    sendEpubDiagnostic('epub.display.end', diagnosticPayload);
    const resizeRendition=rendition;
    epubResizeAnchor=window.PapyrusEpubReader.installResizeAnchor(resizeRendition.manager,()=>resizeRendition.location?.start?.cfi,()=>epubViewMode!=='single');
    epubPageSnap=window.PapyrusEpubReader.installPageSnap(resizeRendition.manager);
    if (
      rendition &&
      rendition.manager &&
      typeof rendition.manager.on === 'function' &&
      typeof rendition.on === 'function'
    ) {
      let lastScrollOffset = -1;
      const manager = rendition.manager;
      epubScrollDiagnostics = createEpubScrollDiagnostics(manager);

      // ContinuousManager schedules checks through its serial queue. Observe
      // the queue itself so diagnostics can distinguish queued work from the
      // check currently being executed without changing epub.js semantics.
      const originalCheck = typeof manager.check === 'function' ? manager.check : null;
      const queue = manager.q;
      const originalEnqueue = queue && typeof queue.enqueue === 'function'
        ? queue.enqueue
        : null;
      let checkRequestId = 0;
      if (originalCheck) {
        manager.check = function (...args) {
          const requestId = ++checkRequestId;
          const checkContext = this;
          if (epubScrollDiagnostics) {
            epubScrollDiagnostics.command('manager.check.request', {
              requestId,
              queueLength: manager.q && typeof manager.q.length === 'function'
                ? manager.q.length()
                : null,
            });
          }
          epubScrollDiagnostics && epubScrollDiagnostics.command('manager.check.start', {
            requestId,
            queueLength: queue && typeof queue.length === 'function'
              ? queue.length()
              : null,
          });
          let result;
          try {
            result = originalCheck.apply(checkContext, args);
          } catch (error) {
            epubScrollDiagnostics && epubScrollDiagnostics.command('manager.check.end', {
              requestId,
              status: 'error',
              message: error && error.message ? error.message : String(error),
            });
            throw error;
          }
          return Promise.resolve(result)
            .then(
              (result) => {
                epubScrollDiagnostics && epubScrollDiagnostics.command('manager.check.end', {
                  requestId,
                  status: 'ready',
                });
                return result;
              },
              (error) => {
                epubScrollDiagnostics && epubScrollDiagnostics.command('manager.check.end', {
                  requestId,
                  status: 'error',
                  message: error && error.message ? error.message : String(error),
                });
                throw error;
              },
            );
        };
      }
      if (originalEnqueue) {
        queue.enqueue = function (...args) {
          const queueLengthBefore = typeof queue.length === 'function' ? queue.length() : null;
          const result = originalEnqueue.apply(this, args);
          epubScrollDiagnostics && epubScrollDiagnostics.command('manager.queue.enqueue', {
            queueLengthBefore,
            queueLengthAfter: typeof queue.length === 'function' ? queue.length() : null,
            running: Boolean(queue.running),
          });
          return result;
        };
      }
      const handleScroll = event => {
        scheduleSelectionRect();
        // Across chapters the offset also moves when one enters or leaves above.
        const continuous = Boolean(manager.papyrusContinuous && manager.papyrusContinuous());
        const offsetY = Math.max(0, continuous ? manager.papyrusTravel() : Number(event && event.top) || 0);
        epubScrollDiagnostics && epubScrollDiagnostics.scroll(event);
        // The app only shows or hides its controls with this: a few times a second is enough.
        if (Math.abs(offsetY-lastScrollOffset)<(continuous && offsetY>=48 ? 24 : 1)) return;
        lastScrollOffset=offsetY;
        sendEvent('VIEWER_SCROLL',{offsetY});
      };
      manager.on('scroll', handleScroll);
      const handleScrolled = (event) => {
        epubScrollDiagnostics && epubScrollDiagnostics.settled(event);
      };
      manager.on('scrolled', handleScrolled);

      epubInteractionCleanup = () => {
        epubSelectionCleanups.forEach((cleanup) => cleanup());
        epubSelectionCleanups.clear();
        epubScrollDiagnostics && epubScrollDiagnostics.setSelectionActive(false);
        if (originalCheck) manager.check = originalCheck;
        if (originalEnqueue) queue.enqueue = originalEnqueue;
        if (typeof manager.off === 'function') manager.off('scroll', handleScroll);
        if (typeof manager.off === 'function') manager.off('scrolled', handleScrolled);
        epubScrollDiagnostics = null;
      };
    }
    const outline = await withEpubStageTimeout(
      buildOutline(),
      'outline',
      diagnosticPayload,
    );
    if (!isCurrentLoad()) throw new Error('EPUB load superseded by a newer load');
    sendEpubDiagnostic('epub.load.ready', {
      ...diagnosticPayload,
      pageCount,
    });
    return { pageCount, outline };
  };

  let epubNavigationQueue = Promise.resolve();
  let epubNavigationRequest = 0;
  const displayEpubPage = async (pageIndex) => {
    if (!rendition) return;
    const item = spineItems[pageIndex];
    if (!item) return;
    const target = item.href || item.idref || item.cfiBase || pageIndex;
    epubScrollDiagnostics && epubScrollDiagnostics.command('display', {
      target,
      pageIndex,
    });
    const activeRendition = rendition;
    const session = documentSessionId;
    const request = ++epubNavigationRequest;
    const navigation = epubNavigationQueue.catch(() => {}).then(async () => {
      if (request !== epubNavigationRequest || session !== documentSessionId || activeRendition !== rendition) return;
      epubResizeAnchor?.invalidate();
      await activeRendition.display(target);
      if (request !== epubNavigationRequest || session !== documentSessionId || activeRendition !== rendition) return;
      currentPage = pageIndex + 1;
      sendState();
    });
    epubNavigationQueue = navigation;
    await navigation;
  };

  // epub.js sections have no text(); load the chapter document and read its
  // text, cached per spine item. Sections the reader has not loaded are
  // unloaded again so search does not keep every chapter in memory.
  const epubSectionTextCache = new Map();
  const getEpubSectionText = async (pageIndex, item) => {
    const activeBook = book;
    const key = item.idref || item.href;
    const cached = epubSectionTextCache.get(key);
    if (cached && cached.book === activeBook) return cached.text;
    // spine.get(string) looks up an href (or '#id'); the index is unambiguous.
    const section = activeBook.spine.get(pageIndex) || activeBook.spine.get(item.href);
    if (!section || typeof section.load !== 'function') return '';
    const wasLoaded = Boolean(section.contents);
    const doc = await section.load(activeBook.load.bind(activeBook));
    const root = doc && (doc.body || doc.documentElement || doc);
    // textContent glues block elements together ("UvasFábulas"); walk the
    // text nodes and separate those that sit in different blocks.
    const parts = [];
    const BLOCK = /^(p|div|h[1-6]|li|blockquote|section|article|header|footer|figcaption|td|th|dt|dd|pre|br|hr)$/i;
    const walk = (node) => {
      if (!node) return;
      if (node.nodeType === 3) { parts.push(node.nodeValue); return; }
      if (node.nodeType !== 1) return;
      const tag = node.nodeName || '';
      if (/^(script|style|head|title)$/i.test(tag)) return;
      const block = BLOCK.test(tag);
      if (block) parts.push(' ');
      for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
      if (block) parts.push(' ');
    };
    walk(root);
    const text = parts.join('').replace(/\s+/g, ' ').trim();
    if (!wasLoaded && typeof section.unload === 'function') section.unload();
    if (activeBook === book) epubSectionTextCache.set(key, {book: activeBook, text});
    return text;
  };

  // Whole paragraphs touching the page on screen, in reading order: a
  // translation needs complete sentences, not the lines that fit the page.
  const EPUB_TEXT_BLOCKS = 'p,li,blockquote,h1,h2,h3,h4,h5,h6,dd,dt,figcaption,td,th,pre,div,section,article,body';
  const EPUB_PAGE_TEXT_LIMIT = 12000;
  const visibleEpubParagraphs = () => {
    if (!rendition) return [];
    const width = window.innerWidth;
    const height = window.innerHeight;
    const blocks = new Map();
    const contents = rendition.getContents();
    for (const content of Array.isArray(contents) ? contents : [contents]) {
      const doc = content && content.document;
      const frame = doc && doc.defaultView && doc.defaultView.frameElement;
      if (!doc || !doc.body || !frame) continue;
      const origin = frame.getBoundingClientRect();
      const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
      const visible = new Set();
      const order = new Map();
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (!parent || !node.nodeValue.trim() || parent.closest('script,style,[data-papyrus-overlay]')) continue;
        const block = parent.closest(EPUB_TEXT_BLOCKS) || doc.body;
        order.set(block, (order.get(block) || '') + node.nodeValue);
        if (visible.has(block)) continue;
        const range = doc.createRange();
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) {
          // One pixel of tolerance: neighbouring columns touch the page edge.
          if (rect.width > 0 && rect.right + origin.left > 1 && rect.left + origin.left < width - 1 &&
              rect.bottom + origin.top > 1 && rect.top + origin.top < height - 1) { visible.add(block); break; }
        }
      }
      for (const [block, text] of order) if (visible.has(block)) blocks.set(block, text);
    }
    const paragraphs = [];
    let total = 0;
    for (const raw of blocks.values()) {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      paragraphs.push(text.slice(0, EPUB_PAGE_TEXT_LIMIT - total));
      total += text.length;
      if (total >= EPUB_PAGE_TEXT_LIMIT) break;
    }
    return paragraphs;
  };

  const getTextContent = async (pageIndex) => {
    if (currentType === 'text') {
      const text = textPages[pageIndex] || '';
      return [{
        str: text,
        dir: 'ltr',
        width: 0,
        height: 0,
        transform: [1, 0, 0, 1, 0, 0],
        fontName: 'default',
      }];
    }

    if (currentType === 'epub') {
      if (!book) return [];
      const item = spineItems[pageIndex];
      if (!item) return [];
      try {
        const text = await getEpubSectionText(pageIndex, item);
        if (!text) return [];
        return [{
          str: text,
          dir: 'ltr',
          width: 0,
          height: 0,
          transform: [1, 0, 0, 1, 0, 0],
          fontName: 'default',
        }];
      } catch (err) {
        return [];
      }
    }

    return [];
  };

  const getPageText = async (pageIndex) => {
    const items = await getTextContent(pageIndex);
    return items.map((item) => item.str).join(' ');
  };

  /**
   * CFIs of a query's matches in an EPUB section, in document order, from
   * epub.js' Section.find. They let the search jump to the match itself:
   * displaying a CFI in the chapter already on screen only scrolls, while
   * going to the chapter re-renders it from its start.
   */
  /**
   * Lowercases and drops accents one UTF-16 unit at a time, so an index in
   * the folded text is the same index in the original ("publico" finds
   * "público", as the reader's fallback search already does).
   */
  const foldSearchText = (value) => {
    let folded = '';
    for (let i = 0; i < value.length; i += 1) {
      const char = value[i];
      const next = char.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      folded += next.length === 1 ? next : char;
    }
    return folded;
  };

  /**
   * CFIs of a query's matches in an EPUB section, in document order. They let
   * the search jump to the match itself: displaying a CFI in the chapter
   * already on screen only scrolls, while going to the chapter re-renders it
   * from its start. Like epub.js' Section.find, a match must sit inside one
   * text node.
   */
  const findEpubSectionCfis = async (pageIndex, query) => {
    const activeBook = book;
    const item = spineItems[pageIndex];
    const section = activeBook && (activeBook.spine.get(pageIndex) || (item && activeBook.spine.get(item.href)));
    if (!section || typeof section.load !== 'function' || typeof section.cfiFromRange !== 'function') return [];
    const needle = foldSearchText(query);
    if (!needle) return [];
    const wasLoaded = Boolean(section.contents);
    try {
      const doc = await section.load(activeBook.load.bind(activeBook));
      const ownerDocument = (doc && doc.ownerDocument) || section.document;
      const root = doc && (doc.body || (doc.querySelector && doc.querySelector('body')) || doc.documentElement || doc);
      if (!root || !ownerDocument || typeof ownerDocument.createRange !== 'function') return [];
      const cfis = [];
      const walk = (node) => {
        if (!node) return;
        if (node.nodeType === 3) {
          const folded = foldSearchText(node.nodeValue || '');
          let pos = folded.indexOf(needle);
          while (pos !== -1) {
            const range = ownerDocument.createRange();
            range.setStart(node, pos);
            range.setEnd(node, pos + needle.length);
            const cfi = section.cfiFromRange(range);
            if (typeof cfi === 'string') cfis.push(cfi);
            pos = folded.indexOf(needle, pos + 1);
          }
          return;
        }
        if (node.nodeType !== 1 || /^(script|style|head|title)$/i.test(node.nodeName || '')) return;
        for (let child = node.firstChild; child; child = child.nextSibling) walk(child);
      };
      walk(root);
      return cfis;
    } catch (error) {
      return [];
    } finally {
      if (!wasLoaded && typeof section.unload === 'function') section.unload();
    }
  };

  const searchText = async (query) => {
    const normalized = foldSearchText(query);
    const results = [];

    for (let i = 0; i < pageCount; i += 1) {
      const text = await getPageText(i);
      if (!text) continue;
      const lower = foldSearchText(text);
      let pos = lower.indexOf(normalized, 0);
      let matchIndex = 0;
      const sectionResults = [];
      while (pos !== -1) {
        // Enough context for a readable snippet in the search sheet.
        const start = Math.max(0, pos - 60);
        const end = Math.min(text.length, pos + query.length + 60);
        const snippet = text.substring(start, end).replace(/\s+/g, ' ').trim();
        sectionResults.push({ pageIndex: i, text: (start > 0 ? '…' : '') + snippet + (end < text.length ? '…' : ''), matchIndex });
        matchIndex += 1;
        pos = lower.indexOf(normalized, pos + 1);
      }
      if (sectionResults.length && currentType === 'epub') {
        // Only matches inside one text node get a CFI; when the count
        // differs (a match split by markup), keep chapter-level navigation
        // rather than pair a result with the wrong place.
        const cfis = await findEpubSectionCfis(i, query);
        if (cfis.length === sectionResults.length) {
          sectionResults.forEach((result, index) => { result.cfi = cfis[index]; });
        }
      }
      results.push(...sectionResults);
    }

    return results;
  };

  const getPageDimensions = () => ({
    width: viewer.clientWidth || 0,
    height: viewer.clientHeight || 0,
  });

  const getPageIndex = (dest) => {
    if (!dest) return null;
    if (typeof dest === 'string') return getSpineIndexByHref(dest);
    if (typeof dest !== 'object') return null;
    if (dest.kind === 'href') return getSpineIndexByHref(dest.value);
    if (dest.kind === 'pageIndex') return dest.value;
    if (dest.kind === 'pageNumber') return Math.max(0, dest.value - 1);
    return null;
  };

  const selectText = async (pageIndex) => {
    const text = await getPageText(pageIndex);
    if (!text) return null;
    return {
      text,
      rects: [{ x: 0, y: 0, width: 1, height: 1 }],
    };
  };

  const applyZoom = () => {
    if (currentType === 'text') {
      applyTextZoom();
    } else if (currentType === 'epub') {
      applyEpubZoom();
    } else if (currentType === 'comic') {
      applyComicLayout();
    }
  };

  let nativeMenuSelection = null;
  // Runs a selection report still waiting on its debounce (see selectionchange).
  let flushPendingSelection = null;
  const frameOf = (contents) => {
    try { return contents && contents.document ? contents.document.defaultView.frameElement : null; } catch (_) { return null; }
  };
  // While a selection is active, scrolling moves it; resend its viewport rect
  // once per frame so the host can re-anchor (or hide) its selection menu.
  let selectionRectFrame = null;
  const scheduleSelectionRect = () => {
    if (!nativeMenuSelection || selectionRectFrame !== null) return;
    const schedule = window.requestAnimationFrame || (callback => setTimeout(callback, 16));
    selectionRectFrame = schedule(() => {
      selectionRectFrame = null;
      const selected = nativeMenuSelection;
      if (!selected) return;
      const live = selected.contents.window && selected.contents.window.getSelection();
      if (!live || live.isCollapsed || !live.rangeCount) return;
      sendEvent('EPUB_SELECTION_RECT', {documentSessionId: selected.payload.documentSessionId,
        rect: window.PapyrusEpubReader.selectionRect(live.getRangeAt(0), frameOf(selected.contents))});
    });
  };
  let epubViewMode = "single";
  let epubLocation = null;

  // A book's text size is the reader's choice ("Texto"), never a pinch: a
  // stray second finger while turning a page used to zoom the whole page on
  // Android, so the size seemed to change by itself. Comics keep the pinch.
  const lockReflowableZoom = (locked) => {
    const meta = document.querySelector("meta[name='viewport']");
    if (!meta) return;
    meta.setAttribute('content', locked
      ? 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no'
      : 'width=device-width, initial-scale=1');
  };

  const handleCommand = async (message) => {
    const { id, kind, payload } = message;

    try {
      if (kind === 'load') {
        const generation = (epubLoadGeneration += 1);
        currentType = payload.type;
        lockReflowableZoom(currentType === 'epub' || currentType === 'text');
        documentSessionId = payload.documentSessionId || null;
        epubAnnotations = [];
        annotationDocumentId = undefined;
        epubInkMode = {enabled:false,color:'#2563eb',opacity:1,strokeWidth:0.006};
        zoom = 1.0;
        epubViewMode = payload.epubMode === "chapter-scroll" ? "continuous" : "single";
        epubLocation = null;
        nativeMenuSelection = null;
        epubNavigationRequest += 1;
        epubNavigationQueue = Promise.resolve();

        if (currentType === 'text') {
          const result = await loadText(
            payload.source,
            () => generation === epubLoadGeneration,
          );
          if (generation !== epubLoadGeneration) {
            throw new Error('Document load superseded by a newer load');
          }
          sendEvent('document.ready', {
            loadId: id,
            pageCount: result.pageCount,
          });
          sendState();
          sendResponse(id, true, result);
          return;
        }

        if (currentType === 'epub') {
          const result = await loadEpub(payload.source, id, generation, typeof payload.epubCfi === 'string' && payload.epubCfi ? payload.epubCfi : null);
          sendEvent('document.ready', {
            loadId: id,
            pageCount: result.pageCount,
          });
          sendState({ outline: result.outline || [] });
          sendResponse(id, true, result);
          return;
        }

        if (currentType === 'comic') {
          const result = await loadComic(payload.source, payload.format || 'cbz');
          sendState();
          sendResponse(id, true, result);
          return;
        }

        throw new Error('Unsupported document type');
      }

      if (kind === 'epub-annotations' || kind === 'epub-annotation-navigate') {
        if (currentType !== 'epub' || !documentSessionId || payload.documentSessionId !== documentSessionId) throw new Error('Stale EPUB annotation session');
        if (kind === 'epub-annotations') {
          const incoming = payload.annotations;
          if (!Array.isArray(incoming) || incoming.length > 10000 || incoming.some(a => !a || typeof a.id !== 'string' || a.id.length > 256)) throw new Error('Invalid EPUB annotations');
          const ids = new Set();
          epubAnnotations = incoming.map(a => window.PapyrusEpubReader.localAnnotation(a, spineItems)).filter(a => {
            if (ids.has(a.id) || !window.PapyrusEpubAnnotations.validAnchor(a.anchor)) return false;
            ids.add(a.id); return true;
          });
          annotationDocumentId = typeof payload.documentId === 'string' ? payload.documentId : undefined;
          annotationLabels = {comment: typeof payload.labels?.comment === 'string' ? payload.labels.comment.slice(0,128) : ''};
          epubAnnotationRenderers.forEach(renderer => renderer.schedule());
        } else {
          const annotation = epubAnnotations.find(a => a.id === payload.annotationId);
          if (!annotation || (annotation.anchor.documentId && annotation.anchor.documentId !== annotationDocumentId)) throw new Error('Annotation not available for this document');
          // Navigation uses the CFI, never a synthetic percentage/page rectangle.
          const navigationSession = documentSessionId;
          const activeRendition = rendition;
          // Open the confirmed chapter first, resolve its quote, then navigate its actual range.
          epubNavigationRequest += 1;
          const navigation = epubNavigationQueue.catch(() => {}).then(async () => {
            if(navigationSession !== documentSessionId || activeRendition !== rendition)throw new Error('Stale EPUB navigation');
            epubResizeAnchor?.invalidate();
            await activeRendition.display(annotation.anchor.href);
            if(navigationSession !== documentSessionId || activeRendition !== rendition)throw new Error('Stale EPUB navigation');
            const contents = activeRendition.getContents().find(c => spineItems[c.sectionIndex]?.href === annotation.anchor.href);
            const range = contents && window.PapyrusEpubAnnotations.resolveRange(contents,annotation.anchor);
            if(!range)throw new Error('EPUB anchor unresolved');
            await activeRendition.display(contents.cfiFromRange(range));
            if(navigationSession === documentSessionId && activeRendition === rendition)offsetEpubTarget(activeRendition);
          });
          epubNavigationQueue = navigation;
          await navigation;
        }
        sendResponse(id,true,null); return;
      }

      if (kind === 'go-to-page') {
        const page = Math.max(1, payload.page || 1);
        if (currentType === 'text') {
          currentPage = page;
          renderTextPage(page - 1);
          sendState();
        } else if (currentType === 'epub') {
          await displayEpubPage(page - 1);
        } else if (currentType === 'comic') {
          currentPage = page;
          const target = comicPages[page - 1];
          if (target) {
            await ensureComicPage(page - 1);
            target.scrollIntoView({ block: 'start' });
            renderComicPage(page - 1);
            sendState();
          }
        }
        sendResponse(id, true, { currentPage });
        return;
      }

      if (kind === 'epub-turn-page') {
        if (epubViewMode !== 'single') {sendResponse(id,true,null); return;}
        if (currentType !== 'epub' || payload.documentSessionId !== documentSessionId) throw new Error('Stale EPUB navigation');
        const active = rendition;
        epubNavigationQueue = epubNavigationQueue.catch(() => {}).then(() => {
          if (active !== rendition || payload.documentSessionId !== documentSessionId) return;
          epubResizeAnchor?.invalidate();
          return payload.direction < 0 ? active.prev() : active.next();
        });
        await epubNavigationQueue;
        sendResponse(id,true,null); return;
      }

      if (kind === 'epub-visible-paragraphs') {
        if (currentType !== 'epub' || payload.documentSessionId !== documentSessionId) throw new Error('Stale EPUB text request');
        sendResponse(id, true, visibleEpubParagraphs()); return;
      }

      if (kind === 'set-epub-view-mode') {
        if (currentType !== 'epub' || payload.documentSessionId !== documentSessionId) throw new Error('Stale EPUB layout session');
        const next=payload.epubMode ? (payload.epubMode==='paged'?'single':'continuous') : (payload.viewMode==='single'?'single':'continuous');
        {
          epubNavigationQueue=epubNavigationQueue.catch(()=>{}).then(async()=>{
            if(payload.documentSessionId!==documentSessionId || next===epubViewMode)return;
            const target=epubResizeAnchor?.cfi() || epubLocation?.cfi;
            epubViewMode=next;
            await renderEpubRendition('layout',epubLoadGeneration,target);
          });
          await epubNavigationQueue;
        }
        sendResponse(id,true,null);return;
      }
      if (kind === 'set-epub-theme') {
        const color = (value) => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : null;
        const next = payload && payload.theme ? payload.theme : null;
        epubPageTheme = next && color(next.background)
          ? {background: color(next.background), foreground: color(next.foreground), link: color(next.link)}
          : null;
        applyEpubTheme();
        sendResponse(id, true, null);
        return;
      }
      if (kind === 'set-epub-fonts') {
        window.PapyrusEpubReader.registerFonts(payload && payload.fonts);
        // Fonts arrive after typography may already name one: re-apply.
        if (currentType === 'epub' && rendition) {
          try { rendition.getContents().forEach(applyEpubTypographyToContents); } catch (error) {}
        }
        sendResponse(id, true, null);
        return;
      }
      if (kind === 'set-epub-typography') {
        const next = window.PapyrusEpubReader.typography(payload && payload.typography);
        const reader = window.PapyrusEpubReader;
        if (reader.typographyCss(next) === reader.typographyCss(epubTypography)) {sendResponse(id, true, null); return;}
        if (currentType !== 'epub' || !rendition) {epubTypography = next; sendResponse(id, true, null); return;}
        const session = documentSessionId;
        // Typography reflows the chapter: keep the reader on the same CFI,
        // like set-zoom, through the serialized navigation queue.
        epubNavigationQueue = epubNavigationQueue.catch(() => {}).then(async () => {
          if (session !== documentSessionId) return;
          const active = rendition;
          const cfi = epubResizeAnchor?.cfi() || epubLocation?.cfi;
          epubTypography = next;
          try { active.getContents().forEach(applyEpubTypographyToContents); } catch (error) {}
          await new Promise(resolve => (window.requestAnimationFrame || (callback => setTimeout(callback, 0)))(resolve));
          if (cfi && active === rendition && session === documentSessionId) await active.display(cfi);
        });
        await epubNavigationQueue;
        sendResponse(id, true, null);
        return;
      }
      if (kind === 'set-epub-target-inset') {
        const top = Number(payload && payload.top);
        const next = Number.isFinite(top) ? Math.round(Math.max(0, Math.min(400, top))) : 0;
        const previous = epubTargetInset();
        epubTargetTopInset = next;
        if (currentType === 'epub' && rendition && typeof rendition.getContents === 'function') {
          try { rendition.getContents().forEach(applyEpubTargetInsetToContents); } catch (error) {}
          // Keep the text under the reader's eyes when the spacer changes.
          const container = rendition.manager && rendition.manager.container;
          if (container && container.scrollTop > 0) container.scrollTop = Math.max(0, container.scrollTop + epubTargetInset() - previous);
        }
        sendResponse(id, true, null);
        return;
      }
      if (kind === 'set-epub-ink-mode') {
        if(currentType!=='epub'||!documentSessionId||payload.documentSessionId!==documentSessionId)throw new Error('Stale EPUB ink session');
        epubInkMode={enabled:payload.enabled===true,preset:['ink','highlight','underline','eraser'].indexOf(payload.preset)>=0?payload.preset:'ink',color:/^#[0-9a-f]{6}$/i.test(payload.color||'')?payload.color:'#2563eb',opacity:Number.isFinite(payload.opacity)?Math.max(0,Math.min(1,payload.opacity)):1,strokeWidth:Number.isFinite(payload.strokeWidth)?Math.max(0.0025,Math.min(0.02,payload.strokeWidth)):0.006};
        epubAnnotationRenderers.forEach(renderer=>renderer.setInkMode(epubInkMode));
        sendResponse(id,true,null);return;
      }
      if(kind === 'epub-go-to-location'){
        const place=window.PapyrusEpubReader.validCfi(payload.cfi)?payload.cfi:/#papyrus-progress=/.test(payload.cfi||'')?window.PapyrusEpubReader.placeTarget(payload.cfi,spineItems):null;
        if(currentType!=='epub' || payload.documentSessionId!==documentSessionId || !place)throw new Error('Invalid EPUB location');
        epubNavigationQueue=epubNavigationQueue.catch(()=>{}).then(()=>{if(payload.documentSessionId!==documentSessionId)return;epubResizeAnchor?.invalidate();return rendition.display(place);});
        await epubNavigationQueue;sendResponse(id,true,null);return;
      }

      if (kind === 'epub-go-to-destination') {
        const destination = payload.dest;
        const href = typeof destination === 'string'
          ? destination
          : destination && destination.kind === 'href'
            ? destination.value
            : null;
        if (currentType !== 'epub' || payload.documentSessionId !== documentSessionId || typeof href !== 'string' || !href) {
          throw new Error('Invalid EPUB destination');
        }
        const activeRendition = rendition;
        const navigation = epubNavigationQueue.catch(() => {}).then(async () => {
          if (payload.documentSessionId !== documentSessionId || activeRendition !== rendition) return null;
          epubResizeAnchor?.invalidate();
          await activeRendition.display(href);
          if (payload.documentSessionId === documentSessionId && activeRendition === rendition) offsetEpubTarget(activeRendition);
          const pageIndex = getPageIndex(href);
          const resolvedPageIndex = Number.isSafeInteger(pageIndex) && pageIndex >= 0 ? pageIndex : null;
          if (resolvedPageIndex !== null) currentPage = resolvedPageIndex + 1;
          sendState();
          return resolvedPageIndex;
        });
        epubNavigationQueue = navigation;
        const pageIndex = await navigation;
        sendResponse(id, true, pageIndex);
        return;
      }

      if (kind === 'set-zoom') {
        const requestedZoom=Math.max(0.5,Math.min(4.0,payload.zoom || 1.0));
        if(currentType === 'epub') {
          const session=documentSessionId;
          epubNavigationQueue=epubNavigationQueue.catch(()=>{}).then(async()=>{
            if(session!==documentSessionId)return;
            const active=rendition;
            const cfi=epubResizeAnchor?.cfi() || epubLocation?.cfi;
            zoom=requestedZoom;applyEpubZoom();
            // Let the content CSS update before redisplaying the logical anchor.
            await new Promise(resolve=>(window.requestAnimationFrame || (callback=>setTimeout(callback,0)))(resolve));
            if(cfi && active===rendition && session===documentSessionId)await active.display(cfi);
          });
          await epubNavigationQueue;
        } else {zoom=requestedZoom;applyZoom();}
        sendState();sendResponse(id,true,{zoom});return;
      }

      if (kind === 'set-rotation') {
        rotation = ((payload.rotation || 0) % 360 + 360) % 360;
        if (currentType === 'comic') applyComicLayout();
        sendResponse(id, true, {});
        return;
      }

      if (kind === 'get-text-content') {
        const items = await getTextContent(payload.pageIndex || 0);
        sendResponse(id, true, items);
        return;
      }

      if (kind === 'get-page-dimensions') {
        if (currentType === 'comic') {
          sendResponse(
            id,
            true,
            await getComicPageDimensions(payload.pageIndex || 0)
          );
        } else {
          sendResponse(id, true, getPageDimensions());
        }
        return;
      }

      if (kind === 'get-page-preview') {
        if (currentType !== 'comic') {
          sendResponse(id, true, null);
          return;
        }
        sendResponse(
          id,
          true,
          await getComicPagePreview(payload.pageIndex || 0)
        );
        return;
      }

      if (kind === 'search-text') {
        const results = await searchText(payload.query || '');
        sendResponse(id, true, results);
        return;
      }

      if (kind === 'select-text') {
        const selection = await selectText(payload.pageIndex || 0);
        sendResponse(id, true, selection);
        return;
      }

      if (kind === 'get-outline') {
        const outline = await buildOutline();
        sendResponse(id, true, outline);
        return;
      }

      if (kind === 'get-page-index') {
        const index = getPageIndex(payload.dest);
        sendResponse(id, true, index);
        return;
      }

      if (kind === 'destroy') {
        clearViewer();
        sendResponse(id, true, {});
        return;
      }

      sendResponse(id, false, null, 'Unknown command');
    } catch (err) {
      const errorMessage = err && err.message ? err.message : String(err);
      const isSuperseded = /superseded by a newer load/i.test(errorMessage);
      if (kind === 'load' && isSuperseded) {
        sendEvent('document.stale', { loadId: id, error: errorMessage });
      } else if (kind === 'load') {
        sendEvent('document.error', {
          loadId: id,
          error: { message: errorMessage, stack: err?.stack || null },
        });
      }
      if (kind === 'load' && payload?.type === 'epub') {
        sendEpubDiagnostic('epub.load.error', {
          loadId: id,
          sourceKind: payload.source?.kind,
          error: { message: errorMessage, stack: err?.stack || null },
        });
        sendEvent('document.error', {
          loadId: id,
          error: { message: errorMessage, stack: err?.stack || null },
        });
      }
      sendResponse(id, false, null, errorMessage);
    }
  };

  const onMessage = (event) => {
    let message = null;
    const raw = event && typeof event === 'object' ? event.data : null;

    if (raw && typeof raw === 'object' && (raw.kind || raw.type) && raw.id) {
      message = raw;
    } else if (typeof raw === 'string') {
      if (raw.startsWith('setImmediate$')) return;
      const trimmed = raw.trim();
      if (!trimmed || (!trimmed.startsWith('{') && !trimmed.startsWith('['))) {
        return;
      }
      try {
        message = JSON.parse(trimmed);
      } catch (err) {
        return;
      }
    } else {
      return;
    }

    if (!message || message.id == null) return;

    if (message.type === 'asset-response') {
      const pending = runtimeAssetRequests.get(message.id);
      if (!pending) return;
      runtimeAssetRequests.delete(message.id);
      clearTimeout(pending.timeout);
      if (message.ok) pending.resolve(message.data);
      else pending.reject(new Error(message.error || 'Falha ao carregar asset CBR.'));
      return;
    }

    if (message.type === 'file-chunk-response') {
      const pending = fileChunkRequests.get(message.id);
      if (!pending) return;
      fileChunkRequests.delete(message.id);
      clearTimeout(pending.timeout);
      if (message.ok) pending.resolve(message);
      else pending.reject(new Error(message.error || 'Falha ao ler arquivo local.'));
      return;
    }

    if (message.type === 'epub-selection-action') {
      if (flushPendingSelection) flushPendingSelection();
      const selected = nativeMenuSelection;
      if (!selected || message.documentSessionId !== documentSessionId ||
          selected.payload.documentSessionId !== documentSessionId) return;
      if (message.key === 'selectAll') {
        const doc = selected.contents.document;
        const range = doc.createRange();
        range.selectNodeContents(doc.body);
        const selection = selected.contents.window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        return;
      }
      // Menu keys come from READER_SELECTION_ACTIONS (note, consult); keep the
      // older comment/define aliases for hosts that still send them.
      if (!['copy','define','consult','translate','highlight','underline','strikeout','comment','note'].includes(message.key)) return;
      sendEvent('EPUB_SELECTION_ACTION', {...selected.payload, action: message.key});
      selected.contents.window.getSelection()?.removeAllRanges();
      nativeMenuSelection = null;
      return;
    }

    if (!message.kind) return;
    handleCommand(message);
  };

  window.addEventListener('message', onMessage);
  document.addEventListener('message', onMessage);

  sendMessage({ type: 'ready' });
})();

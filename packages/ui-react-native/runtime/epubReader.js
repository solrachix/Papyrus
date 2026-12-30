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

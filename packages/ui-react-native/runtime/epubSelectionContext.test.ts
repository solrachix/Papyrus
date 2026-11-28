// @vitest-environment jsdom
import {createRequire} from 'node:module';
import {describe,it,expect} from 'vitest';
const annotations = createRequire(import.meta.url)('./epubAnnotations.js');

let current: Range | null = null;
const CFI = 'epubcfi(/6/2!/4/2:0)';
const contentsFor = (html: string) => {
 document.body.innerHTML = html;
 return {document, sectionIndex: 0, range: () => current};
};
const slowContext = (range: Range) => {
 const before = document.createRange(); before.selectNodeContents(document.body); before.setEnd(range.startContainer, range.startOffset);
 const after = document.createRange(); after.selectNodeContents(document.body); after.setStart(range.endContainer, range.endOffset);
 return {prefix: before.toString().slice(-48), suffix: after.toString().slice(0, 48)};
};

describe('EPUB selection context', () => {
 it('reads the same 48-character prefix and suffix as Range#toString over the body', () => {
  const contents = contentsFor('<p>Primeiro parágrafo com <em>ênfase</em> e um pouco mais de texto.</p><p>O <b>trecho</b> escolhido fica aqui no meio da página.</p><p>E depois vem <i>mais</i> conteúdo até o fim.</p>');
  const cases: Array<() => Range> = [
   () => { const r = document.createRange(); const t = document.querySelector('b')!.firstChild!; r.setStart(t, 0); r.setEnd(t, 6); return r; },
   () => { const r = document.createRange(); const p = document.querySelectorAll('p')[1]; r.setStart(p, 1); r.setEnd(p, 2); return r; },
   () => { const r = document.createRange(); r.setStart(document.body, 0); r.setEnd(document.body, 1); return r; },
   () => { const r = document.createRange(); r.setStart(document.body, 2); r.setEnd(document.body, 3); return r; },
   () => { const r = document.createRange(); const p = document.querySelectorAll('p')[2]; r.setStart(p.firstChild!, 2); r.setEnd(p, p.childNodes.length); return r; },
  ];
  for (const make of cases) {
   const range = make();
   current = range;
   const anchor = annotations.selection(contents, CFI, 'chapter.xhtml', 'doc');
   expect(anchor).not.toBeNull();
   expect({prefix: anchor.prefix, suffix: anchor.suffix}).toEqual(slowContext(range));
  }
 });

 it('does not copy the whole section to build the context', () => {
  const paragraphs = Array.from({length: 4000}, (_, i) => `<p>Parágrafo ${i} com bastante texto para pesar no capítulo.</p>`).join('');
  const contents = contentsFor(paragraphs);
  const target = document.querySelectorAll('p')[2000].firstChild as Text;
  const range = document.createRange(); range.setStart(target, 0); range.setEnd(target, 9);
  const original = Range.prototype.toString;
  const sizes: number[] = [];
  Range.prototype.toString = function () { const text = original.call(this); sizes.push(text.length); return text; };
  current = range;
  let anchor: any = null;
  try { anchor = annotations.selection(contents, CFI, 'chapter.xhtml', 'doc'); } finally { Range.prototype.toString = original; }
  expect(anchor?.quote).toBe('Parágrafo');
  expect(Math.max(...sizes)).toBeLessThan(100);
 });
});

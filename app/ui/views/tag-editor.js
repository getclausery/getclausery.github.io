/* Clausery <https://getclausery.github.io> — (C) 2026 Clausery. AGPL-3.0-or-later WITH Clausery-Trademark-Exception. Removing this notice is removal of copyright management information under 17 U.S.C. 1202. Source: https://github.com/getclausery/getclausery.github.io */
/* Click-to-Tag Editor: upload a .docx and click words or phrases to wrap them in {tags}.
   Turns any Word document into a Clausery template without hand-typing braces. */
import { h, icon, toast, modal, promptDialog, readFile, setTitle, setChildren, closeAllModals } from '../dom.js';
const p = (...a) => h('p', ...a);
import { inspectDocx, describeTemplateError, isDocxError } from '../../lib/render.js';
import { newTemplate, normalizeTemplate, uid, KEY_RX, FIELD_TYPES } from '../../lib/schema.js';
import { checkDocxSize, safeFilename } from '../../lib/backup.js';
import { PizZip } from '../../../vendor/docs.js';

/* Split text into clickable segments: words, runs of punctuation, and whitespace preserved. */
function segmentText(text) {
  const segments = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      let j = i; while (j < text.length && /\s/.test(text[j])) j++;
      segments.push({ text: text.slice(i, j), isSpace: true }); i = j;
    } else if (/[\w\u00C0-\u024F]/.test(ch)) {
      let j = i; while (j < text.length && /[\w\u00C0-\u024F.'-]/.test(text[j])) j++;
      segments.push({ text: text.slice(i, j), isSpace: false }); i = j;
    } else {
      let j = i; while (j < text.length && !/\s/.test(text[j]) && !/[\w\u00C0-\u024F]/.test(text[j])) j++;
      segments.push({ text: text.slice(i, j), isSpace: false }); i = j;
    }
  }
  return segments;
}

export async function render(ctx, _) {
  setTitle('Click-to-Tag Editor — make any Word document a Clausery template');
  let fileBytes = null;   // raw .docx bytes
  let insp = null;        // inspectDocx result
  let tags = [];          // { id, key, type, text, paraIndex, start, end }

  const drop = h('div.tag-drop', {
    style: { border: '2px dashed var(--border)', borderRadius: 'var(--radius)', padding: '2rem', textAlign: 'center', marginBottom: '1rem', cursor: 'pointer' },
    onclick: () => fileInput.click(),
  }, h('p.muted', icon('upload', 24), h('br'), 'Drop a Word file here or choose one to add {tags}'),
     h('input#tag-file-input', { type: 'file', accept: '.docx', style: { display: 'none' } }));
  const fileInput = drop.querySelector('input');

  const preview = h('div.tag-preview', { style: { display: 'none', maxWidth: '72rem', margin: '0 auto 1rem' } });
  const actions = h('div.tag-actions', { style: { display: 'none', gap: '.5rem', justifyContent: 'center', marginBottom: '1rem' } },
    h('button.btn.btn-primary', { type: 'button', onclick: saveTemplate }, icon('check', 16), ' Save as template '),
    h('button.btn', { type: 'button', onclick: () => { fileBytes = null; insp = null; tags = []; refresh(); } }, icon('rotate', 16), ' Different file '));

  const editor = h('div.tag-editor', { style: { display: 'none', maxWidth: '72rem', margin: '0 auto' } });

  setChildren(ctx.main,
    h('h1.mt-1', 'Click-to-Tag Editor'),
    p('Turn any Word document into a Clausery template: upload a .docx, then click words or phrases to turn them into {tags}. No typing braces by hand.'),
    drop, preview, actions, editor);

  function refresh() {
    if (!fileBytes) {
      drop.style.display = '';
      preview.style.display = 'none';
      actions.style.display = 'none';
      editor.style.display = 'none';
      return;
    }
    drop.style.display = 'none';
    preview.style.display = '';
    actions.style.display = '';
    editor.style.display = '';
    renderEditor();
  }

  fileInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    const bytes = await readFile(file);
    try { checkDocxSize(bytes); } catch (err) { modal({ title: 'File too large', body: err.message, actions: [{ label: 'OK', primary: true }] }); return; }
    let parsed;
    try { parsed = inspectDocx(bytes); } catch (err) {
      if (isDocxError(err)) modal({ title: 'The document has a problem', body: h('ul', describeTemplateError(err).map((m) => h('li', m))), actions: [{ label: 'OK', primary: true }] });
      else toast('This file could not be opened.', { type: 'danger' });
      return;
    }
    fileBytes = bytes; insp = parsed; tags = [];
    toast(`Loaded “${file.name}” — ${insp.tags.length} existing tag${insp.tags.length === 1 ? '' : 's'}. Click words to add more.`, { type: 'ok', timeout: 5000 });
    refresh();
  });

  function renderEditor() {
    editor.replaceChildren();
    const paraTexts = insp.text.split('\n\n');
    editor.appendChild(h('p.small.muted', `${paraTexts.length} paragraph${paraTexts.length === 1 ? '' : 's'} · click any word or phrase to tag it · existing tags show as chips`));

    let paraIndex = 0;
    for (const para of paraTexts) {
      if (!para.trim()) { paraIndex++; continue; }
      const container = h('div.tag-para', { style: { marginBottom: '1.5rem', lineHeight: '1.6' } });
      const segments = segmentText(para);
      let pos = 0;
      for (const seg of segments) {
        if (seg.isSpace) { container.appendChild(document.createTextNode(seg.text)); pos += seg.text.length; continue; }
        const already = tags.find((t) => t.paraIndex === paraIndex && pos >= t.start && pos < t.end);
        const el = already
          ? h('span.tag-chip', { title: `Already tagged: {${already.key}} (${already.type})`, style: { background: 'var(--ok-soft)', color: 'var(--ok)', borderRadius: '.25rem', padding: '.05rem .25rem', margin: '0 .1rem', cursor: 'default' } }, `{${already.key}}`)
          : h('span.tag-word', { title: `Click to tag “${escHtml(seg.text)}”`, style: { cursor: 'pointer', borderBottom: '1px dotted var(--muted)', padding: '0 .05rem' }, onclick: () => startTagging(seg.text, paraIndex, pos) }, escHtml(seg.text));
        container.appendChild(el);
        pos += seg.text.length;
      }
      editor.appendChild(container);
      paraIndex++;
    }
  }

  function startTagging(text, paraIndex, start) {
    const keyInput = h('input#tag-key-input', { type: 'text', placeholder: 'e.g. client_name', spellcheck: 'false', autocapitalize: 'off', style: { width: '100%', padding: '.5rem', margin: '.5rem 0' } });
    const typeSelect = h('select#tag-type-input', { style: { width: '100%', padding: '.5rem', margin: '.5rem 0' } },
      Object.entries(FIELD_TYPES).map(([key, info]) => h('option', { value: key }, `${info.label} (${key})`)));

    modal({
      title: 'Add a tag',
      body: h('div', [
        p(`Tag the text “${escHtml(text)}”:`),
        keyInput,
        typeSelect,
      ]),
      actions: [
        { label: 'Cancel', primary: false },
        { label: 'Add tag', primary: true, onclick: () => finishTagging(text, paraIndex, start, keyInput.value, typeSelect.value) },
      ],
    });
    keyInput.focus();
    keyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); finishTagging(text, paraIndex, start, keyInput.value, typeSelect.value); } });
  }

  function finishTagging(text, paraIndex, start, key, type) {
    key = key.trim();
    if (!key) { toast('Enter a tag name.', { type: 'warn' }); return; }
    if (!KEY_RX.test(key)) { toast('Tag names use letters, digits and underscores only (e.g. client_name).', { type: 'warn' }); return; }
    if (tags.some((t) => t.key === key)) { toast(`“{${key}}” already exists.`, { type: 'warn' }); return; }
    tags.push({ id: uid('t'), key, type: type || 'text', text, paraIndex, start, end: start + text.length });
    closeAllModals();
    toast(`Added {${key}}`, { type: 'ok', timeout: 1500 });
    renderEditor();
  }

  async function saveTemplate() {
    if (!fileBytes || !insp) return;
    if (tags.length === 0) { toast('Add at least one tag before saving.', { type: 'warn' }); return; }

    const result = await promptDialog({ title: 'Template name', label: 'What should this template be called?', value: 'My template', confirmLabel: 'Save' });
    if (!result.confirmed) return;
    const name = result.value.trim();
    if (!name) { toast('Enter a template name.', { type: 'warn' }); return; }

    let taggedBytes;
    try { taggedBytes = await injectTags(fileBytes, insp, tags); } catch (err) {
      modal({ title: 'Could not save the tagged document', body: String(err.message || err), actions: [{ label: 'OK', primary: true }] }); return;
    }

    const template = normalizeTemplate(newTemplate({ name, description: '', category: 'Business', fileName: 'tagged-' + safeFilename(name, 'docx') }));
    template.tags = tags.map((t) => t.key);

    try {
      await ctx.templates.saveFile(template.id, taggedBytes);
      await ctx.templates.save(template);
      toast(`Saved “${name}” with ${tags.length} tag${tags.length === 1 ? '' : 's'} — open it from Templates to use.`, { type: 'ok', timeout: 6000 });
      ctx.router.go(`/templates/${template.id}`);
    } catch (err) {
      modal({ title: 'Save failed', body: String(err.message || err), actions: [{ label: 'OK', primary: true }] });
    }
  }

  /* Inject {tagName} into the docx XML at each tagged text segment.
     Groups tags by the part file they appear in, then for each tag finds its text in that part's XML
     and wraps it with {tagName}. Processes positions in descending order so replacements don't shift. */
  async function injectTags(bytes, insp, allTags) {
    const zip = new PizZip(bytes);

    // Group tags by the part file they appear in
    const byFile = {};
    for (const t of allTags) {
      const entry = insp.order.find((o) => o.key === t.key);
      // For NEW tags, there's no order entry — group by paraIndex into document.xml
      const file = entry ? entry.file : 'word/document.xml';
      (byFile[file] = byFile[file] || []).push(t);
    }

    for (const [fileName, fileTags] of Object.entries(byFile)) {
      let xml = zip.file(fileName).asText();
      // Sort by start position descending so replacements don't shift earlier positions
      fileTags.sort((a, b) => b.start - a.start);
      for (const t of fileTags) {
        const needle = escXml(t.text);
        const tagged = `{${t.key}}`;
        const idx = xml.indexOf(needle);
        if (idx === -1) continue; // text split across runs — skip rather than corrupt
        xml = xml.slice(0, idx) + tagged + needle + xml.slice(idx + needle.length);
      }
      zip.file(fileName, xml);
    }
    return await zip.generate({ type: 'uint8array', compression: 'DEFLATE' });
  }

  function escXml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c])); }
  function escHtml(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  refresh();
}

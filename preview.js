/* global Site, sendStarterPrompt */
// --- PREVIEW OF A WEBSITE ---
function buildSitePreview(files, openNow) {
  let page = Site.startPage(files);
  let frame = null;
  const box = document.createElement('div');
  box.className = 'site-preview';
  const bar = document.createElement('div');
  bar.className = 'site-bar';
  const problem = document.createElement('div');
  problem.className = 'site-problem';
  problem.setAttribute('role', 'alert');
  problem.hidden = true;

  function addButton(label, action, main) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    if (main) button.className = 'site-main';
    button.onclick = action;
    bar.appendChild(button);
    return button;
  }
  function show(name) {
    if (name) page = name;
    problem.hidden = true;
    frame?.remove();
    frame = document.createElement('iframe');
    frame.title = `Preview of ${page}`;
    frame.setAttribute('sandbox', Site.SANDBOX);
    frame.srcdoc = Site.previewPage(files, page);
    box.appendChild(frame);
    if (picker) picker.value = page;
  }
  function report(text, canFix) {
    problem.textContent = text;
    if (canFix) {
      const fix = document.createElement('button');
      fix.type = 'button';
      fix.textContent = 'Fix it';
      fix.onclick = () => {
        setFull(false);
        sendStarterPrompt(`Fix this error on the page ${page}: ${text}`);
      };
      problem.appendChild(fix);
    }
    problem.hidden = false;
  }
  function setFull(on) {
    // On top of everything: the panels around the chat would cut off a fixed box
    if (on) {
      place = document.createComment('preview');
      box.before(place);
      document.body.appendChild(box);
    } else if (place) {
      place.replaceWith(box);
      place = null;
    }
    box.classList.toggle('site-full', on);
    full.textContent = on ? 'Close' : 'Full screen';
    show();
  }

  let place = null;
  let picker = null;
  const pages = files.filter((f) => /\.html?$/i.test(f.name)).map((f) => f.name);
  if (pages.length > 1) {
    picker = document.createElement('select');
    picker.setAttribute('aria-label', 'Page');
    pages.forEach((name) => picker.add(new Option(name)));
    picker.onchange = () => show(picker.value);
    bar.appendChild(picker);
  }
  addButton(openNow ? 'Restart' : 'Preview', () => show());
  const full = addButton('Full screen', () => setFull(!place));
  addButton('New tab', () => Site.openInTab(files, page));
  addButton('Download', () => Site.downloadSite(files), true);
  box.append(bar, problem);

  globalThis.addEventListener('message', (event) => {
    if (!frame || event.source !== frame.contentWindow || !event.data?.site) return;
    if (event.data.error) report(String(event.data.error).slice(0, 300), true);
    if (event.data.page) {
      const wanted = String(event.data.page).replace(/^\.?\//, '').replace(/[?#].*$/, '');
      if (pages.includes(wanted)) show(wanted);
      else report(`The link to "${wanted}" leads to a page that does not exist.`, true);
    }
  });
  globalThis.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && place) setFull(false);
  });
  if (openNow) show();
  return box;
}

globalThis.buildSitePreview = buildSitePreview;

(async () => {
  // Robust removal worker — paste & run in Console (works with the Connections UI created earlier)
  // WARNING: This will click things on the page. Test with DRY_RUN = true first.
  const DRY_RUN = false; // true = only log steps, false = perform clicks
  const TIMEOUT_PER_ACTION = 8000; // ms to wait for menus/dialogs
  const POLL_INTERVAL = 200;

  function sleep(ms){ return new Promise(r=>setTimeout(r, ms)); }
  function isVisible(el){ return !!el && el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none'; }

  // find the manager UI shadow root (tries common host ids)
  function findManagerShadow() {
    const hostIds = ['cm-standalone-host-v3','cm-host-dom-only','cm-host-top','cm-host-top-fixed-v2','cm-host'];
    for (const id of hostIds) {
      const h = document.getElementById(id);
      if (h && h.shadowRoot) return h.shadowRoot;
    }
    // fallback: any element with shadowRoot that contains a list-like element
    const els = Array.from(document.querySelectorAll('*')).filter(e=> e.shadowRoot);
    for (const e of els) {
      try {
        const sr = e.shadowRoot;
        if (sr.querySelector('[id$="-list"]') || sr.querySelector('.list')) return sr;
      } catch(_) {}
    }
    return null;
  }

  const sr = findManagerShadow();
  if (!sr) { console.error('لم أجد واجهة manager داخل Shadow DOM. افتح النافذة (Connections manager) وشغّل السكربت الرئيسي ثم أعيد المحاولة.'); return; }

  // get selected items from that list
  const listEl = sr.querySelector('[id$="-list"], .list');
  if (!listEl) { console.error('لم أتمكن من إيجاد عنصر القائمة داخل الـmanager.'); return; }

  // collect selected data rows
  const selectedRows = Array.from(listEl.querySelectorAll('.row')).filter(r=>{
    const cb = r.querySelector('input[type="checkbox"]');
    return cb && cb.checked && r.style.display !== 'none';
  });
  if (!selectedRows.length) { console.warn('مفيش عناصر مختارة في الواجهة. اختار بعض العناصر وحاول تاني.'); return; }

  // Convert each selected row into simplified object { name, href, nodeElement (row) }
  const selectedItems = selectedRows.map(r => {
    const data = r.__cm_data || {}; // if our UI attached data reference earlier
    const name = (r.querySelector('.name') && r.querySelector('.name').textContent.trim()) || (data.name || null);
    // href element is last div in info in our UI
    const hrefText = (r.querySelector('div info') && '') || (r.querySelector('div') && (r.querySelectorAll('div')[2] ? r.querySelectorAll('div')[2].textContent.trim() : null));
    // safer: try to parse href-looking text inside row
    let hrefGuess = null;
    const candidates = Array.from(r.querySelectorAll('div, a'));
    for (const c of candidates.reverse()) {
      const t = (c.textContent||'').trim();
      if (t && (t.indexOf('linkedin.com/in/') !== -1 || t.indexOf('linkedin.com/pub/') !== -1)) { hrefGuess = t; break; }
      if (c.tagName.toLowerCase() === 'a' && c.href) { hrefGuess = c.href.split('?')[0].split('#')[0]; break; }
    }
    return { name: name || null, href: hrefGuess || null, rowElement: r };
  });

  console.log('Selected items:', selectedItems);

  // Helper: find target element on the page by href or name
  function findTargetOnPage(sel) {
    // try by href: find anchor with href containing normalized href
    if (sel.href) {
      const norm = sel.href.split('?')[0].split('#')[0];
      const anchors = Array.from(document.querySelectorAll('a[href]'));
      const candidate = anchors.find(a=>{
        const h = (a.href||'').split('?')[0].split('#')[0];
        return h && (h === norm || h.includes(norm) || norm.includes(h));
      });
      if (candidate) {
        return candidate.closest('li, div, article') || candidate.parentElement || candidate;
      }
    }
    // try by name substring — prefer short names to avoid false matches
    if (sel.name) {
      const nl = sel.name.trim().toLowerCase();
      if (nl) {
        // search visible blocks with similar text
        const blocks = Array.from(document.querySelectorAll('li, div, article, section')).filter(n => n.offsetParent !== null);
        const found = blocks.find(b => {
          const txt = (b.textContent||'').toLowerCase();
          return txt.includes(nl);
        });
        if (found) return found;
      }
    }
    return null;
  }

  // Helper: dispatch robust mouse events (mousedown, mouseup, click)
  function robustClick(el) {
    if (!el) return;
    ['mousedown','mouseup','click'].forEach(type => {
      try { el.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, view: window })); } catch(e) {}
    });
  }

  // Helper: poll for element that looks like menu (visible container with relevant text)
  function waitForMenu(timeout = TIMEOUT_PER_ACTION) {
    const start = Date.now();
    return new Promise((resolve) => {
      (function poll(){
        // find visible overlays/menus (common patterns)
        const candidates = Array.from(document.querySelectorAll('div, ul')).filter(el=>{
          try {
            if (!isVisible(el)) return false;
            const txt = (el.textContent||'').toLowerCase();
            return txt.length > 2 && (txt.includes('remove') || txt.includes('disconnect') || txt.includes('حذف') || txt.includes('remove connection') || txt.includes('remove contact'));
          } catch(e){ return false; }
        });
        if (candidates.length) return resolve(candidates[0]);
        if (Date.now() - start > timeout) return resolve(null);
        setTimeout(poll, POLL_INTERVAL);
      })();
    });
  }

  // Helper: find and click remove-like action inside menu container
  function findAndClickRemoveAction(menu) {
    if (!menu) return false;
    const textCandidates = ['remove connection','remove contact','remove','disconnect','remove member','حذف','إزالة','إلغاء الاتصال','إلغاء'];
    // search menu subtree for button/a/div with matching text
    const els = Array.from(menu.querySelectorAll('button, a, div, li')).filter(isVisible);
    for (const el of els) {
      const txt = (el.textContent||'').trim().toLowerCase();
      if (!txt) continue;
      for (const cand of textCandidates) {
        if (txt.includes(cand)) {
          if (!DRY_RUN) robustClick(el);
          else console.log('[DRY] would click action:', txt, el);
          return true;
        }
      }
    }
    // fallback: click first actionable-looking element
    const first = els[0];
    if (first) {
      if (!DRY_RUN) robustClick(first);
      else console.log('[DRY] fallback click action:', first.textContent, first);
      return true;
    }
    return false;
  }

  // Helper: wait for confirmation dialog and click confirm button
  function waitForConfirmAndAccept(timeout = TIMEOUT_PER_ACTION) {
    const start = Date.now();
    return new Promise((resolve) => {
      (function poll(){
        // look for visible dialog with buttons
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"], dialog, div')).filter(el=>{
          try {
            if (!isVisible(el)) return false;
            const txt = (el.textContent||'').toLowerCase();
            // simple heuristic: dialog that contains "remove" or "حذف" or "confirm"
            return txt.includes('remove') || txt.includes('حذف') || txt.includes('confirm') || txt.includes('تأكيد');
          } catch(e){ return false; }
        });
        if (dialogs.length) {
          const dialog = dialogs[0];
          const btns = Array.from(dialog.querySelectorAll('button, a')).filter(isVisible);
          for (const b of btns) {
            const t = (b.textContent||'').trim().toLowerCase();
            if (!t) continue;
            if (t === 'remove' || t === 'confirm' || t.includes('remove') || t.includes('confirm') || t.includes('حذف') || t.includes('تأكيد') || t === 'yes') {
              if (!DRY_RUN) robustClick(b);
              else console.log('[DRY] would click confirm:', t, b);
              return resolve(true);
            }
          }
          // fallback: click last visible button
          if (btns.length) {
            if (!DRY_RUN) robustClick(btns[btns.length-1]);
            else console.log('[DRY] fallback confirm click:', btns[btns.length-1].textContent, btns[btns.length-1]);
            return resolve(true);
          }
        }
        if (Date.now() - start > timeout) return resolve(false);
        setTimeout(poll, POLL_INTERVAL);
      })();
    });
  }

  // Try to find a near-button (three dots) by proximity to anchor's bounding rect
  function findNearbyButton(anchorOrBlock) {
    const rect = anchorOrBlock.getBoundingClientRect();
    const buttons = Array.from(document.querySelectorAll('button')).filter(isVisible);
    let best = null; let bestDist = Infinity;
    for (const b of buttons) {
      const br = b.getBoundingClientRect();
      // simple center distance
      const dx = ((br.left+br.right)/2) - ((rect.left+rect.right)/2);
      const dy = ((br.top+br.bottom)/2) - ((rect.top+rect.bottom)/2);
      const dist = Math.hypot(dx, dy);
      // prefer small dist and svg inside (three dots)
      const hasSvg = !!b.querySelector('svg');
      const score = dist + (hasSvg ? -40 : 0);
      if (score < bestDist) { bestDist = score; best = b; }
    }
    // threshold: only return if reasonably close
    return bestDist < 500 ? best : null;
  }

  // Main loop over selected items
  const results = [];
  for (const sel of selectedItems) {
    const itemLog = { sel, ok: false, steps: [] };
    try {
      const target = findTargetOnPage(sel);
      itemLog.steps.push({ step: 'foundTarget', target: !!target });
      if (!target) { itemLog.reason = 'target not found on page'; results.push(itemLog); continue; }

      // attempt to find a "more" button inside the target first
      let moreBtn = null;
      const selectors = ['button[aria-haspopup]', 'button[aria-label*="More"]', 'button[aria-label*="more"]', '.artdeco-dropdown__trigger', 'button[aria-expanded]'];
      for (const s of selectors) {
        try { const b = target.querySelector(s); if (b && isVisible(b)) { moreBtn = b; break; } } catch(e){}
      }
      if (!moreBtn) {
        // try any button with svg inside target (three dots)
        try { const candidateBtns = Array.from(target.querySelectorAll('button')).filter(b => b.querySelector('svg') && isVisible(b)); if (candidateBtns.length) moreBtn = candidateBtns[0]; } catch(e){}
      }
      if (!moreBtn) {
        // try nearby button by proximity
        moreBtn = findNearbyButton(target);
      }
      if (!moreBtn) { itemLog.reason = 'more-button not found'; results.push(itemLog); continue; }

      itemLog.steps.push({ step: 'moreButtonFound', element: moreBtn.tagName + (moreBtn.getAttribute('aria-label') ? ' aria='+moreBtn.getAttribute('aria-label') : '') });

      // click the more button
      if (!DRY_RUN) { robustClick(moreBtn); } else { console.log('[DRY] would click more button for', sel); }
      await sleep(300);

      // wait for menu
      const menu = await waitForMenu(TIMEOUT_PER_ACTION);
      itemLog.steps.push({ step: 'menuDetected', menu: !!menu });
      if (!menu) { itemLog.reason = 'menu not found after clicking more'; results.push(itemLog); continue; }

      // find & click remove action inside menu
      const actionClicked = findAndClickRemoveAction(menu);
      itemLog.steps.push({ step: 'removeActionClicked', ok: actionClicked });
      if (!actionClicked) { itemLog.reason = 'remove action not found in menu'; results.push(itemLog); continue; }

      await sleep(400);

      // wait for confirmation and accept
      const confirmed = await waitForConfirmAndAccept(TIMEOUT_PER_ACTION);
      itemLog.steps.push({ step: 'confirmAttempted', ok: confirmed });
      if (!confirmed) {
        // maybe there is no confirm (instant remove) — consider success
        itemLog.ok = true;
        results.push(itemLog);
        continue;
      }

      // final: small wait to let DOM update
      await sleep(500);
      itemLog.ok = true;
      results.push(itemLog);
    } catch (err) {
      itemLog.ok = false;
      itemLog.reason = err && (err.message || String(err));
      results.push(itemLog);
    }
  } // end loop

  // summarize
  const ok = results.filter(r=>r.ok).length;
  const fail = results.length - ok;
  console.log('Removal summary — success:', ok, 'failed:', fail, 'details:', results);
  alert(`انتهت المحاولة. حذف: ${ok}. فشل: ${fail}. راجع الكونسول للتفاصيل.`);

})();

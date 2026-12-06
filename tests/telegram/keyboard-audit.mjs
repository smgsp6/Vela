import assert from 'node:assert/strict';

const editable = [
  'textarea',
  'input:not([type])',
  'input:is([type="text"],[type="search"],[type="email"],[type="password"],[type="number"],[type="url"],[type="tel"])',
  '[contenteditable="true"]',
].map((selector) => selector + ':visible:not([readonly],:disabled,[aria-hidden="true"])').join(',');

export async function auditKeyboardFields(scope, label) {
  await scope.evaluate(async (surface) => {
    await document.fonts.ready;
    await Promise.allSettled(surface.getAnimations({ subtree: true })
      .filter((animation) => Number.isFinite(animation.effect?.getComputedTiming().endTime))
      .map((animation) => animation.finished));
  });
  const fields = await scope.locator(editable).all();
  for (const [index, field] of fields.entries()) {
    const name = `${label} field ${index + 1}`;
    const snapshot = await field.evaluate(async (element) => {
      element.scrollIntoView({ block: 'center', inline: 'nearest' });
      await new Promise(requestAnimationFrame);
      const scroll = element.closest('.vela-mobile-panel-scroll, .vela-inbound-settings-scroll, .vela-mobile-editor-scroll, .content-area, .ant-modal-body, .ant-drawer-body');
      return {
        top: scroll?.scrollTop ?? 0,
        keepScroll: Boolean(element.closest('.vela-keyboard-stable-editor')),
        brand: document.querySelector('.vela-brand-header[data-panel]')?.getBoundingClientRect().top ?? null,
      };
    });
    await field.tap();
    const frames = await field.evaluate(async (element) => {
      const read = () => {
        const field = element.getBoundingClientRect();
        const scroll = element.closest('.vela-mobile-panel-scroll, .vela-inbound-settings-scroll, .vela-mobile-editor-scroll, .content-area, .ant-modal-body, .ant-drawer-body');
        const bounds = scroll?.getBoundingClientRect();
        const viewport = window.visualViewport;
        const top = Math.max(bounds?.top ?? 0, viewport.offsetTop);
        const bottom = Math.min(bounds?.bottom ?? Infinity, viewport.offsetTop + viewport.height);
        return {
          focused: document.activeElement === element || element.contains(document.activeElement),
          control: element.id || element.getAttribute('placeholder') || element.tagName,
          active: document.activeElement?.id || document.activeElement?.tagName,
          size: parseFloat(getComputedStyle(element).fontSize),
          top: scroll?.scrollTop ?? 0,
          maxScroll: scroll ? scroll.scrollHeight - scroll.clientHeight : 0,
          brand: document.querySelector('.vela-brand-header[data-panel]')?.getBoundingClientRect().top ?? null,
          fieldTop: field.top,
          visible: field.top >= top - 1 && Math.min(field.bottom, field.top + 40) <= bottom + 1,
          keyboard: document.documentElement.hasAttribute('data-vela-keyboard'),
        };
      };
      const frame = () => new Promise(requestAnimationFrame);
      const focused = read();
      window.setPreviewViewport(445, 12);
      await frame();
      const opened = read();
      window.setPreviewViewport(425, 32);
      await frame();
      const changed = read();
      document.activeElement?.blur();
      window.setPreviewViewport(844);
      await frame();
      return { focused, opened, changed, closed: read() };
    });
    assert.ok(Math.abs(frames.focused.top - snapshot.top) <= 1,
      `${name} before the keyboard resize: ${snapshot.top} to ${frames.focused.top}`);
    assert.equal(frames.opened.focused, true, `${name} ${frames.opened.control} focused ${frames.opened.active}`);
    assert.equal(frames.opened.keyboard, true, name);
    assert.ok(frames.opened.size >= 16, name);
    assert.equal(frames.opened.visible, true, `${name} on the first keyboard frame`);
    assert.equal(frames.changed.keyboard, true, name);
    assert.ok(Math.abs(frames.changed.top - frames.opened.top) <= 1, name);
    assert.ok(Math.abs(frames.changed.fieldTop - frames.opened.fieldTop) <= 1, name);
    assert.equal(frames.closed.keyboard, false, name);
    const expectedTop = snapshot.keepScroll ? Math.min(frames.changed.top, frames.closed.maxScroll) : snapshot.top;
    assert.ok(Math.abs(frames.closed.top - expectedTop) <= 1, name);
    if (snapshot.brand !== null) {
      for (const state of Object.values(frames)) {
        assert.ok(Math.abs(state.brand - snapshot.brand) <= 1, name);
      }
    }
  }
  console.log('Keyboard', label, fields.length, 'visible fields');
  return fields.length;
}

export async function auditKeyboardTabs(scope, label, captureTab) {
  const tabs = await scope.getByRole('tablist').first().getByRole('tab').all();
  if (!tabs.length) return auditKeyboardFields(scope, label);
  for (const [index, tab] of tabs.entries()) {
    const title = (await tab.innerText()).trim();
    await tab.tap();
    await auditKeyboardFields(scope, label + '/' + title);
    await captureTab?.(index + 1, title);
  }
}

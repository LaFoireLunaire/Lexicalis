// Keep the entry near the visible top while the mobile keyboard opens.
// No scroll listener: the player can still scroll freely after focusing.
export function setupMobileInput(input) {
  const spacer = document.createElement('div');
  spacer.id = 'mobile-input-spacer';
  spacer.hidden = true;
  spacer.setAttribute('aria-hidden', 'true');
  spacer.style.overflowAnchor = 'none';
  document.body.append(spacer);
  let frame = 0;
  let settleTimer;
  let blurTimer;
  const focused = () => document.activeElement === input && matchMedia('(pointer: coarse)').matches;

  function align() {
    frame = 0;
    if (!focused() || (window.visualViewport?.scale ?? 1) !== 1) return;
    const top = Math.max(0, scrollY + input.getBoundingClientRect().top -
      (window.visualViewport?.offsetTop || 0) - 12);
    // Short pages otherwise stop scrolling before the field reaches the top.
    const contentHeight = document.body.scrollHeight - spacer.getBoundingClientRect().height;
    spacer.hidden = false;
    spacer.style.height = `${Math.max(0, Math.ceil(top + document.documentElement.clientHeight - contentHeight))}px`;
    window.scrollTo({ top, left: scrollX, behavior: 'instant' });
  }
  function schedule() {
    if (!focused()) return;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(align);
  }
  function focus() {
    clearTimeout(blurTimer);
    clearTimeout(settleTimer);
    schedule();
    // Chrome may reveal the caret after the initial focus event. Resize events
    // cover keyboard animation; this also handles fullscreen cross-site frames.
    settleTimer = setTimeout(schedule, 350);
  }
  input.addEventListener('focus', focus);
  input.addEventListener('click', focus);
  input.addEventListener('blur', () => {
    clearTimeout(settleTimer);
    cancelAnimationFrame(frame);
    // Let a tap on Proposer finish before removing space below the page.
    blurTimer = setTimeout(() => {
      if (document.activeElement !== input) {
        spacer.hidden = true;
        spacer.style.height = '0px';
      }
    }, 350);
  });
  window.addEventListener('resize', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
}

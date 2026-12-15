// Load before the stylesheets so the first frame respects the saved preference.
(() => {
  const key = 'labbily.appearance';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const root = document.documentElement;
  function saved() {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function apply(choice) {
    root.dataset.theme = ['light', 'dark'].includes(choice) ? choice : system.matches ? 'dark' : 'light';
    document.querySelectorAll('[data-theme-toggle]').forEach(button => {
      button.setAttribute('aria-pressed', String(root.dataset.theme === 'dark'));
    });
  }
  apply(saved());
  // A blocked bootstrap script cannot mount the application's retry boundary.
  const startup=setTimeout(()=>{
    const boot=document.querySelector('.boot-loading');
    if(!boot)return;
    const retry=document.createElement('button');
    retry.type='button';
    retry.textContent=root.lang==='ar'?'إعادة المحاولة':'Retry';
    retry.onclick=()=>location.reload();
    boot.replaceChildren(retry);
    boot.removeAttribute('role');
  },35000);
  window.addEventListener('labbily:started',()=>clearTimeout(startup),{once:true});
  // R11: the account menu offers light, dark or the device setting ("system" clears the saved choice).
  window.labbilyAppearance = {
    choice: () => ['light', 'dark'].includes(saved()) ? saved() : 'system',
    set(choice) {
      try { if (choice === 'system') localStorage.removeItem(key); else localStorage.setItem(key, choice); } catch { /* This page only. */ }
      apply(choice);
    }
  };
  system.addEventListener('change', () => { if (!saved()) apply(null); });
  addEventListener('storage', event => { if (event.key === key || event.key === null) apply(saved()); });
  document.addEventListener('click', event => {
    if (!event.target.closest('[data-theme-toggle]')) return;
    const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem(key, next); } catch { /* Use this preference for this page. */ }
    apply(next);
  });
})();

function themeControl() {
  const label = sv('الوضع الداكن', 'Dark mode');
  return `<button type="button" class="theme-control" data-theme-toggle aria-label="${label}" title="${label}" aria-pressed="${document.documentElement.dataset.theme === 'dark'}">
    ${icon('moon')}${icon('sun')}</button>`;
}

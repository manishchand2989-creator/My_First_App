'use strict';

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let navigationAnimation;

function tintCurrentView() {
  document.documentElement.dataset.view = currentView();
}

window.addEventListener('hashchange', () => {
  tintCurrentView();
  navigationAnimation?.cancel();
  if (reducedMotion.matches) return;
  const panel = workspaceView.hidden ? document.querySelector('#journal') : workspaceView;
  navigationAnimation = panel.animate(
    [{opacity: 0.62, transform: 'translateY(7px)'}, {opacity: 1, transform: 'translateY(0)'}],
    {duration: 240, easing: 'cubic-bezier(.21,.7,.25,1)'},
  );
});
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) navigationAnimation?.cancel();
});
tintCurrentView();

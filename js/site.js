// Everything on the page that isn't the 3D walk.
// If the 3D walk can't run, show its captions as ordinary, clickable blocks.
function noWalk() {
  const walk = document.getElementById('walk');
  walk.classList.add('no-webgl');
  walk.querySelectorAll('[inert]').forEach(el => { el.inert = false; });
}

(() => {
  // header goes solid once you're through the door, where white text would vanish
  const header = document.querySelector('.top');
  const sheet = document.querySelector('.sheet');
  const receipt = document.querySelector('.receipt');
  const walk = document.getElementById('walk');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let queued = false;
  function onScroll() {
    queued = false;
    const indoors = scrollY > (walk.offsetHeight - innerHeight) * 0.1;
    header.classList.toggle('solid', indoors || sheet.getBoundingClientRect().top < 70);
    // the receipt feeds out as it comes up the screen, and stays printed
    if (!calm.matches) {
      const r = receipt.getBoundingClientRect();
      const done = Math.min(1, Math.max(0.12, (innerHeight - r.top) / (innerHeight * 0.75)));
      printed = Math.max(printed, done);
      receipt.style.setProperty('--print', printed.toFixed(3));
    }
  }
  let printed = 0;
  const request = () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  onScroll();

  // open or closed, always in Bangalore time
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const day = now.getDay();
  const hour = now.getHours() + now.getMinutes() / 60;
  const open = day !== 0 && hour >= 8.5 && hour < 20.5;
  let status = 'Open now, till 8:30 pm';
  if (!open) {
    if (day !== 0 && hour < 8.5) status = 'Closed. Opens at 8:30 am today';
    else if (day === 6 || day === 0) status = 'Closed. Back Monday, 8:30 am';
    else status = 'Closed. Opens tomorrow at 8:30 am';
  }
  document.querySelectorAll('[data-status]').forEach(el => {
    el.textContent = status;
    el.classList.toggle('is-open', open);
  });

  // bill estimator
  const job = document.getElementById('job');
  const qty = document.getElementById('qty');
  const total = document.querySelector('.total output');
  const send = document.getElementById('send');

  function add() {
    const n = Math.min(5000, Math.max(0, parseInt(qty.value, 10) || 0));
    const sum = n * Number(job.selectedOptions[0].value);
    total.textContent = '₹' + sum.toLocaleString('en-IN');
    const msg = `Hello Grace Stationery, I need ${n} x ${job.selectedOptions[0].text}. Your list price comes to Rs ${sum}.`;
    send.href = 'https://wa.me/919180108806?text=' + encodeURIComponent(msg);
  }
  job.addEventListener('change', add);
  qty.addEventListener('input', add);
  document.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
    qty.value = Math.min(5000, Math.max(1, (parseInt(qty.value, 10) || 0) + Number(b.dataset.step)));
    add();
  }));
  add();

  // mobile menu closes on a pick, an outside tap or Escape
  const menu = document.querySelector('.menu');
  document.addEventListener('click', e => {
    if (menu.open && (e.target.closest('.menu a') || !menu.contains(e.target))) menu.open = false;
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary').focus();
    }
  });

  document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => {
    const old = b.textContent;
    navigator.clipboard?.writeText(b.dataset.copy).then// If the 3D walk can't run, show its captions as ordinary, clickable blocks.
function noWalk() {
  const walk = document.getElementById('walk');
  walk.classList.add('no-webgl');
  walk.querySelectorAll('[inert]').forEach(el => { el.inert = false; });
}

(() => {
      b.textContent = 'copied';
      setTimeout(() => { b.textContent = old; }, 2000);
    });
  }));
})();

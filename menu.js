// Main menu: choose 2 to 5 bots and set each one's difficulty. The setup is remembered.
const NAMES = ['Ada', 'Bert', 'Cleo', 'Dev', 'Edie'];
let bots = NAMES.slice(0, 3).map(name => ({ name, level: 'Medium' }));
try {
  const saved = JSON.parse(localStorage.getItem('dutch-bots'));
  if (saved?.length >= 2 && saved.length <= 5 && saved.every(b => NAMES.includes(b.name) && LEVELS[b.level])) bots = saved;
} catch {}

function drawMenu() {
  $('seats').innerHTML = '';
  bots.forEach((bot, i) => {
    const row = document.createElement('div'); row.className = 'seat';
    row.innerHTML = `<b>${bot.name}</b><select aria-label="${bot.name} difficulty">${Object.keys(LEVELS).map(l => `<option>${l}</option>`).join('')}</select><button class="red">Remove</button>`;
    const sel = row.querySelector('select'), del = row.querySelector('button');
    sel.value = bot.level; sel.onchange = () => bot.level = sel.value;
    del.disabled = bots.length <= 2; del.onclick = () => { bots.splice(i, 1); drawMenu(); };
    $('seats').append(row);
  });
  $('add').disabled = bots.length >= 5;
}
$('add').onclick = () => {
  bots.push({ name: NAMES.find(n => !bots.some(b => b.name === n)), level: 'Medium' }); drawMenu();
};
$('go').onclick = () => {
  try { localStorage.setItem('dutch-bots', JSON.stringify(bots)); } catch {}
  $('start').remove(); play(bots);
};
drawMenu();

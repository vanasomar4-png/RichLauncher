const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
document.querySelectorAll('.content-types .segmented button')[1].click(); // Mods
await sleep(4500);
const row = [...document.querySelectorAll('.content-view:not([hidden]) .mod-row')].find((entry) => entry.querySelector('.mod-row__name')?.textContent.toLowerCase().includes('sodium')) ?? document.querySelector('.content-view:not([hidden]) .mod-row');
row.querySelector('.btn--ghost').click();
await sleep(4500);

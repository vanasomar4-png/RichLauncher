const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
// 1. open Mods and resources -> Builds, open the form, make a vanilla build of an installed version
document.querySelectorAll('.content-types .segmented button')[0].click();
await sleep(800);
document.querySelector('.content-view:not([hidden]) .page-header .btn--primary').click();
await sleep(500);
const form = document.querySelector('.content-view:not([hidden]) .settings-card');
form.querySelector('input').value = 'Тест сборка';
form.querySelectorAll('.segmented button')[0].click(); // Vanilla
await sleep(800);
const select = form.querySelector('select');
const option = [...select.options].find((entry) => entry.value === '26.3') ?? select.options[0];
select.value = option.value;
form.querySelectorAll('.btn--primary')[0].click();
await sleep(9000);

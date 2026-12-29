import { readFile, writeFile } from 'node:fs/promises';

const moduleUrl = new URL('../../node_modules/@coreui/angular-pro/fesm2022/coreui-angular-pro.mjs', import.meta.url);
const source = await readFile(moduleUrl, 'utf8');
const original = 'if (isValidDate(state[key]) && entry ? entry.getTime() === state[key]?.getTime() : false) {';
const corrected =
  'if (entry instanceof Date && state[key] instanceof Date && entry.getTime() === state[key].getTime()) {';

// CalendarService also receives numbers such as firstDayOfWeek=0 and weekdayFormat=3.
// Only actual Date objects can be compared using getTime(). Keep the patch idempotent.
if (source.includes(original)) {
  await writeFile(moduleUrl, source.replace(original, corrected));
  console.info('Correção do calendário CoreUI aplicada.');
} else if (!source.includes(corrected)) {
  throw new Error('O calendário CoreUI mudou. Revise a correção de CalendarService antes de atualizar a dependência.');
}

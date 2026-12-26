export type StepKind = 'step' | 'goal' | 'testing'

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
const todo = (text = '', done = false) => `<li data-type="taskItem" data-checked="${done}"><p>${escape(text)}</p></li>`
export const stepHtml = (title = '', items: [string, boolean?][] = [['']], kind: StepKind = 'step') =>
  `<section data-step="${kind}"><h2 data-step-title="">${escape(title)}</h2><ul data-type="taskList">${items.map(([t, d]) => todo(t, d)).join('')}</ul></section>`
export const goalHtml = (points: string[] = [''], pictures: string[] = []) =>
  `<section data-step="goal"><h2 data-step-title="">End goal</h2><ul>${points.map((p) => `<li><p>${escape(p)}</p></li>`).join('')}</ul><div data-pictures="${escape(pictures.join(' '))}"></div></section>`

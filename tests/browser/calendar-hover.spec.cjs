const {test,expect}=require('./fixture.cjs');

// R08 owner directive: in the week calendar the add-task control appears only over empty parts of an hour, never over
// a task card; a card takes the click (opens the task) and an empty slot creates a task at that hour.
async function login(page){
  await page.goto('/login?lang=en');
  await page.locator('[name=email]').fill('meta@example.test');
  await page.locator('[name=password]').fill('service-test-password');
  await page.locator('#login-form button').click();
  await page.waitForURL('**/app');
}
const opacity=loc=>loc.evaluate(el=>getComputedStyle(el).opacity);
const topAt=(page,x,y)=>page.evaluate(([x,y])=>{const el=document.elementFromPoint(x,y);return el?.closest('.cal-job')?'card':el?.closest('.slot-add')?'slot':el?.className||el?.tagName},[x,y]);

test('the add-task control shows over empty slots only and task cards keep the click',async({page})=>{
  await page.setViewportSize({width:1440,height:900});
  await page.emulateMedia({reducedMotion:'reduce'});
  await login(page);
  await page.goto('/app/tasks?lang=en');
  await expect(page.locator('.cal-grid.week .cal-cell')).toHaveCount(168);
  // A task at the default time (today 09:00) in the visible week.
  await page.locator('#add-task').click();
  let dialog=page.locator('dialog.v3-drawer[open]');
  await dialog.locator('[name=title]').fill('Hover priority check');
  const due=await dialog.locator('[name=due_at]').inputValue();
  await dialog.locator('[type=submit]').click();
  await expect(dialog).toHaveCount(0);

  const card=page.locator('.cal-grid.week .cal-job').filter({hasText:'Hover priority check'});
  await card.scrollIntoViewIfNeeded();
  const cell=card.locator('xpath=ancestor::div[contains(@class,"cal-cell")][1]');
  const add=cell.locator('.slot-add');
  const next=page.locator('.cal-grid.week .slot-add[data-slot="'+due.slice(0,11)+'10:00"]');
  const c=await card.boundingBox(),e=await cell.boundingBox(),n=await next.boundingBox();

  // Over the card: the card is the top element and the add control stays hidden.
  await page.mouse.move(c.x+c.width/2,c.y+c.height/2);
  expect(await topAt(page,c.x+c.width/2,c.y+c.height/2)).toBe('card');
  expect(await opacity(add)).toBe('0');
  // Into the empty hour below: the control appears there only.
  await page.mouse.move(n.x+n.width/2,n.y+n.height/2,{steps:4});
  expect(await topAt(page,n.x+n.width/2,n.y+n.height/2)).toBe('slot');
  expect(await opacity(next)).toBe('1');
  expect(await opacity(add)).toBe('0');
  // The empty strip of the card's own hour (under the card) shows its control; back on the card it hides again.
  if (e.y+e.height-(c.y+c.height)>6) {
    const y=e.y+e.height-3;
    await page.mouse.move(c.x+c.width/2,y);
    expect(await topAt(page,c.x+c.width/2,y)).toBe('slot');
    expect(await opacity(add)).toBe('1');
  }
  await page.mouse.move(c.x+c.width/2,c.y+c.height/2,{steps:4});
  expect(await opacity(add)).toBe('0');

  // The card takes the click: it opens that task, not a new one.
  await page.mouse.click(c.x+c.width/2,c.y+c.height/2);
  dialog=page.locator('dialog.v3-drawer[open]');
  await expect(dialog.locator('[name=title]')).toHaveValue('Hover priority check');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // An empty slot creates a task at its hour.
  await page.mouse.click(n.x+n.width/2,n.y+n.height/2);
  await expect(dialog.locator('[name=title]')).toHaveValue('');
  await expect(dialog.locator('[name=due_at]')).toHaveValue(due.slice(0,11)+'10:00');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // Keyboard: the control is reachable and visible on focus.
  // Keyboard: Tab reaches the control and shows it.
  await page.mouse.move(0,0);
  // Reach it with Tab from the button just before it in the grid, as a keyboard user does.
  await add.evaluate(el=>{const all=[...document.querySelectorAll('.cal-grid button')];all[all.indexOf(el)-1].focus()});
  await page.keyboard.press('Tab');
  await expect(add).toBeFocused();
  expect(await add.evaluate(el=>el.matches(':focus-visible'))).toBe(true);
  await expect.poll(()=>opacity(add)).toBe('1');
});

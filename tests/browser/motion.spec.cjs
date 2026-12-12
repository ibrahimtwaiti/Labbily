const {test, expect} = require('./fixture.cjs');

async function capacity(page, cores = 8) {
  await page.addInitScript(cores => {
    Object.defineProperty(navigator, 'hardwareConcurrency', {get:() => cores});
    Object.defineProperty(navigator, 'deviceMemory', {get:() => 8});
  }, cores);
}

// Instrument browser calls in the test realm only. The measured dispatch time excludes GPU completion.
test('hero draws locally with bounded work and releases WebGL on removal', async ({page, browserName}, info) => {
  test.skip(browserName !== 'chromium', 'Chromium GPU lifecycle and draw sampling');
  await capacity(page);
  await page.addInitScript(() => {
    const log = window.flowLog = {times:[], costs:[], released:[], count:0};
    const proto = WebGLRenderingContext.prototype;
    const draw = proto.drawArrays;
    proto.drawArrays = function (mode, start, count) {
      const t = performance.now();
      const result = draw.call(this, mode, start, count);
      log.times.push(t);
      log.costs.push(performance.now() - t);
      log.count = count;
      return result;
    };
    for (const name of ['deleteProgram','deleteShader','deleteBuffer']) {
      const method = proto[name];
      proto[name] = function (resource) {
        log.released.push(name);
        return method.call(this, resource);
      };
    }
  });
  await page.goto('/?lang=en');
  const hero = page.locator('[data-motion-hero]');
  const draws = () => page.evaluate(() => flowLog.times.length);
  await expect.poll(draws).toBeGreaterThan(2);
  const requests = [];
  page.on('request', req => {
    if (['fetch','xhr','websocket','eventsource'].includes(req.resourceType())) requests.push(req.url());
  });
  const canvas = hero.locator('canvas');
  const [width,height] = await canvas.evaluate(el => [el.width,el.height]);
  expect(width).toBeLessThanOrEqual(1200);
  expect(height).toBeLessThanOrEqual(700);
  await hero.locator('[data-example="1"]').focus();
  await page.keyboard.press('Enter');
  await expect(hero.locator('[data-thread="1"]')).toBeVisible();
  await expect(hero.locator('[data-thread="1"] p').first()).toHaveCSS('animation-name','motion-message');
  const pause = async () => {
    await expect(hero).toHaveAttribute('data-motion-state','paused');
    const before = await draws();
    await page.waitForTimeout(180);
    expect(await draws()).toBe(before);
  };
  await page.evaluate(() => window.scrollTo({top:document.body.scrollHeight,behavior:'instant'}));
  await pause();
  await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
  await expect(hero).toHaveAttribute('data-motion-state','active');
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{configurable:true,get:() => true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await pause();
  const hiddenDraws = await draws();
  await page.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(draws).toBeGreaterThan(hiddenDraws);
  const rect = await hero.boundingBox();
  await page.mouse.move(rect.x+rect.width*.76,rect.y+rect.height*.34);
  await expect.poll(() => hero.evaluate(el => parseFloat(el.style.getPropertyValue('--motion-x')))).toBeGreaterThan(70);
  await page.evaluate(() => window.scrollBy({top:120,behavior:'instant'}));
  await expect.poll(() => hero.evaluate(el => parseFloat(el.style.getPropertyValue('--motion-depth')))).toBeGreaterThan(0);
  await page.waitForTimeout(4200);
  const settled = await draws();
  await page.waitForTimeout(200);
  expect(await draws()).toBe(settled);
  const stats = await page.evaluate(() => {
    const {times,costs,count} = flowLog;
    const gaps = times.slice(1).map((time,i) => time-times[i]).filter(n => n < 150);
    const p95 = list => list.sort((a,b) => a-b)[Math.floor(list.length*.95)];
    return {draws:times.length, particles:count, drawDispatchP95ms:p95(costs), drawIntervalP95ms:p95(gaps)};
  });
  await info.attach('flow-sample',{body:JSON.stringify({...stats,width,height}),contentType:'application/json'});
  expect(stats.particles).toBe(112);
  expect(stats.draws).toBeLessThan(180);
  await hero.evaluate(el => el.remove());
  await expect.poll(() => page.evaluate(() => flowLog.released.slice().sort())).toEqual(['deleteBuffer','deleteProgram','deleteShader','deleteShader']);
  expect(requests).toEqual([]);
});

for (const mode of ['reduced','low-capacity','save-data','no-webgl','link-failure']) {
  test('static hero and operable demo with ' + mode, async ({page}) => {
    await capacity(page, mode === 'low-capacity' ? 2 : 8);
    if (mode === 'save-data') await page.addInitScript(() => {
      const connection = new EventTarget();
      connection.saveData = true;
      Object.defineProperty(navigator,'connection',{get:() => connection});
    });
    if (mode === 'reduced') await page.emulateMedia({reducedMotion:'reduce'});
    if (mode === 'no-webgl' || mode === 'link-failure') {
      await page.addInitScript(mode => {
        window.attempts = 0;
        const context = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function(type,...args) {
          if (type === 'webgl') {
            window.attempts++;
            if (mode === 'no-webgl') return null;
          }
          const gl = context.call(this,type,...args);
          if (type === 'webgl' && gl) gl.getProgramParameter = () => false;
          return gl;
        };
      }, mode);
    }
    await page.goto('/?lang=ar');
    const hero = page.locator('[data-motion-hero]');
    if (mode === 'no-webgl' || mode === 'link-failure') await expect.poll(() => page.evaluate(() => window.attempts)).toBe(1);
    else {
      await expect(hero).toHaveAttribute('data-motion-state','static');
      await expect(page.locator('script[src*="/marketing-flow."]')).toHaveCount(0);
    }
    await expect(hero.locator('canvas')).toHaveCount(0);
    await expect(hero.locator('a[href="/request"]')).toBeVisible();
    await hero.locator('[data-example="1"]').click();
    await expect(hero.locator('[data-thread="1"]')).toBeVisible();
    const counter = page.locator('[data-motion-counter]').first();
    await counter.scrollIntoViewIfNeeded();
    await expect.poll(() => counter.evaluate(el => el.textContent === new Intl.NumberFormat('ar').format(+el.dataset.motionCounter))).toBe(true);
  });
}

test('motion preference changes live and empty artwork needs no network request', async ({page}) => {
  await capacity(page);
  const artwork = [];
  page.on('request', req => { if (/digital\/light\/empty\.svg/.test(req.url())) artwork.push(req.url()); });
  await page.goto('/__test__/components?lang=en');
  await expect(page.locator('.empty h3')).toHaveText('No results');
  // The state scene is inline SVG painted from theme tokens, so it cannot fail to load and is hidden from assistive technology.
  await expect(page.locator('.empty svg.state-art')).toBeVisible();
  await expect(page.locator('.empty svg.state-art')).toHaveAttribute('aria-hidden','true');
  await expect(page.locator('.empty img')).toHaveCount(0);
  expect(artwork).toEqual([]);
  await page.locator('#retry-example').click();
  await expect(page.locator('#toast')).toBeVisible();
  const loading = page.locator('#gallery-loading [role=status]');
  await loading.scrollIntoViewIfNeeded();
  await expect(loading).toHaveAttribute('data-motion-state','active');
  await expect.poll(() => loading.evaluate(el => getComputedStyle(el,'::before').animationName)).toBe('motion-loading');
  await page.locator('#open-form').click();
  await expect(page.locator('#dialog')).toHaveCSS('animation-duration','0.2s');
  await page.keyboard.press('Escape');
  await page.emulateMedia({reducedMotion:'reduce'});
  // A motion element mounted before the next rendering step reads the preference; that read must not swallow the change event.
  await page.evaluate(() => { const extra = document.createElement('p'); extra.className = 'loading-inline'; extra.id = 'motion-race'; document.body.append(extra); });
  await expect(loading).toHaveAttribute('data-motion-state','static');
  await page.evaluate(() => document.getElementById('motion-race').remove());
  await expect.poll(() => loading.evaluate(el => getComputedStyle(el,'::before').animationName)).toBe('none');
  await page.locator('#open-form').click();
  await expect(page.locator('#dialog')).toHaveCSS('animation-name','none');
  await page.keyboard.press('Escape');
  await expect(page.locator('#open-form')).toBeFocused();
});

test('deferred shader load cannot mount onto a removed hero', async ({page}) => {
  await capacity(page);
  let resume, intercepted;
  const waiting = new Promise(resolve => { resume = resolve; });
  const requested = new Promise(resolve => { intercepted = resolve; });
  await page.route('**/marketing-flow.*.js', async route => {
    intercepted();
    await waiting;
    await route.continue();
  });
  await page.goto('/?lang=en', {waitUntil:'domcontentloaded'});
  await requested;
  await page.locator('[data-motion-hero]').evaluate(el => el.remove());
  resume();
  await page.waitForFunction(() => !!window.LabbilyFlow);
  await expect(page.locator('canvas.motion-field')).toHaveCount(0);
});

test('changing motion preference releases the live GPU and context loss keeps the hero usable', async ({page,browserName}) => {
  test.skip(browserName !== 'chromium', 'WebGL context loss on Chromium');
  await capacity(page);
  await page.goto('/?lang=en');
  const hero = page.locator('[data-motion-hero]');
  const canvas = hero.locator('canvas');
  await expect(canvas).toHaveCount(1);
  const old = await canvas.evaluateHandle(el => el.getContext('webgl'));
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(canvas).toHaveCount(0);
  expect(await old.evaluate(gl => gl.isContextLost())).toBe(true);
  await old.dispose();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(canvas).toHaveCount(1);
  await canvas.evaluate(el => el.getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
  await expect(canvas).toHaveCount(0);
  await hero.locator('[data-example="1"]').click();
  await expect(hero.locator('[data-thread="1"]')).toBeVisible();
});

test('bento diagrams and button press use local motion tokens', async ({page,browserName}) => {
  await capacity(page);
  await page.goto('/?lang=en');
  const tile = page.locator('[data-motion-bento]').first();
  await tile.scrollIntoViewIfNeeded();
  await expect(tile).toHaveAttribute('data-motion-state','active');
  await expect(tile.locator('[data-motion-diagram]')).toHaveAttribute('aria-hidden','true');
  if (browserName === 'chromium') {
    const box = await tile.boundingBox();
    await page.mouse.move(box.x+box.width*.82,box.y+box.height*.60);
    await expect.poll(() => tile.evaluate(el => parseFloat(el.style.getPropertyValue('--motion-x')))).toBeGreaterThan(75);
    await expect(tile.locator('[data-motion-diagram]')).not.toHaveCSS('transform','none');
    const button = page.locator('[data-example="0"]');
    await button.scrollIntoViewIfNeeded();
    await button.hover();
    await page.mouse.down();
    await expect(button).toHaveCSS('transition-duration','0.15s');
    await page.mouse.up();
  }
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(tile.locator('[data-motion-diagram]')).toHaveCSS('transform','none');
});

test('sustained slow frames retire the particle layer', async ({page,browserName}) => {
  test.skip(browserName !== 'chromium', 'WebGL frame budget on Chromium');
  await capacity(page);
  await page.addInitScript(() => {
    const original = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = callback => {
      if (callback.name !== 'paint') return original(callback);
      return original(() => setTimeout(() => callback(performance.now()),105));
    };
  });
  await page.goto('/?lang=en');
  const hero = page.locator('[data-motion-hero]');
  await expect(hero.locator('canvas')).toHaveCount(1);
  await expect(hero.locator('canvas')).toHaveCount(0);
  await expect(hero.locator('.hero-secondary')).toBeVisible();
});

test('declarative entrances support explicit teardown and remount', async ({page}) => {
  await capacity(page);
  await page.goto('/__test__/components?lang=en');
  await page.locator('#main').evaluate(main => {
    main.insertAdjacentHTML('afterbegin','<p id="entrance" data-motion-enter="scale">Sample</p>');
    LabbilyMotion.scan(main);
    LabbilyMotion.mount(main.firstElementChild);
  });
  const entrance = page.locator('#entrance');
  await expect(entrance).toHaveCSS('animation-name','motion-scale');
  await entrance.evaluate(el => LabbilyMotion.destroy(el));
  await expect(entrance).toHaveCSS('animation-name','none');
  await entrance.evaluate(el => {
    el.dataset.motionEnter = 'fade';
    LabbilyMotion.mount(el);
  });
  await expect(entrance).toHaveCSS('animation-name','motion-fade');
});

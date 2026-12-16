import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Trusted host acceptance contract for the demo page. Model output cannot replace this script.
export async function checkDemoPage({ url, evidenceDirectory, signal }) {
  const browser = await chromium.launch({ headless: true });
  const abort = () => { void browser.close(); }; signal.addEventListener('abort', abort, { once: true });
  const checks = [];
  const check = async (name, action) => {
    try { await action(); checks.push({ name, required: true, status: 'passed', detail: '真实 Chromium 行为检查通过。' }); }
    catch (error) { checks.push({ name, required: true, status: 'failed', detail: String(error.message).slice(0, 2000) }); }
  };
  try {
    if (signal.aborted) throw new Error('任务已取消');
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(5000);
    // Loading a cold host is separate from the five-second budget for user interactions.
    await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 });
    await page.locator('#root .demo-shell').waitFor({ state: 'visible' });
    await check('页面与组件渲染', async () => {
      if ((await page.locator('h1').innerText()).trim() !== 'Dev Inspector') throw new Error('页面主标题应为 Dev Inspector');
      const cards = page.locator('[data-component="Card"]');
      if (await cards.count() !== 3) throw new Error('组件区块应展示 3 张任务卡片');
      for (const title of ['任务标题 1', '任务标题 2', '任务标题 3']) {
        if (!(await page.locator('.task-grid').innerText()).includes(title)) throw new Error(`缺少卡片 ${title}`);
      }
      await page.locator('[data-component="Form"]').waitFor({ state: 'visible' });
      if (!(await page.locator('.plain-test-zone').innerText()).includes('非组件 DOM 示例')) throw new Error('普通元素测试区缺失');
    });
    await check('按钮与卡片交互', async () => {
      const primary = page.locator('.demo-hero [data-component="Button"]');
      if (await primary.count() !== 1) throw new Error('首屏主按钮应唯一');
      await primary.click();
      if ((await primary.innerText()).trim() !== '已点击') throw new Error('主按钮点击后应显示已点击');
      await primary.click();
      if ((await primary.innerText()).trim() !== '主按钮') throw new Error('再次点击主按钮应恢复原文案');
      const second = page.locator('[data-component="Card"]', { hasText: '任务标题 2' });
      await second.click();
      if (!(await second.getAttribute('class')).includes('is-selected')) throw new Error('点击任务标题 2 卡片应切换为选中态');
      await second.click();
    });
    await check('表单填写与提交', async () => {
      const form = page.locator('[data-component="Form"]');
      await form.getByPlaceholder('请输入任务名称', { exact: true }).fill('示例任务');
      await form.getByPlaceholder('填写补充说明', { exact: true }).fill('补充说明示例');
      const submit = form.getByRole('button', { name: '提交', exact: true });
      await submit.click();
      // DemoButton 按压态优先显示「已点击」，再次点击恢复后才露出提交结果文案。
      if ((await form.getByRole('button', { name: '已点击', exact: true }).count()) !== 1) throw new Error('提交按钮首次点击应显示已点击');
      await form.getByRole('button', { name: '已点击', exact: true }).click();
      if (!(await form.innerText()).includes('已提交')) throw new Error('提交后表单应显示已提交');
      await page.locator('.plain-form-panel').getByPlaceholder('例如：西湖旗舰店', { exact: true }).fill('西湖旗舰店');
      for (const name of ['保存草稿', '生成建议']) {
        if (await page.locator('.plain-form-panel').getByRole('button', { name, exact: true }).count() !== 1) throw new Error(`普通表单缺少 ${name} 按钮`);
      }
    });
    fs.mkdirSync(evidenceDirectory, { recursive: true });
    await page.screenshot({ path: path.join(evidenceDirectory, 'behavior.png') });
    fs.writeFileSync(path.join(evidenceDirectory, 'checks.json'), JSON.stringify(checks, null, 2));
    return checks;
  } finally { signal.removeEventListener('abort', abort); await browser.close(); }
}
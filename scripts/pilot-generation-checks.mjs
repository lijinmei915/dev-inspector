import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Trusted host acceptance contract. Model output cannot replace this script.
export async function checkCustomerPage({ url, evidenceDirectory, signal }) {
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
    await page.locator('#root table tbody tr').first().waitFor({ state: 'visible' });
    await check('客户列表与搜索', async () => {
      const rows = page.locator('table tbody tr');
      if (await rows.count() !== 3) throw new Error('列表首页应展示 3 条合成记录（每页 3 条，共至少 6 条）');
      const name = (await rows.first().locator('td').nth(1).innerText()).trim();
      await page.getByPlaceholder('搜索示例客户', { exact: true }).fill(name);
      if (await rows.count() !== 1) throw new Error('按首条客户名称搜索应只得到 1 条记录');
      await page.getByPlaceholder('搜索示例客户', { exact: true }).fill('');
    });
    await check('分页与全选', async () => {
      const first = await page.locator('table tbody tr').first().innerText();
      await page.getByRole('button', { name: '下一页', exact: true }).click();
      if (first === await page.locator('table tbody tr').first().innerText()) throw new Error('下一页未切换数据');
      await page.getByRole('checkbox', { name: '全选', exact: true }).check();
      if (!/已选\s*3\s*项/.test(await page.locator('#root').innerText())) throw new Error('全选后应显示已选 3 项');
    });
    await check('新增合成客户', async () => {
      const create = page.getByRole('button', { name: /^(新增客户|添加客户|创建客户|新建客户|新建)$/ });
      if (await create.count() !== 1) throw new Error('主操作需唯一，支持文案：新增客户 / 添加客户 / 创建客户 / 新建客户 / 新建');
      await create.click();
      await page.getByPlaceholder('搜索示例客户', { exact: true }).fill('新增示例客户');
      if (await page.locator('table tbody tr').count() !== 1 || !(await page.locator('table tbody').innerText()).includes('新增示例客户')) throw new Error('新增后应可搜索到一条新增示例客户记录');
    });
    fs.mkdirSync(evidenceDirectory, { recursive: true });
    await page.screenshot({ path: path.join(evidenceDirectory, 'behavior.png') });
    fs.writeFileSync(path.join(evidenceDirectory, 'checks.json'), JSON.stringify(checks, null, 2));
    return checks;
  } finally { signal.removeEventListener('abort', abort); await browser.close(); }
}

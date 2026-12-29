const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2] || 'http://127.0.0.1:18085';
const REPO = path.resolve(__dirname, '..');
const OUT = path.join(REPO, 'docs', 'screenshots', 'final-2026-12-29');
const REPORT = path.join(REPO, 'docs', 'final-acceptance-report.json');
const EDGE = process.env.EDGE_PATH || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
fs.mkdirSync(OUT, { recursive: true });

const report = {
  base: BASE,
  startedAt: new Date().toISOString(),
  steps: [],
  checks: {},
  apiChecks: [],
  consoleErrors: [],
  pageErrors: [],
  badResponses: [],
};
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const failures = [];
function check(name, cond, detail) {
  report.checks[name] = cond ? true : detail === undefined ? false : detail;
  if (!cond) failures.push(`${name}: ${JSON.stringify(detail)}`);
  return cond;
}

async function api(method, urlPath, token, body) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(BASE + urlPath, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch (_) {}
  const entry = { method, path: urlPath, status: res.status, code: json && json.code };
  report.apiChecks.push(entry);
  return { status: res.status, json, data: json && json.data, code: json && json.code };
}

async function loginApi(email, password = 'demo1234') {
  const r = await api('POST', '/api/auth/login', null, { email, password });
  if (r.status !== 200) throw new Error(`login failed ${email} ${r.status} ${JSON.stringify(r.json)}`);
  return { token: r.data.token, user: r.data.user };
}

(async () => {
  const browser = await chromium.launch({ executablePath: EDGE, headless: true, args: ['--force-device-scale-factor=1'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'zh-CN' });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() === 'error') report.consoleErrors.push(m.text().slice(0, 300));
  });
  page.on('pageerror', (e) => report.pageErrors.push(String(e).slice(0, 300)));
  page.on('response', (r) => {
    // 401/403/409 是权限与冲突验收的预期响应，单独记录到 apiChecks，不当作异常响应。
    if (r.status() >= 500) report.badResponses.push(`${r.status()} ${r.request().method()} ${r.url()}`);
  });

  const shot = async (name) => {
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(OUT, name), fullPage: true });
    report.steps.push({ name, url: page.url() });
    log('shot ' + name);
  };
  const waitLoaded = async () => {
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
  };
  const setSession = async (auth, urlPath = '/') => {
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
    await page.evaluate(
      ({ token, user }) => {
        localStorage.setItem('sjm_token', token);
        localStorage.setItem('sjm_user', JSON.stringify(user));
      },
      auth,
    );
    await page.goto(BASE + urlPath);
    await waitLoaded();
  };
  const savePreferenceUi = async ({ title, city, visibility }) => {
    const card = page.locator('.ant-card', { hasText: '求职偏好' }).first();
    await card.getByLabel('目标职位').fill(title);
    await card.getByLabel('期望城市').fill(city);
    await card.getByText(visibility === 'employers' ? '向认证企业公开' : '仅自己可见', { exact: true }).click();
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().endsWith('/api/auth/me/preference') && r.request().method() === 'PUT'),
      card.getByRole('button', { name: '保存偏好', exact: true }).click(),
    ]);
    await page.waitForTimeout(600);
    return resp;
  };

  // ---------- 0. 账号准备 ----------
  // 求职者走真实登录页登录一次，同时验证登录、会话写入与偏好表单回读
  await page.goto(BASE + '/login');
  await waitLoaded();
  await page.getByPlaceholder('seeker@demo.local').fill('seeker@demo.local');
  await page.getByPlaceholder('demo1234').fill('demo1234');
  await page.locator('form button[type=submit]').first().click();
  await page.waitForURL(BASE + '/', { timeout: 10000 });
  await waitLoaded();
  const sk = {
    token: await page.evaluate(() => localStorage.getItem('sjm_token')),
    user: JSON.parse(await page.evaluate(() => localStorage.getItem('sjm_user'))),
  };
  check('seekerUiLogin', Boolean(sk.token) && sk.user.role === 'seeker', sk.user);
  const em1 = await loginApi('employer@demo.local');
  const ad = await loginApi('admin@demo.local');
  let reg = await api('POST', '/api/auth/register', null, {
    email: 'emp2-accept@demo.local',
    password: 'demo1234',
    name: '远航科技（验收）',
    role: 'employer',
  });
  if (reg.status === 409) reg = await api('POST', '/api/auth/login', null, { email: 'emp2-accept@demo.local', password: 'demo1234' });
  if (reg.status !== 200 && reg.status !== 201) throw new Error('emp2 register failed ' + JSON.stringify(reg));
  let em2 = { token: reg.data.token, user: reg.data.user };
  check('employer2Registered', Boolean(em2.user) && em2.user.role === 'employer' && em2.user.id > 0, em2.user);

  // 清空求职者偏好，保证后续四态从空开始
  const del0 = await api('DELETE', '/api/auth/me/preference', sk.token);
  check('preferenceStartsEmpty', del0.status === 200, del0.status);

  // ---------- A. 人才页 / 收藏人才偏好展示与隐私 ----------
  await setSession(em1, '/talents');
  await page.getByText('求职者小林').first().waitFor({ timeout: 10000 });
  check('emptyPreferenceHiddenTalents', (await page.locator('[data-testid="talent-preference"]').count()) === 0);
  await shot('a1-employer-talent-private.png');

  const talentRow = page.locator('.ant-list-item', { hasText: '求职者小林' }).first();
  if (await talentRow.getByRole('button', { name: '收藏人才' }).count()) {
    const [favResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/favorites') && r.request().method() === 'POST'),
      talentRow.getByRole('button', { name: '收藏人才' }).click(),
    ]);
    check('employerFavoriteTalent', favResp.status() === 200 || favResp.status() === 201, favResp.status());
    await page.waitForTimeout(800);
  }
  await page.goto(BASE + '/profile');
  await waitLoaded();
  await page.getByText('收藏的人才').first().waitFor({ timeout: 10000 });
  check('emptyPreferenceHiddenFavorites', (await page.locator('[data-testid="talent-preference"]').count()) === 0);
  await shot('a2-employer-favorites-private.png');

  // API 层：无偏好时不返回 preference 字段
  const t0 = await api('GET', '/api/talents', em1.token);
  const f0 = await api('GET', '/api/favorites?type=talent', em1.token);
  check('apiEmptyPreferenceOmitted', !('preference' in t0.data.items.find((x) => x.id === sk.user.id)) && !('preference' in f0.data.items[0]), {
    talentKeys: Object.keys(t0.data.items.find((x) => x.id === sk.user.id)),
    favKeys: Object.keys(f0.data.items[0] || {}),
  });

  // 求职者填写并公开（有城市）
  await setSession(sk, '/profile');
  await page.getByText('求职偏好', { exact: true }).first().waitFor({ timeout: 10000 });
  let resp = await savePreferenceUi({ title: '后端开发工程师', city: '杭州', visibility: 'employers' });
  check('seekerSavePublic', resp.status() === 200, resp.status());
  await shot('a3-seeker-preference-public.png');

  // API：企业可见、管理员不可见、收藏列表可见
  const t1 = await api('GET', '/api/talents', em1.token);
  const t1ad = await api('GET', '/api/talents', ad.token);
  const f1 = await api('GET', '/api/favorites?type=talent', em1.token);
  const p1 = t1.data.items.find((x) => x.id === sk.user.id).preference;
  check('apiEmployerSeesPreference', Boolean(p1) && p1.targetTitle === '后端开发工程师' && p1.city === '杭州' && p1.visibility === 'employers', p1);
  check('apiAdminNoPreference', !('preference' in t1ad.data.items.find((x) => x.id === sk.user.id)), t1ad.data.items.find((x) => x.id === sk.user.id));
  check('apiFavoriteSeesPreference', f1.data.items[0] && f1.data.items[0].preference && f1.data.items[0].preference.targetTitle === '后端开发工程师', f1.data.items[0]);

  // 企业两处 UI 展示
  await setSession(em1, '/talents');
  await page.getByText('目标职位：后端开发工程师').first().waitFor({ timeout: 10000 });
  check('talentsShowsPublicPreference', (await page.getByText('期望城市：杭州').count()) > 0 && (await page.getByText('可见范围：向认证企业公开').count()) > 0);
  await shot('a4-employer-talent-public.png');
  await page.goto(BASE + '/profile');
  await waitLoaded();
  await page.getByText('目标职位：后端开发工程师').first().waitFor({ timeout: 10000 });
  check('favoritesShowsPublicPreference', (await page.getByText('期望城市：杭州').count()) > 0 && (await page.getByText('可见范围：向认证企业公开').count()) > 0);
  await shot('a5-employer-favorites-public.png');

  // 城市留空 → 不限
  await setSession(sk, '/profile');
  resp = await savePreferenceUi({ title: '后端开发工程师', city: '', visibility: 'employers' });
  check('seekerSaveBlankCity', resp.status() === 200, resp.status());
  await setSession(em1, '/talents');
  await page.getByText('期望城市：不限').first().waitFor({ timeout: 10000 });
  check('blankCityShowsUnlimited', (await page.getByText('目标职位：后端开发工程师').count()) > 0);
  await shot('a6-employer-talent-unlimited.png');

  // 撤销公开 → 立即隐藏，条目与收藏保留
  await setSession(sk, '/profile');
  resp = await savePreferenceUi({ title: '后端开发工程师', city: '杭州', visibility: 'private' });
  check('seekerSavePrivate', resp.status() === 200, resp.status());
  const t2 = await api('GET', '/api/talents', em1.token);
  const f2 = await api('GET', '/api/favorites?type=talent', em1.token);
  check('apiPrivateOmitted', !('preference' in t2.data.items.find((x) => x.id === sk.user.id)) && !('preference' in f2.data.items[0]), {
    talent: t2.data.items.find((x) => x.id === sk.user.id),
    fav: f2.data.items[0],
  });
  await setSession(em1, '/talents');
  await page.getByText('求职者小林').first().waitFor({ timeout: 10000 });
  check('privateHiddenTalentsKeepsEntry', (await page.locator('[data-testid="talent-preference"]').count()) === 0 && (await page.getByText('求职者小林').count()) > 0);
  await shot('a7-employer-talent-private-again.png');
  await page.goto(BASE + '/profile');
  await waitLoaded();
  await page.getByText('收藏的人才').first().waitFor({ timeout: 10000 });
  check('privateHiddenFavoritesKeepsEntry', (await page.locator('[data-testid="talent-preference"]').count()) === 0 && (await page.getByText('求职者小林').count()) > 0);

  // 清除偏好：表单清空，企业仍看不到偏好
  await setSession(sk, '/profile');
  await page.getByText('求职偏好', { exact: true }).first().waitFor({ timeout: 10000 });
  const card = page.locator('.ant-card', { hasText: '求职偏好' }).first();
  await card.getByRole('button', { name: '清除已保存偏好' }).click();
  await page.getByRole('button', { name: '确认清除' }).click();
  await page.waitForTimeout(1000);
  const cleared = await api('GET', '/api/auth/me/preference', sk.token);
  check('preferenceDeleted', cleared.status === 200 && cleared.data === null, cleared);
  check('preferenceFormCleared', (await card.getByLabel('目标职位').inputValue()) === '', await card.getByLabel('目标职位').inputValue());
  await shot('a8-seeker-preference-cleared.png');

  // 管理员浏览人才：看不到偏好与邀请按钮
  await setSession(ad, '/talents');
  await page.getByText('求职者小林').first().waitFor({ timeout: 10000 });
  check('adminCannotSeePreferenceOrInvite', (await page.locator('[data-testid="talent-preference"]').count()) === 0 && (await page.getByRole('button', { name: /^邀\s*请$/ }).count()) === 0);
  await shot('a9-admin-talent-no-preference.png');

  // 恢复公开状态（城市留空），供演示与后续截图
  const restorePref = await api('PUT', '/api/auth/me/preference', sk.token, { targetTitle: '后端开发工程师', city: '', visibility: 'employers' });
  check('preferenceRestorePublic', restorePref.status === 200, restorePref.status);

  // ---------- B. 邀请重复 409 刷新与边界 ----------
  await setSession(em1, '/talents');
  await page.getByText('求职者小林').first().waitFor({ timeout: 10000 });
  const inviteRow = page.locator('.ant-list-item', { hasText: '求职者小林' }).first();
  await inviteRow.getByRole('button', { name: /^邀\s*请$/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('邀请人才：求职者小林').waitFor({ timeout: 10000 });
  await dialog.locator('.ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: '推荐算法工程师' }).first().click();
  await dialog.locator('textarea').fill('验收邀请：请参加面试');
  const [firstInvite] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/jobs/1/invitations') && r.request().method() === 'POST'),
    dialog.getByRole('button', { name: '发送邀请' }).click(),
  ]);
  const firstInviteBody = await firstInvite.json();
  const inviteId = firstInviteBody.data && firstInviteBody.data.id;
  check('firstInviteCreated', firstInvite.status() === 201 && inviteId > 0, { status: firstInvite.status(), inviteId });
  await page.waitForTimeout(1000);
  await dialog.waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});

  // 第二次同职位同人才：40900
  await inviteRow.getByRole('button', { name: /^邀\s*请$/ }).click();
  const dialog2 = page.getByRole('dialog');
  await dialog2.getByText('邀请人才：求职者小林').waitFor({ timeout: 10000 });
  await dialog2.locator('.ant-select-selector').click();
  await page.locator('.ant-select-item-option', { hasText: '推荐算法工程师' }).first().click();
  await dialog2.locator('textarea').fill('重复邀请：不应自动重发');
  let conflictPosts = 0;
  const counter = (req) => {
    if (req.method() === 'POST' && req.url().includes('/api/jobs/1/invitations')) conflictPosts += 1;
  };
  page.on('request', counter);
  const [conflictResp] = await Promise.all([
    page.waitForResponse((r) => r.url().includes('/api/jobs/1/invitations') && r.request().method() === 'POST'),
    dialog2.getByRole('button', { name: '发送邀请' }).click(),
  ]);
  const conflictBody = await conflictResp.json();
  await page.waitForTimeout(1200);
  page.off('request', counter);
  check('duplicateInvite40900', conflictResp.status() === 409 && conflictBody.code === 40900, { status: conflictResp.status(), body: conflictBody });
  check('conflictNoAutoResend', conflictPosts === 1, conflictPosts);
  check('conflictKeepsDialogAndMessage', (await dialog2.isVisible()) && (await dialog2.locator('textarea').inputValue()) === '重复邀请：不应自动重发');
  await shot('b1-invite-conflict.png');
  await dialog2.getByRole('button', { name: /取\s*消/ }).click();
  await page.waitForTimeout(500);

  // 邀请列表与个人统计：同一邀请只计一次
  await page.goto(BASE + '/intents');
  await waitLoaded();
  await page.getByRole('tab', { name: /发出的邀请/ }).click();
  await waitLoaded();
  check('employerSentInviteCountOne', (await page.getByRole('tab', { name: '发出的邀请（1）' }).count()) > 0, await page.locator('.ant-tabs-tab').allInnerTexts());
  await shot('b2-employer-sent-invites.png');
  await page.goto(BASE + '/profile');
  await waitLoaded();
  const em1StatsText = await page.locator('.ant-card', { hasText: '发出的招聘邀请' }).first().innerText();
  check('employerProfileInviteStatOne', /发出的招聘邀请\s*1(?!\d)/.test(em1StatsText), em1StatsText);
  const invEm1 = await api('GET', '/api/invitations', em1.token);
  const statsEm1 = await api('GET', '/api/stats/me', em1.token);
  const invSk = await api('GET', '/api/invitations', sk.token);
  const statsSk = await api('GET', '/api/stats/me', sk.token);
  check('apiInviteSameRecordBothSides', invEm1.data.items.filter((x) => x.id === inviteId).length === 1 && invSk.data.items.filter((x) => x.id === inviteId).length === 1, {
    em1: invEm1.data.items.map((x) => x.id),
    sk: invSk.data.items.map((x) => x.id),
  });
  check('apiInviteStatsOneEach', statsEm1.data.invitationsSent === 1 && statsSk.data.invitationsReceived === 1, {
    em1: statsEm1.data,
    sk: statsSk.data,
  });

  // 求职者收到的邀请列表
  await setSession(sk, '/intents');
  await page.getByRole('tab', { name: '收到的邀请（1）' }).click();
  await page.getByText('推荐算法工程师').first().waitFor({ timeout: 10000 });
  check('seekerSeesInvite', (await page.getByText('星云科技').count()) > 0);
  await shot('b3-seeker-invitations.png');

  // 边界：无开放职位时禁止发送
  const emp2Job1 = await api('POST', '/api/jobs', em2.token, {
    title: '验收-推荐系统工程师',
    company: '远航科技（验收）',
    city: '天津',
    description: '负责推荐系统召回与排序，熟悉 Embedding 召回、协同过滤与向量检索。',
  });
  const emp2Job2 = await api('POST', '/api/jobs', em2.token, {
    title: '验收-前端开发工程师',
    company: '远航科技（验收）',
    city: '北京',
    description: '负责 React 前端页面开发与组件维护。',
  });
  check('employer2CreatesJobs', emp2Job1.status === 201 && emp2Job2.status === 201, [emp2Job1.status, emp2Job2.status]);
  const jobA = emp2Job1.data.id;
  const jobB = emp2Job2.data.id;
  await api('PUT', `/api/jobs/${jobA}/status`, em2.token, { status: 'closed' });
  await api('PUT', `/api/jobs/${jobB}/status`, em2.token, { status: 'closed' });
  await setSession(em2, '/talents');
  await page.getByText('求职者小林').first().waitFor({ timeout: 10000 });
  await page.locator('.ant-list-item', { hasText: '求职者小林' }).first().getByRole('button', { name: /^邀\s*请$/ }).click();
  const dialogNoJob = page.getByRole('dialog');
  await dialogNoJob.getByText('当前没有开放中的职位').waitFor({ timeout: 10000 });
  check('noOpenJobDisablesSend', await dialogNoJob.getByRole('button', { name: '发送邀请' }).isDisabled());
  await shot('b4-no-open-job-disabled.png');
  await dialogNoJob.getByRole('button', { name: /取\s*消/ }).click();
  await page.waitForTimeout(300);
  // 重新开放供后续流程
  await api('PUT', `/api/jobs/${jobA}/status`, em2.token, { status: 'open' });
  await api('PUT', `/api/jobs/${jobB}/status`, em2.token, { status: 'open' });

  // 边界：501 字附言被接口拒绝
  const longMsg = await api('POST', '/api/jobs/2/invitations', em1.token, { seekerId: sk.user.id, message: 'a'.repeat(501) });
  check('apiMessage501Rejected', longMsg.status === 400 && longMsg.code === 40000, { status: longMsg.status, code: longMsg.code });

  // ---------- C1. 两家企业隔离 + 申请 / 邀请状态流转 + 统计 ----------
  const crossUpdate = await api('PUT', `/api/jobs/${jobA}`, em1.token, {
    title: '越权修改',
    company: '星云科技',
    city: '北京',
    description: '越权尝试应被拒绝。',
  });
  const crossStatus = await api('PUT', `/api/jobs/${jobA}/status`, em1.token, { status: 'closed' });
  check('crossCompanyModifyDenied', crossUpdate.status >= 400 && crossStatus.status >= 400, { update: crossUpdate.status, status: crossStatus.status });
  const ownUpdate = await api('PUT', `/api/jobs/${jobB}`, em2.token, {
    title: '验收-前端开发工程师',
    company: '远航科技（验收）',
    city: '北京',
    description: '负责 React 前端页面开发、组件维护与接口联调。',
  });
  check('employer2UpdatesOwnJob', ownUpdate.status === 200, ownUpdate.status);
  const mine1 = await api('GET', '/api/jobs/mine', em1.token);
  const mine2 = await api('GET', '/api/jobs/mine', em2.token);
  check('mineListsIsolated', !mine1.data.items.some((j) => j.id === jobA) && mine2.data.items.some((j) => j.id === jobA) && !mine1.data.items.some((j) => j.id === jobB), {
    em1: mine1.data.items.map((j) => j.id),
    em2: mine2.data.items.map((j) => j.id),
  });
  await setSession(em2, '/jobs/manage');
  await page.getByText('验收-推荐系统工程师').first().waitFor({ timeout: 10000 });
  check('emp2ManageShowsOwnOnly', (await page.getByText('推荐算法工程师', { exact: true }).count()) === 0);
  await shot('c0-emp2-manage-own-jobs.png');

  // 求职者向乙公司职位投递（UI）
  await setSession(sk, `/jobs/${jobA}`);
  await page.getByRole('button', { name: '发送求职意向' }).click();
  const applyDialog = page.getByRole('dialog');
  await applyDialog.getByText('发送求职意向：验收-推荐系统工程师').waitFor({ timeout: 10000 });
  await applyDialog.locator('textarea').fill('验收申请：希望应聘推荐系统岗位');
  const [applyResp] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/jobs/${jobA}/intents`) && r.request().method() === 'POST'),
    applyDialog.getByRole('button', { name: '确认发送' }).click(),
  ]);
  const applyData = await applyResp.json();
  const applyAId = applyData.data && applyData.data.id;
  check('seekerAppliesViaUi', applyResp.status() === 201 && applyAId > 0, { status: applyResp.status(), applyAId });
  await page.waitForTimeout(800);
  await shot('c1-seeker-apply.png');

  // 其余申请与邀请数据
  const applyJob4 = await api('POST', '/api/jobs/4/intents', sk.token, { message: '验收申请：数据分析师（企业将拒绝）' });
  const applyJobB = await api('POST', `/api/jobs/${jobB}/intents`, sk.token, { message: '验收申请：前端岗（求职者将撤回）' });
  check('applySeedJobs', applyJob4.status === 201 && applyJobB.status === 201, [applyJob4.status, applyJobB.status]);
  const invEmp2A = await api('POST', `/api/jobs/${jobA}/invitations`, em2.token, { seekerId: sk.user.id, message: '乙公司邀请（将接受）' });
  const invEmp2B = await api('POST', `/api/jobs/${jobB}/invitations`, em2.token, { seekerId: sk.user.id, message: '乙公司邀请（将拒绝）' });
  const invEm1Job3 = await api('POST', '/api/jobs/3/invitations', em1.token, { seekerId: sk.user.id, message: '甲企业邀请（将撤回）' });
  check('extraInvitesCreated', invEmp2A.status === 201 && invEmp2B.status === 201 && invEm1Job3.status === 201, [invEmp2A.status, invEmp2B.status, invEm1Job3.status]);

  // 求职者 UI：接受乙公司邀请、拒绝乙公司邀请、撤回自己的申请
  await setSession(sk, '/intents');
  await page.getByRole('tab', { name: /收到的邀请/ }).click();
  await waitLoaded();
  const inviteRowA = page.locator('.ant-tabs-tabpane-active .ant-list-item', { hasText: '验收-推荐系统工程师' }).first();
  const [accInv] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/invitations/${invEmp2A.data.id}/status`)),
    inviteRowA.getByRole('button', { name: '接受邀请' }).click(),
  ]);
  check('seekerAcceptsInviteUi', accInv.status() === 200, accInv.status());
  await page.waitForTimeout(800);
  const inviteRowB = page.locator('.ant-tabs-tabpane-active .ant-list-item', { hasText: '验收-前端开发工程师' }).first();
  const [rejInv] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/invitations/${invEmp2B.data.id}/status`)),
    inviteRowB.getByRole('button', { name: '拒绝邀请' }).click(),
  ]);
  check('seekerRejectsInviteUi', rejInv.status() === 200, rejInv.status());
  await page.waitForTimeout(800);
  await shot('c2-seeker-invitations-resolved.png');
  await page.getByRole('tab', { name: /我的申请/ }).click();
  await waitLoaded();
  const applyRowB = page.locator('.ant-tabs-tabpane-active .ant-list-item', { hasText: '验收-前端开发工程师' }).first();
  const [wdrApply] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/intents/${applyJobB.data.id}/status`)),
    applyRowB.getByRole('button', { name: '撤回申请' }).click(),
  ]);
  check('seekerWithdrawsApplyUi', wdrApply.status() === 200, wdrApply.status());
  await page.waitForTimeout(800);

  // 企业 UI：乙接受申请；甲拒绝申请、撤回邀请
  await setSession(em2, '/intents');
  await page.getByRole('tab', { name: /收到的申请/ }).click();
  await waitLoaded();
  const receivedA = page.locator('.ant-tabs-tabpane-active .ant-list-item', { hasText: '验收-推荐系统工程师' }).first();
  const [accApply] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/intents/${applyAId}/status`)),
    receivedA.getByRole('button', { name: '接受申请' }).click(),
  ]);
  check('employerAcceptsApplyUi', accApply.status() === 200, accApply.status());
  await page.waitForTimeout(800);
  await shot('c3-emp2-intents.png');

  await setSession(em1, '/intents');
  await page.getByRole('tab', { name: /收到的申请/ }).click();
  await waitLoaded();
  const receivedJob4 = page.locator('.ant-tabs-tabpane-active .ant-list-item', { hasText: '数据分析师' }).first();
  const [rejApply] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/intents/${applyJob4.data.id}/status`)),
    receivedJob4.getByRole('button', { name: '拒绝申请' }).click(),
  ]);
  check('employerRejectsApplyUi', rejApply.status() === 200, rejApply.status());
  await page.waitForTimeout(800);
  await page.getByRole('tab', { name: /发出的邀请/ }).click();
  await waitLoaded();
  const sentJob3 = page.locator('.ant-tabs-tabpane-active .ant-list-item', { hasText: '前端开发工程师（React）' }).first();
  const [wdrInv] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/api/invitations/${invEm1Job3.data.id}/status`)),
    sentJob3.getByRole('button', { name: '撤回邀请' }).click(),
  ]);
  check('employerWithdrawsInviteUi', wdrInv.status() === 200, wdrInv.status());
  await page.waitForTimeout(800);

  // 双方统计一致
  const sSk2 = await api('GET', '/api/stats/me', sk.token);
  const sEm1b = await api('GET', '/api/stats/me', em1.token);
  const sEm2 = await api('GET', '/api/stats/me', em2.token);
  check('seekerStatsConsistent', sSk2.data.intentsSent === 3 && sSk2.data.invitationsReceived === 4, sSk2.data);
  check('employer1StatsConsistent', sEm1b.data.jobsPublished === 6 && sEm1b.data.intentsReceived === 1 && sEm1b.data.invitationsSent === 2 && sEm1b.data.favorites === 1, sEm1b.data);
  check('employer2StatsConsistent', sEm2.data.jobsPublished === 2 && sEm2.data.intentsReceived === 2 && sEm2.data.invitationsSent === 2, sEm2.data);
  await setSession(em1, '/profile');
  await shot('c4-employer1-profile-stats.png');

  // 关闭职位：不能新申请/新邀请，历史申请仍可见
  await api('PUT', '/api/jobs/4/status', em1.token, { status: 'closed' });
  const closedApply = await api('POST', '/api/jobs/4/intents', sk.token, { message: '已关闭职位再投递' });
  const closedInvite = await api('POST', '/api/jobs/4/invitations', em1.token, { seekerId: sk.user.id, message: '已关闭职位再邀请' });
  check('closedJobBlocksNewApplyAndInvite', closedApply.status >= 400 && closedInvite.status >= 400, { apply: closedApply.status, invite: closedInvite.status });
  const intentsAfterClose = await api('GET', '/api/intents', sk.token);
  check('closedJobKeepsHistory', intentsAfterClose.data.items.some((x) => x.jobId === 4), intentsAfterClose.data.items.map((x) => ({ id: x.id, jobId: x.jobId, status: x.status })));
  await setSession(sk, '/intents');
  await page.getByText('数据分析师').first().waitFor({ timeout: 10000 });
  await shot('c5-closed-job-history.png');

  // ---------- C2. 推荐与详情（hash 仅验证流程；真实模型对照见 B04 记录） ----------
  // 关闭乙公司的推荐岗位（含「推荐系统」描述），验证推荐结果排除已关闭职位
  const closeJobA = await api('PUT', `/api/jobs/${jobA}/status`, em2.token, { status: 'closed' });
  check('closeJobAForRecommendation', closeJobA.status === 200, closeJobA.status);
  const keyword = await api('GET', `/api/jobs?q=${encodeURIComponent('做过推荐系统')}`);
  const rec = await api('POST', '/api/recommend', sk.token, { resumeText: '做过推荐系统', topK: 10 });
  check('recommendOk', rec.status === 200 && rec.data.modelVersion === 'hash-v1' && rec.data.items.length > 0, {
    status: rec.status,
    modelVersion: rec.data && rec.data.modelVersion,
    total: rec.data && rec.data.total,
  });
  const scores = rec.data.items.map((x) => x.score);
  check('recommendScoresDescending', scores.every((v, i) => i === 0 || scores[i - 1] >= v), scores);
  check('recommendExcludesClosedJob', !rec.data.items.some((x) => x.id === jobA || x.id === 4), rec.data.items.map((x) => ({ id: x.id, title: x.title })));
  check('keywordVsSemanticRecorded', true, { keywordTotal: keyword.data.total, semanticTotal: rec.data.total, semanticTop3: rec.data.items.slice(0, 3).map((x) => ({ id: x.id, title: x.title, score: x.score })) });
  report.recommendation = {
    keywordTotal: keyword.data.total,
    semantic: rec.data.items.map((x) => ({ id: x.id, title: x.title, score: x.score })),
    modelVersion: rec.data.modelVersion,
  };
  await setSession(sk, '/recommend');
  await page.locator('textarea').first().fill('做过推荐系统');
  await page.getByRole('button', { name: /开始|推荐|获取/ }).last().click();
  await page.getByText('推荐结果', { exact: false }).first().waitFor({ timeout: 10000 });
  await waitLoaded();
  check('recommendUiShowsModelVersion', (await page.getByText('hash-v1').count()) > 0 || (await page.getByText('hash 占位联调').count()) > 0);
  await shot('c6-recommend-hash.png');
  const firstRec = page.locator('.ant-list-item').first();
  const firstTitle = (await firstRec.innerText()).split('\n')[0].trim();
  await firstRec.getByRole('link').first().click().catch(async () => {
    await firstRec.locator('a').first().click();
  });
  await waitLoaded();
  check('recommendDetailJump', /\/jobs\/\d+$/.test(page.url()), page.url());
  await shot('c7-recommend-detail.png');

  // ---------- C3. 管理员后台、内容 CRUD 与权限 ----------
  await setSession(ad, '/admin');
  await page.getByText('平台统计').first().waitFor({ timeout: 10000 });
  await shot('c8-admin-overview.png');
  // 编辑求职者资料并回读后还原
  const skRow = page.locator('tr', { hasText: 'seeker@demo.local' }).first();
  await skRow.getByRole('button', { name: /编\s*辑/ }).click();
  await page.getByText('编辑资料：', { exact: false }).waitFor({ timeout: 10000 });
  await page.waitForFunction(() => {
    const t = document.querySelector('.ant-modal textarea');
    return t && t.value.length > 0;
  }, { timeout: 10000 }).catch(() => {});
  const bioInput = page.locator('.ant-modal textarea');
  const originalBio = await bioInput.inputValue();
  await bioInput.fill('验收：管理员编辑后的简介（稍后还原）');
  await page.locator('.ant-modal').getByRole('button', { name: /保\s*存/ }).click();
  await page.getByText('用户资料已保存').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  await skRow.getByRole('button', { name: /编\s*辑/ }).click();
  await page.getByText('编辑资料：', { exact: false }).waitFor({ timeout: 10000 });
  await page.waitForTimeout(1000);
  const editedBio = await page.locator('.ant-modal textarea').inputValue();
  check('adminEditProfilePersisted', editedBio === '验收：管理员编辑后的简介（稍后还原）', editedBio);
  await page.locator('.ant-modal textarea').fill(originalBio);
  await page.locator('.ant-modal').getByRole('button', { name: /保\s*存/ }).click();
  await page.getByText('用户资料已保存').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  const bioRestored = await api('GET', `/api/admin/users/${sk.user.id}/profile`, ad.token);
  check('adminRestoresSeekerBio', bioRestored.data && bioRestored.data.bio === originalBio, bioRestored.data);

  // 停用乙公司 → 旧会话失效、禁用登录 403 → 恢复
  const em2Row = page.locator('tr', { hasText: 'emp2-accept@demo.local' }).first();
  await em2Row.getByRole('button', { name: /停\s*用/ }).click();
  await page.getByText('确认停用该用户？').waitFor({ timeout: 10000 });
  await page.locator('.ant-popover button.ant-btn-primary').click();
  await page.getByText('用户已停用').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  const oldTokenAfterDisable = await api('GET', '/api/auth/me', em2.token);
  const disabledLogin = await api('POST', '/api/auth/login', null, { email: 'emp2-accept@demo.local', password: 'demo1234' });
  check('disabledUserOldTokenRejected', oldTokenAfterDisable.status === 401 || oldTokenAfterDisable.status === 403, oldTokenAfterDisable.status);
  check('disabledUserLoginRejected', disabledLogin.status === 403 && disabledLogin.code === 40301, { status: disabledLogin.status, code: disabledLogin.code });
  await shot('c9-admin-disabled.png');
  await em2Row.getByRole('button', { name: /恢\s*复/ }).click();
  await page.getByText('确认恢复该用户？').waitFor({ timeout: 10000 });
  await page.locator('.ant-popover button.ant-btn-primary').click();
  await page.getByText('用户已恢复').waitFor({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(800);
  const oldTokenAfterRestore = await api('GET', '/api/auth/me', em2.token);
  const restoredLogin = await api('POST', '/api/auth/login', null, { email: 'emp2-accept@demo.local', password: 'demo1234' });
  check('restoredOldTokenStillInvalid', oldTokenAfterRestore.status === 401 || oldTokenAfterRestore.status === 403, oldTokenAfterRestore.status);
  check('restoredLoginWorks', restoredLogin.status === 200, restoredLogin.status);
  if (restoredLogin.status === 200) em2 = { token: restoredLogin.data.token, user: restoredLogin.data.user };

  // 内容：四类 CRUD、刷新一致、普通用户写拒绝
  const ts = Date.now();
  const workTitle = `验收-职场资讯-${ts}`;
  const hotTitle = `验收-热点资讯-${ts}`;
  const longBody = Array.from({ length: 6 }, (_, i) => `第 ${i + 1} 段：验收内容，用于确认长文换行与分类筛选。`).join('\n');
  const nWork = await api('POST', '/api/news', ad.token, { title: workTitle, category: '职场资讯', content: longBody });
  const nHot = await api('POST', '/api/news', ad.token, { title: hotTitle, category: '热点资讯', content: '热点资讯验收内容，至少十个字。' });
  check('newsCreatedBothCategories', nWork.status === 201 && nHot.status === 201, [nWork.status, nHot.status]);
  const workId = nWork.data.id;
  const hotId = nHot.data.id;
  const nUpdate = await api('PUT', `/api/news/${workId}`, ad.token, { title: workTitle + '（已改）', category: '职场资讯', content: longBody + '\n末尾追加' });
  check('newsUpdated', nUpdate.status === 200, nUpdate.status);
  const listWork = await api('GET', `/api/news?category=${encodeURIComponent('职场资讯')}`);
  const listHot = await api('GET', `/api/news?category=${encodeURIComponent('热点资讯')}`);
  check('newsCategoryFilter', listWork.data.items.some((x) => x.id === workId && x.title.endsWith('（已改）')) && !listWork.data.items.some((x) => x.id === hotId) && listHot.data.items.some((x) => x.id === hotId), {
    work: listWork.data.items.map((x) => x.title),
    hot: listHot.data.items.map((x) => x.title),
  });
  await setSession(ad, '/news');
  await page.getByText(workTitle + '（已改）').first().waitFor({ timeout: 10000 });
  await shot('c10-admin-news.png');

  // 招聘会 + 兼职
  const fairFuture = await api('POST', '/api/job-fairs', ad.token, { title: `验收-招聘会-未来-${ts}`, city: '北京', venue: '国家会议中心', eventDate: '2027-06-01', description: '验收招聘会说明文字' });
  const fairPast = await api('POST', '/api/job-fairs', ad.token, { title: `验收-招聘会-往期-${ts}`, city: '广州', venue: '会展中心', eventDate: '2020-01-01', description: '往期场次应标注已结束' });
  const fairBad = await api('POST', '/api/job-fairs', ad.token, { title: '验收-非法日期', city: '天津', venue: '场馆', eventDate: '2026-02-31', description: '不存在的日期应被拒绝' });
  check('jobFairsCreateAndInvalidDate', fairFuture.status === 201 && fairPast.status === 201 && fairBad.status === 400, [fairFuture.status, fairPast.status, fairBad.status]);
  const fairUpd = await api('PUT', `/api/job-fairs/${fairPast.data.id}`, ad.token, { title: fairPast.data.title, city: '广州', venue: '会展中心B馆', eventDate: '2020-01-01', description: '修改后的往期说明' });
  check('jobFairUpdated', fairUpd.status === 200, fairUpd.status);
  const part = await api('POST', '/api/part-time-jobs', ad.token, { title: `验收-兼职-${ts}`, company: '验收单位', city: '天津', salary: '150元/天', description: '资料整理与现场引导参会' });
  check('partTimeCreated', part.status === 201, part.status);
  const partUpd = await api('PUT', `/api/part-time-jobs/${part.data.id}`, ad.token, { title: part.data.title, company: '验收单位', city: '天津', salary: '180元/天', description: '资料整理与现场引导参会（已改）' });
  check('partTimeUpdated', partUpd.status === 200, partUpd.status);

  // 普通用户写拒绝
  const denyNews = await api('POST', '/api/news', sk.token, { title: '越权', category: '职场资讯', content: '普通用户不应有写权限' });
  const denyFair = await api('PUT', '/api/job-fairs/1', sk.token, { title: '越权', city: '天津', venue: 'x', eventDate: '2027-01-04', description: 'x' });
  const denyPart = await api('DELETE', '/api/part-time-jobs/1', sk.token);
  check('normalUserWritesDenied', denyNews.status === 403 && denyFair.status === 403 && denyPart.status === 403, [denyNews.status, denyFair.status, denyPart.status]);

  // 页面刷新一致
  await page.goto(BASE + '/job-fairs');
  await waitLoaded();
  await page.getByText(fairPast.data.title).first().waitFor({ timeout: 10000 });
  const fairOrder = await page.locator('.ant-card', { hasText: '招聘会（' }).first().innerText();
  check('jobFairPageShowsPastTagAndOrder', /已结束/.test(fairOrder) && fairOrder.indexOf('2027-06-01') < fairOrder.indexOf('2020-01-01'), fairOrder.replace(/\n+/g, ' | ').slice(0, 500));
  check('jobFairPageShowsEditedVenue', (await page.getByText('会展中心B馆').count()) > 0);
  check('partTimePageShowsUpdatedSalary', (await page.getByText('180元/天').count()) > 0);
  await shot('c11-job-fairs-parttime.png');
  await page.reload();
  await waitLoaded();
  check('jobFairRefreshPersists', (await page.getByText(fairPast.data.title).count()) > 0 && (await page.getByText('180元/天').count()) > 0);

  // 清理内容（新闻保留到页面确认后再删）
  await page.goto(BASE + '/news');
  await waitLoaded();
  await page.getByText(workTitle + '（已改）').first().waitFor({ timeout: 10000 });
  const delWork = await api('DELETE', `/api/news/${workId}`, ad.token);
  const delHot = await api('DELETE', `/api/news/${hotId}`, ad.token);
  const delFairF = await api('DELETE', `/api/job-fairs/${fairFuture.data.id}`, ad.token);
  const delFairP = await api('DELETE', `/api/job-fairs/${fairPast.data.id}`, ad.token);
  const delPart = await api('DELETE', `/api/part-time-jobs/${part.data.id}`, ad.token);
  check('contentDeleted', [delWork, delHot, delFairF, delFairP, delPart].every((r) => r.status === 200), [delWork.status, delHot.status, delFairF.status, delFairP.status, delPart.status]);
  await page.reload();
  await waitLoaded();
  check('newsGoneAfterRefresh', (await page.getByText(workTitle + '（已改）').count()) === 0 && (await page.getByText(hotTitle).count()) === 0);

  // 审计日志与刷新
  await page.goto(BASE + '/admin');
  await waitLoaded();
  await page.reload();
  await waitLoaded();
  await page.getByText('审计日志').first().scrollIntoViewIfNeeded();
  await waitLoaded();
  const auditText = await page.locator('.ant-card', { hasText: '审计日志' }).innerText();
  const auditApi = await api('GET', '/api/admin/audit-logs', ad.token);
  const actions = auditApi.data.items.map((x) => x.action);
  const auditChecks = {
    preferenceUpdate: actions.includes('preference.update'),
    preferenceDelete: actions.includes('preference.delete'),
    userDisabled: actions.includes('admin.user.disabled'),
    userProfile: actions.includes('admin.user.profile.update'),
    news: actions.some((a) => a.startsWith('news.')),
    jobFair: actions.some((a) => a.startsWith('jobfair.')),
    partTime: actions.some((a) => a.startsWith('parttime.')),
    uiShowsLatestAudit: auditText.includes('parttime.delete') || auditText.includes('news.delete') || auditText.includes('audit'),
  };
  check(
    'auditContainsKeyActions',
    auditChecks.preferenceUpdate &&
      auditChecks.preferenceDelete &&
      auditChecks.userDisabled &&
      auditChecks.userProfile &&
      auditChecks.news &&
      auditChecks.jobFair &&
      auditChecks.partTime &&
      auditChecks.uiShowsLatestAudit,
    auditChecks,
  );
  report.auditChecks = auditChecks;
  await shot('c12-admin-audit.png');

  report.finishedAt = new Date().toISOString();
  const expectedConsole = report.consoleErrors.filter((t) => /409 \(Conflict\)/.test(t));
  report.expectedConsoleErrors = expectedConsole;
  report.consoleErrors = report.consoleErrors.filter((t) => !/409 \(Conflict\)/.test(t));
  report.consoleErrorsCount = report.consoleErrors.length;
  report.pageErrorsCount = report.pageErrors.length;
  report.badResponsesCount = report.badResponses.length;
  report.failures = failures;
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
  await browser.close();
  log(`done steps=${report.steps.length} checks=${Object.keys(report.checks).length} failures=${failures.length} consoleErrors=${report.consoleErrors.length} pageErrors=${report.pageErrors.length} badResponses=${report.badResponses.length}`);
  if (failures.length) {
    console.error('FAILURES:\n' + failures.join('\n'));
    process.exit(2);
  }
})().catch(async (e) => {
  report.error = String((e && e.stack) || e);
  report.failures = failures;
  report.consoleErrorsCount = report.consoleErrors.length;
  report.pageErrorsCount = report.pageErrors.length;
  report.badResponsesCount = report.badResponses.length;
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 2));
  console.error('FAILED', e);
  process.exit(1);
});
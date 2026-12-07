const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const root = path.join(__dirname, '..');
let passed = 0;
function load(relative, mocks = {}) {
  const file = path.join(root, relative);
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  const customRequire = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name.startsWith('@/')) return load(name.slice(2) + '.ts', mocks);
    if (name.startsWith('./') || name.startsWith('../')) return load(path.relative(root, path.join(path.dirname(file), name)) + '.ts', mocks);
    return require(name);
  };
  vm.runInThisContext(`(function(require,module,exports){${code}\n})`, { filename: file })(customRequire, module, module.exports);
  return module.exports;
}
const rejectService = () => { throw new Error('Privileged client reached before authorization'); };
const anonymous = {
  'server-only': {},
  '@/lib/auth': { requireSuperAdmin: async () => null, requireSession: async () => null, isSuperAdmin: async () => false },
  '@/lib/supabase-server': { getSupabaseServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }), getSupabaseServiceClient: rejectService },
};
async function test(name, fn) { await fn(); passed++; console.log(`PASS ${name}`); }
async function main() {
  for (const [route, status] of [
    ['app/api/admin/tenants/[id]/features/route.ts',403],
    ['app/api/admin/tenants/[id]/config-permissions/route.ts',403],
    ['app/api/admin/tenants/[id]/setup/route.ts',403],
    ['app/api/admin/billing/route.ts',403],
    ['app/api/t/[slug]/modules/route.ts',401],
    ['app/api/t/[slug]/billing/route.ts',403],
  ]) await test(`anonymous GET blocked: ${route}`, async () => {
    const response = await load(route, anonymous).GET(new Request('https://vora.venesoftca.com/api/test'), { params: { id:'test',slug:'pepito' } });
    assert.equal(response.status,status);
  });
  for (const route of ['app/api/admin/tenants/route.ts','app/api/admin/billing/route.ts','app/api/admin/tenants/[id]/setup/route.ts']) {
    await test(`anonymous mutation blocked: ${route}`,async()=>{
      const response=await load(route,anonymous).POST(new Request('https://vora.venesoftca.com/api/test',{method:'POST',body:'{}'}),{params:{id:'test'}});
      assert.equal(response.status,403);
    });
  }
  // Every POS, Warehouse and CRM handler must reject anonymous calls before touching data.
  const tenantApiMocks = { ...anonymous, 'server-only': {}, '@/lib/pos-service': { posStore: {}, casheaProvider: {} } };
  const walk = (dir) => !fs.existsSync(path.join(root, dir)) ? [] : fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${dir}/${e.name}`) : e.name === 'route.ts' ? [`${dir}/${e.name}`] : []);
  for (const route of [...walk('app/api/t/[slug]/pos'), ...walk('app/api/t/[slug]/warehouse'), ...walk('app/api/t/[slug]/crm')]) {
    const handlers = load(route, tenantApiMocks);
    for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].filter((m) => handlers[m])) {
      await test(`anonymous ${method} blocked: ${route}`, async () => {
        const init = method === 'GET' ? {} : { method, body: '{}' };
        const r = await handlers[method](new NextRequest('https://vora.venesoftca.com/api/test', init), { params: { slug: 'pepito', id: 'x', saleId: 'x' } });
        assert.equal(r.status, 401);
      });
    }
  }
  const signed = { ...anonymous, '@/lib/auth':{...anonymous['@/lib/auth'],requireSuperAdmin:async()=>({id:'admin'})} };
  await test('reserved subdomain rejected before database access',async()=>{
    const r=await load('app/api/admin/tenants/route.ts',signed).POST(new Request('https://vora.venesoftca.com/api/admin/tenants',{method:'POST',body:JSON.stringify({commercial_name:'Admin',slug:'admin'})}));assert.equal(r.status,400);
  });
  await test('negative exchange rate rejected before privileged access',async()=>{
    const r=await load('app/api/admin/billing/route.ts',signed).POST(new Request('https://vora.venesoftca.com/api/admin/billing',{method:'POST',body:JSON.stringify({action:'rate',ves_per_usd:-1,source:'Test'})}));assert.equal(r.status,400);
  });
  const mwMocks = {'@supabase/ssr':{createServerClient:()=>({auth:{getUser:async()=>({data:{user:{id:'signed'}}})}})}};
  const middleware=load('middleware.ts',mwMocks).middleware;
  await test('subdomain routes to the matching tenant',async()=>{
    const r=await middleware(new NextRequest('https://pepito.vora.venesoftca.com/products'));
    assert.equal(new URL(r.headers.get('x-middleware-rewrite')).pathname,'/t/pepito/products');
  });
  await test('subdomain cannot route to another company page or API',async()=>{
    assert.equal((await middleware(new NextRequest('https://pepito.vora.venesoftca.com/t/otra/customers'))).status,403);
    assert.equal((await middleware(new NextRequest('https://pepito.vora.venesoftca.com/api/t/otra/modules'))).status,403);
  });
  await test('unrecognized nested subdomain is rejected',async()=>{
    assert.equal((await middleware(new NextRequest('https://otra.pepito.vora.venesoftca.com/'))).status,404);
  });
  await test('client cannot forge the subscription path header',async()=>{
    const r=await middleware(new NextRequest('https://vora.venesoftca.com/t/pepito/products',{headers:{'x-vora-path':'/t/pepito/subscription','x-vora-preview':'1'}}));
    assert.equal(r.headers.get('x-middleware-request-x-vora-path'),'/t/pepito/products');
    assert.equal(r.headers.get('x-middleware-request-x-vora-preview'),'0');
  });
  await test('domain challenge is reachable before login',async()=>{
    const r=await middleware(new NextRequest('https://pepito.vora.venesoftca.com/api/tenant-domain-check'));
    assert.equal(r.headers.get('x-middleware-next'),'1');
  });
  await test('forged POS session cookie does not bypass login',async()=>{
    const anonMw=load('middleware.ts',{'@supabase/ssr':{createServerClient:()=>({auth:{getUser:async()=>({data:{user:null}})}})}}).middleware;
    const r=await anonMw(new NextRequest('https://vora.venesoftca.com/t/pepito/pos',{headers:{cookie:'vora_pos_session=pepito'}}));
    assert.equal(r.status,307);
    assert.equal(new URL(r.headers.get('location')).pathname,'/t/pepito/login');
  });
  await test('tenant login and public branding stay reachable before login',async()=>{
    const anonMw=load('middleware.ts',{'@supabase/ssr':{createServerClient:()=>({auth:{getUser:async()=>({data:{user:null}})}})}}).middleware;
    assert.equal((await anonMw(new NextRequest('https://vora.venesoftca.com/t/pepito/login'))).headers.get('x-middleware-next'),'1');
    assert.equal((await anonMw(new NextRequest('https://vora.venesoftca.com/api/t/pepito/branding'))).headers.get('x-middleware-next'),'1');
  });
  await tenantIsolationAndPermissionTests();
  await warehouseMvpTests();
  console.log(`${passed} route and middleware tests passed`);
}
/** Cliente Supabase simulado: filtra por .eq()/.in() y registra escrituras y RPC. */
function fakeDb(tables, calls = [], rpcResults = {}) {
  const builder = (table) => {
    const filters = [];
    const rows = () => (tables[table] || []).filter((r) => filters.every((fn) => fn(r)));
    let pending = null;
    const result = () => {
      if (pending) calls.push(pending);
      return rows();
    };
    const q = {
      select: () => q, order: () => q, limit: () => q, or: () => q,
      eq: (k, v) => { filters.push((r) => r[k] === v); return q; },
      neq: (k, v) => { filters.push((r) => r[k] !== v); return q; },
      in: (k, vs) => { filters.push((r) => vs.includes(r[k])); return q; },
      gt: (k, v) => { filters.push((r) => Number(r[k] ?? 0) > Number(v)); return q; },
      gte: (k, v) => { filters.push((r) => String(r[k] ?? '') >= String(v)); return q; },
      lte: (k, v) => { filters.push((r) => String(r[k] ?? '') <= String(v)); return q; },
      ilike: (k, v) => { const needle = String(v).replace(/%/g, '').toLowerCase(); filters.push((r) => String(r[k] ?? '').toLowerCase().includes(needle)); return q; },
      insert: (v) => { pending = ['insert', table, v]; return q; },
      upsert: (v) => { pending = ['upsert', table, v]; return q; },
      update: (v) => { pending = ['update', table, v]; return q; },
      delete: () => { pending = ['delete', table]; return q; },
      maybeSingle: async () => ({ data: result()[0] ?? null, error: null }),
      single: async () => ({ data: result()[0] ?? { id: 'new-row', created_at: '2026-11-21' }, error: null }),
      then: (ok, ko) => Promise.resolve({ data: result(), error: null }).then(ok, ko),
    };
    return q;
  };
  return {
    from: builder,
    rpc: async (fn, args) => {
      calls.push(['rpc', fn, args]);
      return rpcResults[fn] ?? { data: null, error: null };
    },
    auth: { admin: { getUserById: async (id) => ({ data: { user: { id, email: `${id}@test.local`, user_metadata: {} } } }) } },
  };
}

async function tenantIsolationAndPermissionTests() {
  const posServer = load('lib/pos/server.ts', { 'server-only': {} });
  const supervisorPinHash = posServer.hashPin('4826');
  const db = {
    tenants: [
      { id: 'tA', slug: 'empresa-a', commercial_name: 'Empresa A', commercial_status: 'active' },
      { id: 'tB', slug: 'empresa-b', commercial_name: 'Empresa B', commercial_status: 'active' },
    ],
    tenant_memberships: [
      { tenant_id: 'tA', auth_user_id: 'cajero-a', role: 'pos_cashier', status: 'active' },
      { tenant_id: 'tA', auth_user_id: 'super-a', role: 'pos_supervisor', status: 'active' },
      { tenant_id: 'tA', auth_user_id: 'almacen-a', role: 'wh_clerk', status: 'active' },
      { tenant_id: 'tB', auth_user_id: 'cajero-b', role: 'pos_cashier', status: 'active' },
    ],
    role_permissions: [
      { role_key: 'pos_cashier', permission: 'pos.sales.create', scope: 'tenant' },
      { role_key: 'pos_supervisor', permission: 'pos.sales.create', scope: 'tenant' },
      { role_key: 'pos_supervisor', permission: 'pos.refunds.approve', scope: 'tenant' },
      { role_key: 'pos_supervisor', permission: 'pos.sales.discount.override', scope: 'tenant' },
    ],
    tenant_features: [
      { tenant_id: 'tA', feature_key: 'commerce.pos', enabled: true, contracted: true, config: { catalog_source: 'pos' } },
      { tenant_id: 'tA', feature_key: 'warehouse.inventory', enabled: true, contracted: true, config: {} },
    ],
    warehouse_settings: [{ tenant_id: 'tA' }],
    pos_tenant_settings: [
      { tenant_id: 'tA', active_exchange_rate: 40, max_cashier_discount_percent: 5, allow_partial_payments: true,
        active_methods: ['efectivo', 'pago_movil', 'tarjeta', 'cashea'], internal_doc_prefix: 'COMP-INT-' },
    ],
    pos_products: [
      { id: 'prod-a', tenant_id: 'tA', sku: 'CAF-1', name: 'Café', price_usd: 10, tax_rate_percent: 16, is_service: false, status: 'disponible' },
    ],
    pos_sales: [
      { id: 'venta-a', tenant_id: 'tA', sale_number: 'VTA-0000001', created_at: '2026-11-21', metadata: {} },
      { id: 'venta-b', tenant_id: 'tB', sale_number: 'VTA-0000001', created_at: '2026-11-21', metadata: {} },
    ],
    pos_staff_pins: [{ tenant_id: 'tA', auth_user_id: 'super-a', pin_hash: supervisorPinHash, failed_attempts: 0, locked_until: null }],
  };
  const calls = [];
  const service = fakeDb(db, calls, {
    pos_record_sale: { data: { sale_id: 'venta-a', replay: false }, error: null },
    pos_record_return: { data: { return_id: 'dev-1' }, error: null },
  });
  const asUser = (id) => ({
    'server-only': {},
    'next/navigation': { redirect: () => { throw new Error('redirect'); } },
    '@/lib/auth': { requireSession: async () => ({ id, email: `${id}@test.local` }), isSuperAdmin: async () => false, requireSuperAdmin: async () => null },
    '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => service },
  });
  const ctx = (slug) => ({ params: { slug } });
  const post = (body) => new NextRequest('https://vora.venesoftca.com/api/test', { method: 'POST', body: JSON.stringify(body) });
  const get = () => new NextRequest('https://vora.venesoftca.com/api/test');
  const salesRoute = (user) => load('app/api/t/[slug]/pos/sales/route.ts', asUser(user));
  const rpcCalls = (fn) => calls.filter(([k, name]) => k === 'rpc' && name === fn);

  await test('POS sales are read from Supabase filtered by the caller company', async () => {
    const asB = await salesRoute('cajero-b').GET(get(), ctx('empresa-b'));
    assert.equal(asB.status, 200);
    assert.deepEqual((await asB.json()).sales.map((s) => s.id), ['venta-b']);
    const asA = await salesRoute('cajero-a').GET(get(), ctx('empresa-a'));
    assert.deepEqual((await asA.json()).sales.map((s) => s.id), ['venta-a']);
  });
  await test('member of company A cannot read company B POS data', async () => {
    assert.equal((await salesRoute('cajero-a').GET(get(), ctx('empresa-b'))).status, 403);
  });
  await test('role without pos.sales.create cannot register POS sales', async () => {
    assert.equal((await salesRoute('almacen-a').POST(post({ lines: [] }), ctx('empresa-a'))).status, 403);
  });
  await test('the server prices the sale from the catalog, not from the browser', async () => {
    calls.length = 0;
    const r = await salesRoute('cajero-a').POST(post({
      idempotency_key: 'k1', shift_id: 'turno-1',
      lines: [{ productId: 'prod-a', quantity: 2, unitPriceUsd: 0.01, lineTotalUsd: 0.02 }],
      payments: [{ method: 'efectivo', currency: 'USD', amountReceived: 30, amountApplied: 23.2, changeAmount: 0 }],
    }), ctx('empresa-a'));
    assert.equal(r.status, 200);
    const [, , args] = rpcCalls('pos_record_sale')[0];
    assert.equal(args.p_tenant, 'tA');
    assert.equal(args.p_actor, 'cajero-a');
    assert.equal(args.p_sale.lines[0].unit_price_usd, 10);
    assert.equal(args.p_sale.total_usd, 23.2);
    assert.equal(args.p_sale.exchange_rate, 40);
  });
  await test('a cashier cannot give a discount above the limit without a supervisor authorization', async () => {
    calls.length = 0;
    const body = { idempotency_key: 'k2', shift_id: 'turno-1', lines: [{ productId: 'prod-a', quantity: 1, discountPercent: 50 }], payments: [] };
    assert.equal((await salesRoute('cajero-a').POST(post(body), ctx('empresa-a'))).status, 403);
    assert.equal(rpcCalls('pos_record_sale').length, 0);
    assert.equal((await salesRoute('super-a').POST(post({ ...body, idempotency_key: 'k3' }), ctx('empresa-a'))).status, 200);
  });
  await test('a product from another company is rejected before reaching the database function', async () => {
    calls.length = 0;
    const r = await salesRoute('cajero-b').POST(post({ idempotency_key: 'k4', shift_id: 't', lines: [{ productId: 'prod-a', quantity: 1 }], payments: [] }), ctx('empresa-b'));
    assert.equal(r.status, 400);
    assert.equal(rpcCalls('pos_record_sale').length, 0);
  });

  const returnsRoute = (user) => load('app/api/t/[slug]/pos/returns/route.ts', asUser(user));
  const returnBody = { original_sale_id: 'VTA-0000001', shift_id: 'turno-1', return_type: 'devolucion_parcial', reason: 'x', refund_method: 'efectivo_usd', lines: [] };
  await test('a cashier cannot approve a return by sending approved_by', async () => {
    calls.length = 0;
    const r = await returnsRoute('cajero-a').POST(post({ ...returnBody, approved_by: 'super-a' }), ctx('empresa-a'));
    assert.equal(r.status, 403);
    assert.equal(rpcCalls('pos_record_return').length, 0);
  });
  await test('a wrong supervisor PIN is rejected and counted', async () => {
    calls.length = 0;
    const r = await returnsRoute('cajero-a').POST(post({ ...returnBody, supervisor_id: 'super-a', supervisor_pin: '0000' }), ctx('empresa-a'));
    assert.equal(r.status, 403);
    assert.equal(rpcCalls('pos_record_return').length, 0);
    assert.ok(calls.some(([k, t, v]) => k === 'update' && t === 'pos_staff_pins' && v.failed_attempts === 1));
  });
  await test('the right supervisor PIN approves the return with the supervisor as approver', async () => {
    calls.length = 0;
    const r = await returnsRoute('cajero-a').POST(post({ ...returnBody, supervisor_id: 'super-a', supervisor_pin: '4826' }), ctx('empresa-a'));
    assert.equal(r.status, 200);
    const [, , args] = rpcCalls('pos_record_return')[0];
    assert.equal(args.p_return.approved_by, 'super-a');
    assert.equal(args.p_actor, 'cajero-a');
  });
  await test('POS quick-create cannot write Warehouse catalog/stock without warehouse permissions', async () => {
    db.tenant_features[0].config = { catalog_source: 'warehouse' };
    calls.length = 0;
    const r = await load('app/api/t/[slug]/pos/products/route.ts', asUser('cajero-a')).POST(
      post({ sku: 'X1', name: 'Prueba', price_usd: 5, initial_stock: 10, unit_cost: 2 }), ctx('empresa-a'));
    assert.equal(r.status, 403);
    assert.equal(calls.filter(([k, t]) => k === 'insert' && t === 'warehouse_items').length, 0);
    assert.equal(rpcCalls('warehouse_apply_movement').length, 0);
    db.tenant_features[0].config = { catalog_source: 'pos' };
  });
  await test('PIN hashes are salted and verified without storing the PIN', async () => {
    const a = posServer.hashPin('4826');
    assert.notEqual(a, posServer.hashPin('4826'));
    assert.ok(!a.includes('4826'));
    assert.equal(posServer.verifyPinHash('4826', a), true);
    assert.equal(posServer.verifyPinHash('4827', a), false);
    assert.throws(() => posServer.validatePinFormat('1111'), /predecible/);
    assert.throws(() => posServer.validatePinFormat('12'), /entre 4 y 8/);
  });

  await test('admin user creation never resets the password of an existing account', async () => {
    let passwordChanged = false;
    const adminService = fakeDb(db, []);
    adminService.auth = { admin: {
      // La cuenta existente está en la página 2: antes solo se leía la primera.
      listUsers: async ({ page }) => ({ data: { users: page === 1
        ? Array.from({ length: 1000 }, (_, i) => ({ id: `u${i}`, email: `u${i}@x.com` }))
        : [{ id: 'victima', email: 'Victima@Otra.com' }] }, error: null }),
      updateUserById: async () => { passwordChanged = true; return { error: null }; },
      createUser: async () => { throw new Error('no debe crear una cuenta duplicada'); },
    } };
    const route = load('app/api/admin/tenants/[id]/users/route.ts', {
      '@/lib/auth': { requireSuperAdmin: async () => ({ id: 'admin' }) },
      '@/lib/supabase-server': { getSupabaseServiceClient: () => adminService },
    });
    const r = await route.POST(new Request('https://vora.venesoftca.com/api/admin', { method: 'POST',
      body: JSON.stringify({ email: 'victima@otra.com', password: 'otraClave123', name: 'X', role: 'pos_cashier' }) }), { params: { id: 'tA' } });
    assert.equal(r.status, 200);
    const body = await r.json();
    assert.equal(body.user.auth_user_id, 'victima');
    assert.equal(body.reused_existing_account, true);
    assert.equal(passwordChanged, false);
  });
}


async function warehouseMvpTests() {
  const db = {
    tenants: [{ id: 'tA', slug: 'empresa-a', commercial_name: 'Empresa A', commercial_status: 'active' }],
    tenant_memberships: [
      { tenant_id: 'tA', auth_user_id: 'admin-a', role: 'tenant_admin', status: 'active' },
      { tenant_id: 'tA', auth_user_id: 'clerk-a', role: 'wh_clerk', status: 'active' },
    ],
    role_permissions: [
      { role_key: 'wh_clerk', permission: 'stock.transfer', scope: 'tenant' },
      { role_key: 'wh_clerk', permission: 'stock.receive', scope: 'tenant' },
    ],
    tenant_features: [{ tenant_id: 'tA', feature_key: 'warehouse.inventory', enabled: true, contracted: true, config: {} }],
    warehouse_settings: [{ tenant_id: 'tA' }],
    tenant_role_matrix: [],
    warehouse_user_scopes: [{ tenant_id: 'tA', auth_user_id: 'clerk-a', warehouse_id: 'wh-1' }],
  };
  const calls = [];
  const service = fakeDb(db, calls);
  const asUser = (id) => ({
    'server-only': {},
    'next/navigation': { redirect: () => { throw new Error('redirect'); } },
    '@/lib/auth': { requireSession: async () => ({ id, email: `${id}@test.local` }), isSuperAdmin: async () => false, requireSuperAdmin: async () => null },
    '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => service },
  });
  const post = (body) => new Request('https://vora.venesoftca.com/api/test', { method: 'POST', body: JSON.stringify(body) });
  const ctx = { params: { slug: 'empresa-a' } };

  await test('only the company admin can edit the warehouse role matrix', async () => {
    const route = (u) => load('app/api/t/[slug]/warehouse/roles/route.ts', asUser(u));
    const body = { action: 'set_role', role_key: 'wh_clerk', permissions: ['stock.receive'] };
    assert.equal((await route('clerk-a').POST(post(body), ctx)).status, 403);
    calls.length = 0;
    assert.equal((await route('admin-a').POST(post(body), ctx)).status, 200);
    assert.ok(calls.some(([k, t]) => k === 'upsert' && t === 'tenant_role_matrix'));
    assert.equal((await route('admin-a').POST(post({ ...body, permissions: ['pos.sales.create'] }), ctx)).status, 400);
    assert.equal((await route('admin-a').POST(post({ ...body, role_key: 'tenant_admin' }), ctx)).status, 400);
  });

  await test('the tenant role matrix replaces only the warehouse permissions of a role', async () => {
    const access = load('lib/warehouse/access.ts', asUser('clerk-a'));
    db.role_permissions.push({ role_key: 'wh_clerk', permission: 'pos.sales.create', scope: 'tenant' });
    db.tenant_role_matrix.push({ tenant_id: 'tA', role_key: 'wh_clerk', permissions: ['stock.issue'] });
    const perms = await access.resolveRolePermissions(service, 'tA', 'wh_clerk');
    assert.deepEqual(Array.from(perms).sort(), ['pos.sales.create', 'stock.issue']);
    db.tenant_role_matrix.length = 0;
    db.role_permissions.pop();
  });

  await test('a user limited to some warehouses cannot transfer from another one', async () => {
    const route = load('app/api/t/[slug]/warehouse/transfers/route.ts', asUser('clerk-a'));
    calls.length = 0;
    const line = [{ item_id: '00000000-0000-4000-8000-000000000001', quantity: 1 }];
    const key = '00000000-0000-4000-8000-0000000000aa';
    const r = await route.POST(post({ idempotency_key: key, from_warehouse_id: 'wh-2', to_warehouse_id: 'wh-1', lines: line }), ctx);
    assert.equal(r.status, 403);
    assert.equal(calls.filter(([k, fn]) => k === 'rpc' && fn === 'warehouse_ship_transfer').length, 0);
    const ok = await route.POST(post({ idempotency_key: key, from_warehouse_id: 'wh-1', to_warehouse_id: 'wh-2', lines: line }), ctx);
    assert.equal(ok.status, 201);
  });

  await test('anonymous PATCH blocked: app/api/admin/tenants/[id]/config-permissions/route.ts', async () => {
    const response = await load('app/api/admin/tenants/[id]/config-permissions/route.ts', anonymous).PATCH(
      new Request('https://vora.venesoftca.com/api/test', { method: 'PATCH', body: '{"allowed_roles":["tenant_admin"]}' }),
      { params: { id: 'test' } },
    );
    assert.equal(response.status, 403);
  });

  await test('custom config_allowed_roles controls pos.settings.manage and warehouse.configure', async () => {
    const tAuth = load('lib/tenant-api-auth.ts', asUser('clerk-a'));
    const access = load('lib/warehouse/access.ts', asUser('clerk-a'));
    db.tenant_features.push({
      tenant_id: 'tA',
      feature_key: 'crm.dashboard',
      enabled: true,
      contracted: true,
      config: { config_allowed_roles: ['tenant_admin', 'pos_supervisor'] },
    });
    assert.equal(await tAuth.hasTenantPermission({ tenantId: 'tA', userId: 'u1', role: 'pos_supervisor', email: null }, 'pos.settings.manage'), true);
    assert.equal(await tAuth.hasTenantPermission({ tenantId: 'tA', userId: 'u2', role: 'wh_manager', email: null }, 'pos.settings.manage'), false);
    assert.equal(await tAuth.hasTenantPermission({ tenantId: 'tA', userId: 'u3', role: 'tenant_admin', email: null }, 'pos.settings.manage'), true);
    const supPerms = await access.resolveRolePermissions(service, 'tA', 'pos_supervisor');
    const whMgrPerms = await access.resolveRolePermissions(service, 'tA', 'wh_manager');
    assert.equal(supPerms.has('warehouse.configure'), true);
    assert.equal(whMgrPerms.has('warehouse.configure'), false);
    db.tenant_features.pop();
  });

  await test('Pago Movil QR encodes official Suiche 7B format without dashes', async () => {
    const pm = load('lib/pos-pago-movil.ts');
    const { decodeQr } = require('decoder-qr-pago-movil');
    const val = pm.validatePagoMovilConfig({ bank_code: '0102', phone: '0414-1234567', tax_id: '12345678', holder_name: 'Comercio Demo' });
    assert.equal(val.ok, true);
    assert.equal(val.value.phone, '04141234567');
    assert.equal(val.value.tax_id, '12345678');
    const qrPayload = pm.formatPagoMovilQrPayload(val.value, 919.82, 'Comercio Demo');
    assert.ok(qrPayload.includes('?merchantId=0102&origin=app'));
    const decoded = decodeQr(qrPayload);
    assert.equal(decoded.dni, 'V12345678');
    assert.equal(decoded.phone, '584141234567');
    assert.equal(decoded.bank, '0102');
    assert.equal(decoded.amount, '919,82');
  });

  await test('exchange-rate preserves saved pago_movil_config and modules PATCH merges config', async () => {
    const pmDb = {
      tenants: [{ id: 'tP', slug: 'demo-co', commercial_name: 'Demo', commercial_status: 'active' }],
      tenant_memberships: [{ tenant_id: 'tP', auth_user_id: 'admin-p', role: 'tenant_admin', status: 'active' }],
      role_permissions: [
        { role_key: 'crm_client', permission: 'crm.portal.use', scope: 'tenant' },
      ],
      features: [{ key: 'commerce.pos', implementation_status: 'implemented' }],
      tenant_features: [
        {
          tenant_id: 'tP',
          feature_key: 'commerce.pos',
          enabled: true,
          contracted: true,
          config: { catalog_source: 'pos', pago_movil: { bank_code: '0102', bank_name: 'Banco de Venezuela', phone: '04141234567', tax_id: '12345678' } },
        },
      ],
      pos_tenant_settings: [
        { tenant_id: 'tP', active_exchange_rate: 50, max_cashier_discount_percent: 5, allow_partial_payments: true, active_methods: ['efectivo', 'pago_movil'], internal_doc_prefix: 'COMP-INT-' },
      ],
    };
    const calls = [];
    const pmService = fakeDb(pmDb, calls);
    const mocks = {
      'server-only': {},
      '@/lib/auth': { requireSession: async () => ({ id: 'admin-p', email: 'a@demo.co' }), isSuperAdmin: async () => false, requireSuperAdmin: async () => null },
      '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => pmService },
    };
    const exRoute = load('app/api/t/[slug]/pos/exchange-rate/route.ts', mocks);
    const getRes = await exRoute.GET(new NextRequest('https://x/api/test'), { params: { slug: 'demo-co' } });
    assert.equal(getRes.status, 200);
    const getJson = await getRes.json();
    assert.equal(getJson.settings.pago_movil_config.phone, '04141234567');
    assert.equal(getJson.settings.pago_movil_config.tax_id, '12345678');

    const modRoute = load('app/api/t/[slug]/modules/route.ts', mocks);
    const patchRes = await modRoute.PATCH(
      new Request('https://x/api/test', {
        method: 'PATCH',
        body: JSON.stringify({ feature_key: 'commerce.pos', enabled: true, config: { functions: { pos_sales: true } } }),
      }),
      { params: { slug: 'demo-co' } },
    );
    assert.equal(patchRes.status, 200);
    const upsertCall = calls.find(([k, t]) => k === 'upsert' && t === 'tenant_features');
    assert.ok(upsertCall);
    assert.equal(upsertCall[2].config.pago_movil.phone, '04141234567');
    assert.equal(upsertCall[2].config.functions.pos_sales, true);
  });

  await test('scheduled reports are due once per day on their configured day', async () => {
    const rs = load('lib/warehouse/report-schedules.ts', { ...asUser('admin-a'), '@/lib/resend-mail': { sendVoraMail: async () => 'accepted' } });
    // 2026-11-23 es lunes; 12:00 UTC = 08:00 en Caracas.
    const monday = new Date('2026-11-23T12:00:00Z');
    const base = { active: true, last_run_at: null, weekday: null, month_day: null };
    assert.equal(rs.isDue({ ...base, frequency: 'daily' }, monday), true);
    assert.equal(rs.isDue({ ...base, frequency: 'daily', last_run_at: '2026-11-23T11:05:00Z' }, monday), false);
    assert.equal(rs.isDue({ ...base, frequency: 'daily', last_run_at: '2026-11-22T11:05:00Z' }, monday), true);
    assert.equal(rs.isDue({ ...base, frequency: 'weekly', weekday: 1 }, monday), true);
    assert.equal(rs.isDue({ ...base, frequency: 'weekly', weekday: 2 }, monday), false);
    assert.equal(rs.isDue({ ...base, frequency: 'monthly', month_day: 23 }, monday), true);
    assert.equal(rs.isDue({ ...base, frequency: 'daily', active: false }, monday), false);
  });

  await test('the reports cron requires its secret', async () => {
    const route = load('app/api/cron/warehouse-reports/route.ts', { ...asUser('admin-a'), '@/lib/resend-mail': { sendVoraMail: async () => 'accepted' } });
    const prev = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    assert.equal((await route.GET(new Request('https://x/api/cron/warehouse-reports'))).status, 503);
    process.env.CRON_SECRET = 's3cr3t-largo';
    assert.equal((await route.GET(new Request('https://x/api/cron/warehouse-reports', { headers: { authorization: 'Bearer otro' } }))).status, 401);
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  });

  await offlinePosTests();
}

async function offlinePosTests() {
  const { pbkdf2Sync, createHash, createDecipheriv, createHmac } = require('node:crypto');
  const posServer = load('lib/pos/server.ts', { 'server-only': {} });
  const pinHash = posServer.hashPin('4826');
  const cashierPinHash = posServer.hashPin('7391');

  const supBundle = posServer.createOfflinePinBundle({
    pin: '4826',
    tenantId: 'tA',
    userId: 'super-a',
    pinHash,
  });
  const cashierBundle = posServer.createOfflinePinBundle({
    pin: '7391',
    tenantId: 'tA',
    userId: 'cajero-a',
    pinHash: cashierPinHash,
  });

  await test('offline PIN bundle decrypts signing key only with the real PIN', async () => {
    const derived = pbkdf2Sync('4826', Buffer.from(supBundle.salt, 'base64'), supBundle.iterations, 32, 'sha256');
    assert.equal(createHash('sha256').update(derived).digest('hex'), supBundle.verifier_hash);
    const rawEnc = Buffer.from(supBundle.encrypted_key, 'base64');
    const ciphertext = rawEnc.subarray(0, rawEnc.length - 16);
    const tag = rawEnc.subarray(rawEnc.length - 16);
    const decipher = createDecipheriv('aes-256-gcm', derived, Buffer.from(supBundle.iv, 'base64'));
    decipher.setAuthTag(tag);
    const signingKey = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    assert.equal(signingKey.length, 32);

    const wrongDerived = pbkdf2Sync('9999', Buffer.from(supBundle.salt, 'base64'), supBundle.iterations, 32, 'sha256');
    assert.notEqual(createHash('sha256').update(wrongDerived).digest('hex'), supBundle.verifier_hash);
  });

  const db = {
    tenants: [{ id: 'tA', slug: 'empresa-a', commercial_name: 'Empresa A', commercial_status: 'active' }],
    tenant_memberships: [
      { tenant_id: 'tA', auth_user_id: 'cajero-a', role: 'pos_cashier', status: 'active' },
      { tenant_id: 'tA', auth_user_id: 'super-a', role: 'pos_supervisor', status: 'active' },
    ],
    role_permissions: [
      { role_key: 'pos_cashier', permission: 'pos.sales.create', scope: 'tenant' },
      { role_key: 'pos_cashier', permission: 'pos.cash.open', scope: 'tenant' },
      { role_key: 'pos_supervisor', permission: 'pos.sales.create', scope: 'tenant' },
      { role_key: 'pos_supervisor', permission: 'pos.refunds.approve', scope: 'tenant' },
      { role_key: 'pos_supervisor', permission: 'pos.sales.discount.override', scope: 'tenant' },
    ],
    tenant_features: [
      { tenant_id: 'tA', feature_key: 'commerce.pos', enabled: true, contracted: true, config: { catalog_source: 'pos' } },
    ],
    pos_tenant_settings: [
      { tenant_id: 'tA', active_exchange_rate: 40, max_cashier_discount_percent: 5, allow_partial_payments: true,
        active_methods: ['efectivo', 'pago_movil', 'tarjeta', 'cashea'], internal_doc_prefix: 'COMP-INT-' },
    ],
    pos_products: [
      { id: 'prod-a', tenant_id: 'tA', sku: 'CAF-1', name: 'Café', price_usd: 10, tax_rate_percent: 16, is_service: false, status: 'disponible' },
    ],
    pos_shifts: [
      { id: 'turno-1', tenant_id: 'tA', branch_id: 'br-1', register_id: 'reg-1', cashier_user_id: 'cajero-a', status: 'abierto' },
    ],
    pos_staff_pins: [
      { tenant_id: 'tA', auth_user_id: 'super-a', pin_hash: pinHash, offline_bundle: supBundle, failed_attempts: 0, locked_until: null },
      { tenant_id: 'tA', auth_user_id: 'cajero-a', pin_hash: cashierPinHash, offline_bundle: cashierBundle, failed_attempts: 0, locked_until: null },
    ],
    pos_sales: [
      { id: 'venta-a', tenant_id: 'tA', branch_id: 'br-1', sale_number: 'VTA-0000001', created_at: '2026-11-21', metadata: {} },
    ],
  };

  const calls = [];
  const service = fakeDb(db, calls, {
    pos_record_sale: { data: { sale_id: 'venta-a', replay: false }, error: null },
    pos_record_return: { data: { return_id: 'dev-1' }, error: null },
  });
  const asUser = (id) => ({
    'server-only': {},
    'next/navigation': { redirect: () => { throw new Error('redirect'); } },
    '@/lib/auth': { requireSession: async () => ({ id, email: `${id}@test.local` }), isSuperAdmin: async () => false, requireSuperAdmin: async () => null },
    '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => service },
  });
  const ctx = { params: { slug: 'empresa-a' } };
  const post = (body) => new NextRequest('https://vora.venesoftca.com/api/test', { method: 'POST', body: JSON.stringify(body) });

  const decryptSigningKey = (bundle, pin) => {
    const derived = pbkdf2Sync(pin, Buffer.from(bundle.salt, 'base64'), bundle.iterations, 32, 'sha256');
    const rawEnc = Buffer.from(bundle.encrypted_key, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', derived, Buffer.from(bundle.iv, 'base64'));
    decipher.setAuthTag(rawEnc.subarray(rawEnc.length - 16));
    return Buffer.concat([decipher.update(rawEnc.subarray(0, rawEnc.length - 16)), decipher.final()]);
  };

  await test('offline supervisor proof authorizes discount override on sync, while forged proof is rejected', async () => {
    const salesRoute = load('app/api/t/[slug]/pos/sales/route.ts', asUser('cajero-a'));
    const supKey = decryptSigningKey(supBundle, '4826');
    const idemp = 'sale-off-1';
    const validProof = createHmac('sha256', supKey).update(`supervisor:tA:super-a:discount_override:${idemp}`).digest('hex');

    calls.length = 0;
    const badRes = await salesRoute.POST(
      post({
        idempotency_key: idemp,
        shift_id: 'turno-1',
        lines: [{ productId: 'prod-a', quantity: 1, discountPercent: 50 }],
        payments: [],
        offline_discount_auth: { supervisor_id: 'super-a', proof: '0'.repeat(64), reason: 'forged' },
      }),
      ctx,
    );
    assert.equal(badRes.status, 403);
    assert.equal(rpcCallsFrom(calls, 'pos_record_sale').length, 0);

    calls.length = 0;
    const okRes = await salesRoute.POST(
      post({
        idempotency_key: idemp,
        shift_id: 'turno-1',
        lines: [{ productId: 'prod-a', quantity: 1, discountPercent: 50 }],
        payments: [],
        offline_discount_auth: { supervisor_id: 'super-a', proof: validProof, reason: 'promo offline', authorized_at: '2026-11-26T12:00:00Z' },
      }),
      ctx,
    );
    assert.equal(okRes.status, 200);
    assert.equal(rpcCallsFrom(calls, 'pos_record_sale').length, 1);
  });

  await test('cashier offline PIN proof cannot authorize supervisor return, while supervisor offline proof succeeds', async () => {
    const returnsRoute = load('app/api/t/[slug]/pos/returns/route.ts', asUser('cajero-a'));
    const cashierKey = decryptSigningKey(cashierBundle, '7391');
    const supKey = decryptSigningKey(supBundle, '4826');
    const retKey = 'ret-off-1';

    const cashierProof = createHmac('sha256', cashierKey).update(`supervisor:tA:cajero-a:sale_return:${retKey}`).digest('hex');
    const rBad = await returnsRoute.POST(
      post({
        idempotency_key: retKey,
        original_sale_id: 'VTA-0000001',
        shift_id: 'turno-1',
        return_type: 'devolucion_parcial',
        reason: 'cliente',
        refund_method: 'efectivo_usd',
        lines: [],
        offline_supervisor_auth: { supervisor_id: 'cajero-a', proof: cashierProof },
      }),
      ctx,
    );
    assert.equal(rBad.status, 403);

    const supProof = createHmac('sha256', supKey).update(`supervisor:tA:super-a:sale_return:${retKey}`).digest('hex');
    calls.length = 0;
    const rOk = await returnsRoute.POST(
      post({
        idempotency_key: retKey,
        original_sale_id: 'VTA-0000001',
        shift_id: 'turno-1',
        return_type: 'devolucion_parcial',
        reason: 'cliente',
        refund_method: 'efectivo_usd',
        lines: [],
        offline_supervisor_auth: { supervisor_id: 'super-a', proof: supProof, authorized_at: '2026-11-26T12:05:00Z' },
      }),
      ctx,
    );
    assert.equal(rOk.status, 200);
    assert.equal(rpcCallsFrom(calls, 'pos_record_return')[0][2].p_return.approved_by, 'super-a');
  });

  await test('offline operator proof attributes p_actor to the switched cashier on sync', async () => {
    // Sesión HTTP pertenece a super-a, pero la venta offline la firmó cajero-a con su PIN
    const salesRoute = load('app/api/t/[slug]/pos/sales/route.ts', asUser('super-a'));
    const cashierKey = decryptSigningKey(cashierBundle, '7391');
    const idemp = 'sale-op-switch-1';
    const opProof = createHmac('sha256', cashierKey).update(`operator:tA:cajero-a:sale:${idemp}`).digest('hex');

    calls.length = 0;
    const r = await salesRoute.POST(
      post({
        idempotency_key: idemp,
        shift_id: 'turno-1',
        lines: [{ productId: 'prod-a', quantity: 1 }],
        payments: [],
        offline_operator_auth: { operator_id: 'cajero-a', proof: opProof },
      }),
      ctx,
    );
    assert.equal(r.status, 200);
    assert.equal(rpcCallsFrom(calls, 'pos_record_sale')[0][2].p_actor, 'cajero-a');
  });

  await test('service worker /sw.js bypasses tenant subdomain rewriting', async () => {
    const mw = load('middleware.ts', { '@supabase/ssr': { createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) } }).middleware;
    const r = await mw(new NextRequest('https://pepito.vora.venesoftca.com/sw.js'));
    assert.equal(r.headers.get('x-middleware-next'), '1');
  });

  await test('signed vora_session cookie allows tenant route without Supabase auth and blocks cross-tenant/forged', async () => {
    const mw = load('middleware.ts', { '@supabase/ssr': { createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) } }).middleware;
    const tsMod = load('lib/tenant-session.ts', { 'next/headers': { cookies: () => ({ get: () => undefined }) } });
    const pepitoToken = tsMod.createTenantSessionToken({
      userId: 'u1', email: 'cajero@pepito.test', name: 'Cajero', role: 'pos_cashier', tenantId: 't1', slug: 'pepito',
    });
    const okRes = await mw(new NextRequest('https://vora.venesoftca.com/t/pepito/pos', {
      headers: { cookie: `${tsMod.getTenantCookieName('pepito')}=${pepitoToken}` },
    }));
    assert.equal(okRes.headers.get('x-middleware-next'), '1');

    const crossRes = await mw(new NextRequest('https://vora.venesoftca.com/t/otra/pos', {
      headers: { cookie: `${tsMod.getTenantCookieName('pepito')}=${pepitoToken}` },
    }));
    assert.equal(crossRes.status, 307);
    assert.equal(new URL(crossRes.headers.get('location')).pathname, '/t/otra/login');

    const forgedRes = await mw(new NextRequest('https://vora.venesoftca.com/t/pepito/pos', {
      headers: { cookie: `${tsMod.getTenantCookieName('pepito')}=fake.payload` },
    }));
    assert.equal(forgedRes.status, 307);
    assert.equal(new URL(forgedRes.headers.get('location')).pathname, '/t/pepito/login');
  });

  await moduleIsolationTests();
}

async function moduleIsolationTests() {
  const posServer = load('lib/pos/server.ts', { 'server-only': {} });
  const whPinHash = posServer.hashPin('5913');
  const modRoles = load('lib/role-modules.ts');

  await test('role-modules policy restricts POS submodules and cross-module visibility cleanly', async () => {
    assert.equal(modRoles.isFullCrossModuleRole('tenant_admin'), true);
    assert.equal(modRoles.isFullCrossModuleRole('pos_store_admin'), false);
    assert.equal(modRoles.isFullCrossModuleRole('wh_manager'), false);
    assert.equal(modRoles.canAccessModule('pos_cashier', 'warehouse'), false);
    assert.equal(modRoles.canAccessModule('wh_manager', 'pos'), false);
    assert.equal(modRoles.canAccessModule('member', 'pos'), false);
    assert.equal(modRoles.canAccessModule('member', 'warehouse'), false);
    assert.equal(modRoles.canAccessTenantFeature('member', 'commerce.pos'), false);
    assert.equal(modRoles.canAccessTenantFeature('member', 'crm.customers'), true);

    const allOn = () => true;
    const cashierCan = (p) => ['pos.sales.create', 'pos.payments.register', 'pos.cash.open', 'pos.cash.close'].includes(p);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-01', role: 'pos_cashier', can: cashierCan, isFuncActive: allOn }), true);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-16', role: 'pos_cashier', can: cashierCan, isFuncActive: allOn }), false);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-19', role: 'pos_cashier', can: cashierCan, isFuncActive: allOn }), false);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-17', role: 'pos_cashier', can: cashierCan, isFuncActive: allOn }), false);

    const supCan = (p) => cashierCan(p) || p === 'pos.reports.view' || p === 'pos.refunds.approve';
    assert.equal(modRoles.canAccessPosView({ view: 'POS-16', role: 'pos_supervisor', can: supCan, isFuncActive: allOn }), true);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-19', role: 'pos_supervisor', can: supCan, isFuncActive: allOn }), true);

    const audCan = (p) => p === 'pos.reports.view';
    assert.equal(modRoles.canAccessPosView({ view: 'POS-01', role: 'pos_auditor', can: audCan, isFuncActive: allOn }), false);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-13', role: 'pos_auditor', can: audCan, isFuncActive: allOn }), true);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-16', role: 'pos_auditor', can: audCan, isFuncActive: allOn }), true);
    assert.equal(modRoles.canAccessPosView({ view: 'POS-19', role: 'pos_auditor', can: audCan, isFuncActive: allOn }), false);
  });

  const db = {
    tenants: [
      { id: 'tA', slug: 'empresa-a', commercial_name: 'Empresa A', commercial_status: 'active', technical_status: 'ready' },
    ],
    tenant_memberships: [
      { tenant_id: 'tA', auth_user_id: 'admin-a', role: 'tenant_admin', status: 'active', created_at: '2026-11-01' },
      { tenant_id: 'tA', auth_user_id: 'cajero-a', role: 'pos_cashier', status: 'active', created_at: '2026-11-02' },
      { tenant_id: 'tA', auth_user_id: 'auditor-a', role: 'pos_auditor', status: 'active', created_at: '2026-11-03' },
      { tenant_id: 'tA', auth_user_id: 'wh-a', role: 'wh_manager', status: 'active', created_at: '2026-11-04' },
      { tenant_id: 'tA', auth_user_id: 'member-a', role: 'member', status: 'active', created_at: '2026-11-05' },
      { tenant_id: 'tA', auth_user_id: 'crm-adv-a', role: 'crm_advisor', status: 'active', created_at: '2026-11-06' },
      { tenant_id: 'tA', auth_user_id: 'crm-client-a', role: 'crm_client', status: 'active', created_at: '2026-11-07' },
    ],
    role_permissions: [
      { role_key: 'pos_cashier', permission: 'pos.sales.create', scope: 'tenant' },
      { role_key: 'pos_auditor', permission: 'pos.reports.view', scope: 'tenant' },
      { role_key: 'wh_manager', permission: 'catalog.create', scope: 'tenant' },
      { role_key: 'wh_manager', permission: 'warehouse.configure', scope: 'tenant' },
      { role_key: 'crm_advisor', permission: 'crm.dashboard.view', scope: 'tenant' },
      { role_key: 'crm_advisor', permission: 'crm.customers.view', scope: 'tenant' },
      { role_key: 'crm_client', permission: 'crm.portal.use', scope: 'tenant' },
    ],
    tenant_role_matrix: [],
    features: [
      {
        key: 'crm.suite',
        implementation_status: 'implemented',
        available_functions: [
          { key: 'crm_dashboard', default_enabled: true },
          { key: 'crm_sales', default_enabled: true },
          { key: 'crm_settings', default_enabled: true },
          { key: 'crm_client_portal', default_enabled: false },
        ],
      },
    ],
    tenant_features: [
      { tenant_id: 'tA', feature_key: 'commerce.pos', enabled: true, contracted: true, config: {} },
      { tenant_id: 'tA', feature_key: 'warehouse.inventory', enabled: true, contracted: true, config: {} },
      { tenant_id: 'tA', feature_key: 'crm.suite', enabled: true, contracted: true, config: { functions: { crm_client_portal: true } } },
      { tenant_id: 'tA', feature_key: 'crm.customers', enabled: true, contracted: true, config: {} },
    ],
    crm_settings: [{ tenant_id: 'tA', catalog_source: 'warehouse', advisor_metrics_visibility: 'self_only' }],
    warehouse_settings: [{ tenant_id: 'tA' }],
    warehouse_warehouses: [{ id: 'wh-1', tenant_id: 'tA', name: 'Principal', code: 'PRINCIPAL' }],
    warehouse_balances: [],
    pos_staff_pins: [
      { tenant_id: 'tA', auth_user_id: 'wh-a', pin_hash: whPinHash, failed_attempts: 0, locked_until: null },
    ],
    pos_tenant_settings: [
      { tenant_id: 'tA', active_exchange_rate: 40, max_cashier_discount_percent: 5, allow_partial_payments: true, active_methods: ['efectivo'], internal_doc_prefix: 'COMP-INT-' },
    ],
  };

  const service = fakeDb(db, []);
  const tsMod = load('lib/tenant-session.ts', { 'next/headers': { cookies: () => ({ get: () => undefined }) } });
  const asRoleUser = (userId, role) => {
    const token = tsMod.createTenantSessionToken({
      userId,
      email: `${userId}@test.local`,
      name: userId,
      role,
      tenantId: 'tA',
      slug: 'empresa-a',
    });
    const cookieName = tsMod.getTenantCookieName('empresa-a');
    return {
      'server-only': {},
      'next/headers': { cookies: () => ({ get: (name) => (name === cookieName ? { value: token } : undefined) }) },
      'next/navigation': { redirect: (to) => { throw new Error(`REDIRECT:${to}`); } },
      '@/lib/auth': { requireSession: async () => ({ id: userId, email: `${userId}@test.local` }), isSuperAdmin: async () => false, requireSuperAdmin: async () => null },
      '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => service },
    };
  };

  const ctx = { params: { slug: 'empresa-a' } };
  const getReq = () => new NextRequest('https://vora.venesoftca.com/api/test');
  const postReq = (b) => new NextRequest('https://vora.venesoftca.com/api/test', { method: 'POST', body: JSON.stringify(b) });

  await test('cross-module API requests are blocked with 403 across POS and Warehouse', async () => {
    assert.equal((await load('app/api/t/[slug]/pos/features/route.ts', asRoleUser('wh-a', 'wh_manager')).GET(getReq(), ctx)).status, 403);
    assert.equal((await load('app/api/t/[slug]/pos/features/route.ts', asRoleUser('member-a', 'member')).GET(getReq(), ctx)).status, 403);
    assert.equal((await load('app/api/t/[slug]/pos/features/route.ts', asRoleUser('cajero-a', 'pos_cashier')).GET(getReq(), ctx)).status, 200);
    assert.equal((await load('app/api/t/[slug]/warehouse/stock/route.ts', asRoleUser('cajero-a', 'pos_cashier')).GET(getReq(), ctx)).status, 403);
    assert.equal((await load('app/api/t/[slug]/warehouse/stock/route.ts', asRoleUser('member-a', 'member')).GET(getReq(), ctx)).status, 403);
    assert.equal((await load('app/api/t/[slug]/warehouse/stock/route.ts', asRoleUser('wh-a', 'wh_manager')).GET(getReq(), ctx)).status, 200);
    assert.equal((await load('app/api/t/[slug]/warehouse/stock/route.ts', asRoleUser('admin-a', 'tenant_admin')).GET(getReq(), ctx)).status, 200);
  });

  await test('POS operator lists exclude wh_* and member and reject PIN switching to wh_*', async () => {
    const usersRes = await load('app/api/t/[slug]/pos/users/route.ts', asRoleUser('cajero-a', 'pos_cashier')).GET(getReq(), ctx);
    assert.equal(usersRes.status, 200);
    const usersBody = await usersRes.json();
    const userIds = usersBody.users.map((u) => u.id);
    assert.deepEqual(userIds.sort(), ['admin-a', 'auditor-a', 'cajero-a']);

    const bundleRes = await load('app/api/t/[slug]/pos/offline-bundle/route.ts', asRoleUser('cajero-a', 'pos_cashier')).GET(getReq(), ctx);
    assert.equal(bundleRes.status, 200);
    const bundleBody = await bundleRes.json();
    assert.deepEqual(bundleBody.operators.map((o) => o.id).sort(), ['admin-a', 'auditor-a', 'cajero-a']);

    const switchRes = await load('app/api/t/[slug]/pos/switch-operator/route.ts', asRoleUser('cajero-a', 'pos_cashier')).POST(
      postReq({ userId: 'wh-a', pin: '5913' }),
      ctx,
    );
    assert.equal(switchRes.status, 403);
  });

  await test('page guards redirect cross-module visits to the caller home module', async () => {
    const whAccessCashier = load('lib/warehouse/access.ts', asRoleUser('cajero-a', 'pos_cashier'));
    await assert.rejects(() => whAccessCashier.requireWarehousePage('empresa-a'), /REDIRECT:\/t\/empresa-a\/pos$/);

    const whAccessMember = load('lib/warehouse/access.ts', asRoleUser('member-a', 'member'));
    await assert.rejects(() => whAccessMember.requireWarehousePage('empresa-a'), /REDIRECT:\/t\/empresa-a$/);

    const tAccessCashier = load('lib/tenant-access.ts', asRoleUser('cajero-a', 'pos_cashier'));
    await assert.rejects(() => tAccessCashier.requireTenantFeature('empresa-a', 'crm.customers'), /REDIRECT:\/t\/empresa-a\/pos$/);

    const tAccessWh = load('lib/tenant-access.ts', asRoleUser('wh-a', 'wh_manager'));
    await assert.rejects(() => tAccessWh.requireTenantFeature('empresa-a', 'crm.customers'), /REDIRECT:\/t\/empresa-a\/warehouse$/);

    const crmAccessCashier = load('lib/crm/access.ts', asRoleUser('cajero-a', 'pos_cashier'));
    await assert.rejects(() => crmAccessCashier.requireCrmPage('empresa-a'), /REDIRECT:\/t\/empresa-a\/pos$/);

    const crmAccessClient = load('lib/crm/access.ts', asRoleUser('crm-client-a', 'crm_client'));
    await assert.rejects(() => crmAccessClient.requireCrmPage('empresa-a'), /REDIRECT:\/t\/empresa-a\/crm\/portal$/);
  });

  await test('CRM APIs enforce cross-module isolation, per-function toggles, and module config validation', async () => {
    assert.equal((await load('app/api/t/[slug]/crm/features/route.ts', asRoleUser('cajero-a', 'pos_cashier')).GET(getReq(), ctx)).status, 403);
    assert.equal((await load('app/api/t/[slug]/crm/features/route.ts', asRoleUser('wh-a', 'wh_manager')).GET(getReq(), ctx)).status, 403);
    assert.equal((await load('app/api/t/[slug]/pos/features/route.ts', asRoleUser('crm-adv-a', 'crm_advisor')).GET(getReq(), ctx)).status, 403);
    assert.equal((await load('app/api/t/[slug]/warehouse/stock/route.ts', asRoleUser('crm-adv-a', 'crm_advisor')).GET(getReq(), ctx)).status, 403);

    const advFeaturesRes = await load('app/api/t/[slug]/crm/features/route.ts', asRoleUser('crm-adv-a', 'crm_advisor')).GET(getReq(), ctx);
    assert.equal(advFeaturesRes.status, 200);
    const advSettingsRes = await load('app/api/t/[slug]/crm/settings/route.ts', asRoleUser('crm-adv-a', 'crm_advisor')).GET(getReq(), ctx);
    assert.equal(advSettingsRes.status, 403);
    const adminSettingsRes = await load('app/api/t/[slug]/crm/settings/route.ts', asRoleUser('admin-a', 'tenant_admin')).GET(getReq(), ctx);
    assert.equal(adminSettingsRes.status, 200);

    const modRoute = load('app/api/t/[slug]/modules/route.ts', asRoleUser('admin-a', 'tenant_admin'));
    const badFnRes = await modRoute.PATCH(
      new Request('https://vora.venesoftca.com/api/test', {
        method: 'PATCH',
        body: JSON.stringify({ feature_key: 'crm.suite', enabled: true, config: { functions: { unknown_fn: true } } }),
      }),
      ctx,
    );
    assert.equal(badFnRes.status, 400);

    const crmRow = db.tenant_features.find((f) => f.feature_key === 'crm.suite');
    crmRow.config = { functions: { crm_settings: false, crm_client_portal: true } };
    const disabledFnRes = await load('app/api/t/[slug]/crm/settings/route.ts', asRoleUser('admin-a', 'tenant_admin')).GET(getReq(), ctx);
    assert.equal(disabledFnRes.status, 403);

    crmRow.enabled = false;
    const crmAccessInactive = load('lib/crm/access.ts', asRoleUser('admin-a', 'tenant_admin'));
    await assert.rejects(() => crmAccessInactive.requireCrmPage('empresa-a'), /REDIRECT:\/t\/empresa-a\/crm\/inactive\?reason=inactive$/);
  });

  await test('CRM Phase 4 connects POS sales, Warehouse catalog, automation rules, and RFM segments cleanly', async () => {
    const fiftyDaysAgo = new Date(Date.now() - 50 * 86_400_000).toISOString();
    const p4Calls = [];
    const p4Db = {
      tenants: [{ id: 'tA', slug: 'empresa-a', commercial_name: 'Empresa A', commercial_status: 'active', technical_status: 'ready' }],
      tenant_memberships: [
        { tenant_id: 'tA', auth_user_id: 'admin-a', role: 'tenant_admin', status: 'active' },
        { tenant_id: 'tA', auth_user_id: 'crm-adv-a', role: 'crm_advisor', status: 'active' },
      ],
      role_permissions: [
        { role_key: 'crm_advisor', permission: 'crm.products.manage', scope: 'tenant' },
        { role_key: 'crm_advisor', permission: 'crm.tasks.manage', scope: 'tenant' },
        { role_key: 'crm_advisor', permission: 'crm.segments.view', scope: 'tenant' },
        { role_key: 'crm_advisor', permission: 'crm.customers.view', scope: 'tenant' },
      ],
      tenant_role_matrix: [],
      tenant_features: [
        { tenant_id: 'tA', feature_key: 'warehouse.inventory', enabled: true, contracted: true, config: {} },
        {
          tenant_id: 'tA',
          feature_key: 'crm.suite',
          enabled: true,
          contracted: true,
          config: { functions: { crm_customer_export: false, crm_automation_followups: true, crm_products: true, crm_tasks: true, crm_segments: true } },
        },
      ],
      crm_settings: [{
        tenant_id: 'tA',
        catalog_source: 'warehouse',
        automation_repurchase_45d: true,
        automation_fair_leads_72h: true,
        allow_export_import: true,
        advisor_metrics_visibility: 'global',
        excluded_products_access_policy: 'admins_only',
        excluded_products_allowed_users: [],
      }],
      warehouse_items: [
        { id: 'wh-item-1', tenant_id: 'tA', sku: 'VELA-01', name: 'Vela Vainilla', track_stock: true, price_usd: 25, tax_rate: 16, min_stock: 5, status: 'active', warehouse_categories: { name: 'Velas' }, warehouse_units: { symbol: 'und' }, warehouse_balances: [{ on_hand: 15, reserved: 3 }] },
      ],
      crm_product_rules: [
        { tenant_id: 'tA', source_type: 'warehouse', source_id: 'wh-item-1', custom_price: null, discount_percent: 20, is_excluded: false },
      ],
      crm_customers: [
        { id: 'cust-1', tenant_id: 'tA', name: 'Ana Gómez', origin: 'pos', purchases_count: 3, total_spent: 240, last_purchase_date: fiftyDaysAgo, favorite_product: 'Vela Vainilla', assigned_advisor_name: 'Asesor 1' },
      ],
      crm_tasks: [],
      crm_fair_submissions: [],
    };
    const p4Service = fakeDb(p4Db, p4Calls);
    const p4Mocks = (userId, role) => ({
      ...asRoleUser(userId, role),
      '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => p4Service },
    });

    // 1. Warehouse catalog bridge calculates live stock (15 - 3 = 12) and CRM 20% discount ($25 -> $20)
    const prodRoute = load('app/api/t/[slug]/crm/products/route.ts', p4Mocks('crm-adv-a', 'crm_advisor'));
    const prodRes = await prodRoute.GET(getReq(), ctx);
    assert.equal(prodRes.status, 200);
    const prodBody = await prodRes.json();
    assert.equal(prodBody.source, 'warehouse');
    assert.equal(prodBody.items[0].available_stock, 12);
    assert.equal(prodBody.items[0].effective_price_usd, 20);

    // 2. Advisor cannot exclude product when policy is admins_only
    const exclRes = await prodRoute.PATCH(
      postReq({ source_type: 'warehouse', source_id: 'wh-item-1', discount_percent: 10, is_excluded: true }),
      ctx,
    );
    // Note: PATCH method via Request
    assert.equal(exclRes.status, 403);

    // 3. Disabled crm_customer_export blocks export with 403
    const expRes = await load('app/api/t/[slug]/crm/customers/export/route.ts', p4Mocks('admin-a', 'tenant_admin')).GET(getReq(), ctx);
    assert.equal(expRes.status, 403);

    // 4. Automation run creates 45d repurchase task from customer synced with purchase 50d ago
    const autoRes = await load('app/api/t/[slug]/crm/automation/run/route.ts', p4Mocks('crm-adv-a', 'crm_advisor')).POST(postReq({}), ctx);
    assert.equal(autoRes.status, 200);
    const autoBody = await autoRes.json();
    assert.equal(autoBody.tasksCreated, 1);
    assert.ok(p4Calls.some(([k, t]) => k === 'insert' && t === 'crm_tasks'));

    // 5. Segments RFM calculates en_riesgo for 50d customer
    const segRes = await load('app/api/t/[slug]/crm/segments/route.ts', p4Mocks('crm-adv-a', 'crm_advisor')).GET(getReq(), ctx);
    assert.equal(segRes.status, 200);
    const segBody = await segRes.json();
    assert.equal(segBody.customers[0].rfm_segment, 'en_riesgo');
    assert.equal(segBody.customers[0].inactivity_bucket, '45d');

    // 6. POS sale -> CRM sync writes crm_customers, crm_deals (won, pos), and crm_orders (pos)
    const posSyncMod = load('lib/crm/pos-sync.ts', { 'server-only': {} });
    await posSyncMod.syncPosSaleToCrm(p4Service, 'tA', {
      id: 'sale-pos-99',
      sale_number: 'VTA-0000099',
      commercial_status: 'confirmada',
      total_usd: 58,
      created_at: '2026-12-07T10:00:00Z',
      customer: { id: 'pos-c-1', document_type: 'V', document_number: '19283746', legal_name: 'Carlos Pérez', phone: '04141112233', total_purchases_count: 1, total_purchases_usd: 58 },
      lines: [{ product_id: 'wh-item-1', sku_snapshot: 'VELA-01', name_snapshot: 'Vela Vainilla', quantity: 2, unit_price_usd: 25, line_total_usd: 50 }],
    });
    assert.ok(p4Calls.some(([k, t]) => k === 'insert' && t === 'crm_customers'));
    assert.ok(p4Calls.some(([k, t, v]) => k === 'insert' && t === 'crm_deals' && v.channel === 'pos' && v.stage === 'won'));
    assert.ok(p4Calls.some(([k, t, v]) => k === 'upsert' && t === 'crm_orders' && v.channel === 'pos' && v.order_number === 'POS-VTA-0000099'));
  });

  await test('CRM Phase 5 covers recurring orders, predictive, campaigns gating, QR public capture, and webhooks', async () => {
    const { createHmac } = require('node:crypto');
    const sixtyDaysAgo = new Date(Date.now() - 60 * 86_400_000).toISOString();
    const p5Calls = [];
    const p5Db = {
      tenants: [{ id: 'tA', slug: 'empresa-a', commercial_name: 'Empresa A', commercial_status: 'active' }],
      tenant_memberships: [
        { tenant_id: 'tA', auth_user_id: 'admin-a', role: 'tenant_admin', status: 'active' },
      ],
      role_permissions: [
        { role_key: 'crm_client', permission: 'crm.portal.use', scope: 'tenant' },
      ],
      tenant_role_matrix: [],
      tenant_features: [
        {
          tenant_id: 'tA',
          feature_key: 'crm.suite',
          enabled: true,
          contracted: true,
          config: {
            functions: {
              crm_auto_orders: true,
              crm_predictive: true,
              crm_campaigns: true,
              crm_email_channel: false,
              crm_capture_fairs: true,
              crm_shopify_sync: true,
              crm_conversations: true,
            },
          },
        },
      ],
      crm_settings: [{ tenant_id: 'tA', catalog_source: 'warehouse', fair_access_policy: 'open', advisor_metrics_visibility: 'global' }],
      crm_customers: [
        { id: 'c-1', tenant_id: 'tA', name: 'Lucía', email: 'lucia@test.local', phone: '0414123', origin: 'shopify', purchases_count: 2, total_spent: 120, last_purchase_date: sixtyDaysAgo, consent: true },
      ],
      crm_orders: [
        { id: 'o-1', tenant_id: 'tA', customer_id: 'c-1', status: 'entregado', created_at: new Date(Date.now() - 95 * 86_400_000).toISOString() },
        { id: 'o-2', tenant_id: 'tA', customer_id: 'c-1', status: 'entregado', created_at: sixtyDaysAgo },
      ],
      crm_recurring_orders: [
        { id: 'rec-1', tenant_id: 'tA', customer_id: 'c-1', customer_name: 'Lucía', product_id: 'p-1', product_name: 'Vela', quantity: 2, unit_price: 20, frequency_days: 30, status: 'active' },
      ],
      crm_campaigns: [
        { id: '00000000-0000-4000-8000-0000000000c1', tenant_id: 'tA', name: 'Promo Email', channel: 'email', segment_filter: { segment: 'all' }, message_template: 'Hola {{nombre}}' },
      ],
      crm_integrations: [
        { tenant_id: 'tA', shopify_enabled: true, shopify_store_domain: 'tienda.myshopify.com', shopify_webhook_secret: 'shpss_test', whatsapp_enabled: true, whatsapp_verify_token: 'wa_verify_123' },
      ],
    };
    const p5Service = fakeDb(p5Db, p5Calls);
    const p5Mocks = {
      ...asRoleUser('admin-a', 'tenant_admin'),
      '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => p5Service },
      '@/lib/resend-mail': { sendVoraMail: async () => 'accepted' },
    };

    // 1. Recurring order execution writes won deal, recurrente order, and updates next_execution_date
    const execRes = await load('app/api/t/[slug]/crm/auto-orders/[id]/route.ts', p5Mocks).POST(postReq({}), { params: { slug: 'empresa-a', id: 'rec-1' } });
    assert.equal(execRes.status, 200);
    assert.ok(p5Calls.some(([k, t, v]) => k === 'insert' && t === 'crm_orders' && v.channel === 'recurrente'));
    assert.ok(p5Calls.some(([k, t, v]) => k === 'insert' && t === 'crm_deals' && v.stage === 'won'));

    // 2. Predictive computes empirical 35d cycle and high urgency (60d ago > 35d cycle)
    const predRes = await load('app/api/t/[slug]/crm/predictive/route.ts', p5Mocks).GET(getReq(), ctx);
    assert.equal(predRes.status, 200);
    const predBody = await predRes.json();
    assert.equal(predBody.predictions[0].avg_cycle_days, 35);
    assert.equal(predBody.predictions[0].urgency, 'alta');

    // 3. Campaign dispatch blocks email when crm_email_channel is false
    const campRes = await load('app/api/t/[slug]/crm/campaigns/route.ts', p5Mocks).POST(
      postReq({ action: 'dispatch', campaign_id: '00000000-0000-4000-8000-0000000000c1' }),
      ctx,
    );
    assert.equal(campRes.status, 403);

    // 4. Shopify webhook verifies HMAC signature
    const shopifyRoute = load('app/api/webhooks/shopify/route.ts', p5Mocks);
    const bodyStr = JSON.stringify({ id: 9991, name: '#1001', total_price: '45.00', currency: 'USD', email: 'lucia@test.local', line_items: [] });
    const badWh = await shopifyRoute.POST(new Request('https://vora.venesoftca.com/api/webhooks/shopify', {
      method: 'POST',
      headers: { 'x-shopify-shop-domain': 'tienda.myshopify.com', 'x-shopify-hmac-sha256': 'bad' },
      body: bodyStr,
    }));
    assert.equal(badWh.status, 401);
    const validHmac = createHmac('sha256', 'shpss_test').update(bodyStr, 'utf8').digest('base64');
    const goodWh = await shopifyRoute.POST(new Request('https://vora.venesoftca.com/api/webhooks/shopify', {
      method: 'POST',
      headers: { 'x-shopify-shop-domain': 'tienda.myshopify.com', 'x-shopify-hmac-sha256': validHmac },
      body: bodyStr,
    }));
    assert.equal(goodWh.status, 200);

    // 5. WhatsApp webhook challenge validates verify_token
    const waRoute = load('app/api/integrations/whatsapp/webhook/route.ts', p5Mocks);
    const badWa = await waRoute.GET(new NextRequest('https://vora.venesoftca.com/api/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=ch1'));
    assert.equal(badWa.status, 403);
    const goodWa = await waRoute.GET(new NextRequest('https://vora.venesoftca.com/api/integrations/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=wa_verify_123&hub.challenge=ch1'));
    assert.equal(goodWa.status, 200);
    assert.equal(await goodWa.text(), 'ch1');

    // 6. Public QR registration creates lead + customer
    const pubReg = load('app/api/public/registro/[slug]/route.ts', p5Mocks);
    const regRes = await pubReg.POST(postReq({ first_name: 'Sofía', phone: '04149998877', fair_name: 'Feria Caracas' }), ctx);
    assert.equal(regRes.status, 201);
    assert.ok(p5Calls.some(([k, t]) => k === 'insert' && t === 'crm_fair_submissions'));

    // 7. Subdomain /registro/<slug> stays reachable publicly and blocks cross-tenant slug
    const anonMw = load('middleware.ts', { '@supabase/ssr': { createServerClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) } }).middleware;
    const mwReg = await anonMw(new NextRequest('https://empresa-a.vora.venesoftca.com/registro/empresa-a'));
    assert.equal(mwReg.headers.get('x-middleware-next'), '1');
    const mwRegCross = await anonMw(new NextRequest('https://empresa-a.vora.venesoftca.com/registro/otra'));
    assert.equal(mwRegCross.status, 403);
    const mwApiRegCross = await anonMw(new NextRequest('https://empresa-a.vora.venesoftca.com/api/public/registro/otra', { method: 'POST', body: '{}' }));
    assert.equal(mwApiRegCross.status, 403);

    // 8. Orders POST writes crm_orders and returns 201
    const ordRes = await load('app/api/t/[slug]/crm/orders/route.ts', p5Mocks).POST(
      postReq({ channel: 'directo', status: 'pendiente', total_amount: 85 }),
      ctx,
    );
    assert.equal(ordRes.status, 201);
    assert.ok(p5Calls.some(([k, t, v]) => k === 'insert' && t === 'crm_orders' && v.total_amount === 85));

    // 9. Integrations GET masks secrets and PATCH ignores blank secrets
    p5Db.crm_integrations = [
      {
        tenant_id: 'tA',
        shopify_enabled: true,
        shopify_store_domain: 'tienda.myshopify.com',
        shopify_access_token: 'shpat_secret',
        shopify_webhook_secret: 'shpss_test',
        siigo_enabled: true,
        siigo_access_key: 'siigo_key',
        whatsapp_enabled: true,
        whatsapp_access_token: 'wa_secret',
        whatsapp_verify_token: 'wa_verify_123',
      },
    ];
    const intRoute = load('app/api/t/[slug]/crm/integrations/route.ts', p5Mocks);
    const intGet = await intRoute.GET(getReq(), ctx);
    assert.equal(intGet.status, 200);
    const intBody = await intGet.json();
    assert.equal(intBody.integrations.has_shopify_token, true);
    assert.equal(intBody.integrations.shopify_access_token, undefined);
    assert.equal(intBody.integrations.whatsapp_access_token, undefined);

    const patchReq = (b) => new NextRequest('https://vora.venesoftca.com/api/test', { method: 'PATCH', body: JSON.stringify(b) });
    const intPatch = await intRoute.PATCH(patchReq({ shopify_store_domain: 'nueva.myshopify.com', shopify_access_token: '' }), ctx);
    assert.equal(intPatch.status, 200);
    assert.ok(p5Calls.some(([k, t, v]) => k === 'upsert' && t === 'crm_integrations' && v.shopify_access_token === undefined));

    // 10. crm_advisor cannot access integrations
    const advMocks = {
      ...asRoleUser('adv-a', 'crm_advisor'),
      '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => p5Service },
    };
    p5Db.tenant_memberships.push({ tenant_id: 'tA', auth_user_id: 'adv-a', role: 'crm_advisor', status: 'active' });
    assert.equal((await load('app/api/t/[slug]/crm/integrations/route.ts', advMocks).GET(getReq(), ctx)).status, 403);

    // 11. Portal self-service requires crm_client_portal enabled and works for crm_client
    p5Db.tenant_memberships.push({ tenant_id: 'tA', auth_user_id: 'client-a', role: 'crm_client', status: 'active' });
    const clientMocks = {
      ...asRoleUser('client-a', 'crm_client'),
      '@/lib/supabase-server': { getSupabaseServerClient: () => ({}), getSupabaseServiceClient: () => p5Service },
    };
    const portalRoute = load('app/api/t/[slug]/crm/portal/route.ts', clientMocks);
    assert.equal((await portalRoute.GET(getReq(), ctx)).status, 403);
    p5Db.tenant_features[0].config.functions.crm_client_portal = true;
    p5Db.warehouse_items = [];
    p5Db.pos_products = [];
    assert.equal((await portalRoute.GET(getReq(), ctx)).status, 200);
  });

  await test('Phase 6 legacy CRM routes redirect to /t/[slug]/crm/*', async () => {
    const legacyRedirects = [
      ['customers', '/t/pepito/crm/customers'],
      ['sales', '/t/pepito/crm/sales'],
      ['tasks', '/t/pepito/crm/tasks'],
      ['segments', '/t/pepito/crm/segments'],
      ['orders', '/t/pepito/crm/orders'],
      ['capture', '/t/pepito/crm/capture'],
      ['products', '/t/pepito/crm/products'],
      ['conversations', '/t/pepito/crm/conversations'],
      ['campaigns', '/t/pepito/crm/campaigns'],
      ['predictive', '/t/pepito/crm/predictive'],
      ['shopify', '/t/pepito/crm/integrations'],
      ['siigo', '/t/pepito/crm/integrations'],
      ['store', '/t/pepito/crm/integrations'],
    ];
    for (const [legacy, expected] of legacyRedirects) {
      let target = null;
      const page = load(`app/t/[slug]/${legacy}/page.tsx`, {
        'next/navigation': {
          redirect: (to) => {
            target = to;
            throw new Error(`NEXT_REDIRECT;${to}`);
          },
        },
      }).default;
      assert.throws(() => page({ params: { slug: 'pepito' } }), /NEXT_REDIRECT/);
      assert.equal(target, expected);
    }
  });
}

function rpcCallsFrom(calls, fn) {
  return calls.filter(([k, name]) => k === 'rpc' && name === fn);
}

main().catch(e=>{console.error(e);process.exitCode=1;});

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

function fixture({ profile, error, cookie = true, pathname = '/dashboard' } = {}) {
  const auth = { isAuthenticated: true, isLoading: false };
  const calls = { cleared: 0, routes: [], authenticated: [] };
  let effect;
  const mocks = {
    react: { ...React, useEffect: fn => { effect = fn; } },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'next/navigation': { usePathname: () => pathname, useRouter: () => ({ push: route => calls.routes.push(route) }) },
    '@/lib/features/auth/authSlice': { setAuthenticated: value => ({type:'authenticated',value}), setLoading: value => ({type:'loading',value}) },
    '@/lib/features/auth/adminRoles': { isBackOfficeRole: role => ['admin','super_admin','marketer'].includes(role), isMarketerRole: role => role==='marketer' },
    '@/lib/features/profile/profileApi': { useGetCurrentUserProfileQuery: () => ({ data: profile, error, isFetching: false, isUninitialized: false, refetch() {} }) },
    '@/lib/hooks': { useAppSelector: fn => fn({auth}), useAppDispatch: () => action => {
      if(action.type==='authenticated'){auth.isAuthenticated=action.value;auth.isLoading=false;calls.authenticated.push(action.value);}
      else auth.isLoading=action.value;
    } },
    '@/lib/utils/apiErrors': { getApiErrorStatus: value => value?.status },
    '@/app/components/navigation/NavigationLoader': { beginNavigation() {} },
    '@/lib/utils/cookies': { clearAuthTokens: () => calls.cleared++, isAuthenticated: () => cookie },
  };
  const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../app/components/auth/AuthGuard.tsx'),'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true},
  }).outputText;
  const module={exports:{}};
  new Function('require','module','exports',code)(name=>{if(!Object.hasOwn(mocks,name))throw Error(name);return mocks[name];},module,module.exports);
  const render=()=>renderToStaticMarkup(React.createElement(module.exports.AuthGuard,null,'PRIVATE_WORKSPACE'));
  return {render,commit:()=>effect(),calls};
}

test('cookies alone cannot expose a private workspace before the profile is verified',()=>{
  const f=fixture();assert.doesNotMatch(f.render(),/PRIVATE_WORKSPACE/);f.commit();
  assert.ok(!f.calls.authenticated.includes(true));assert.equal(f.calls.cleared,0);
});
for(const status of [500,'FETCH_ERROR','TIMEOUT_ERROR']) test(`profile failure ${status} hides private data but preserves the recoverable session`,()=>{
  const f=fixture({profile:{user:{role:'admin'}},error:{status}});
  assert.doesNotMatch(f.render(),/PRIVATE_WORKSPACE/);f.commit();
  assert.ok(!f.calls.authenticated.includes(true));assert.equal(f.calls.cleared,0);
  assert.match(f.render(),/Réessayer/);
});
for(const status of [401,403]) test(`profile denial ${status} clears the session and routes to login`,()=>{
  const f=fixture({error:{status}});assert.doesNotMatch(f.render(),/PRIVATE_WORKSPACE/);f.commit();
  assert.equal(f.calls.cleared,1);assert.deepEqual(f.calls.routes,['/login']);
});
test('malformed profile cannot throw or authorize the workspace',()=>{
  const f=fixture({profile:{}});assert.doesNotMatch(f.render(),/PRIVATE_WORKSPACE/);f.commit();
  assert.ok(!f.calls.authenticated.includes(true));
});
test('verified administrator retains workspace access',()=>{
  const f=fixture({profile:{user:{role:'admin'}}});f.render();f.commit();
  assert.match(f.render(),/PRIVATE_WORKSPACE/);assert.deepEqual(f.calls.authenticated,[true]);
});
test('public login remains accessible without cookies',()=>{
  const f=fixture({cookie:false,pathname:'/login'});f.render();f.commit();assert.match(f.render(),/PRIVATE_WORKSPACE/);
});

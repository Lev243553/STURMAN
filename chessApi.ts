// Shared API helper for chess modules. Kept separate so the page remains isolated.
export async function api(path:string, init:RequestInit={}) {
  const base=(import.meta.env.VITE_API_URL||'').replace(/\/$/,'');
  const response=await fetch(base+path,{...init,headers:{'Content-Type':'application/json',...(init.headers||{})}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.detail||data.message||`HTTP ${response.status}`);
  return data;
}

import { mkdirSync, readFileSync } from 'node:fs'
import { buildSeed, config, freezeClock, launch, parseArgs, seedStorage } from './lib.mjs'
const { flags: args } = parseArgs()
const cfg = config(args), base = cfg.base, out = cfg.out + '/shots', only = args.scenes ? args.scenes.split(',') : null
const VP = { phone:{width:390,height:844,deviceScaleFactor:2,hasTouch:true,isMobile:true}, small:{width:360,height:640,deviceScaleFactor:2,hasTouch:true,isMobile:true}, tablet:{width:768,height:1024,deviceScaleFactor:1,hasTouch:true,isMobile:true}, desktop:{width:1440,height:900,deviceScaleFactor:1} }
const vpName = args.vp || 'phone'
if (!VP[vpName]) throw new Error(`unknown --vp=${vpName}; use ${Object.keys(VP).join(', ')}`)
mkdirSync(out,{recursive:true})
const seed = args.seed ? JSON.parse(readFileSync(args.seed,'utf8')) : buildSeed({ today: cfg.today })
if (args.effort) seed.effort = args.effort
const b = await launch(args)
const errors=[]
async function ctx(state,{noart=false}={}){
  const {width,height,...rest}=VP[vpName]; const c = await b.newContext({ viewport:{width,height}, ...rest, reducedMotion:'reduce', serviceWorkers:'block', timezoneId:'UTC' })
  if (noart) await c.route(/\.(gif|png|jpe?g|webp)(\?|$)/i, r=>r.abort())
  await seedStorage(c, state)
  await freezeClock(c, cfg.today)
  const p = await c.newPage()
  p.on('pageerror',e=>errors.push(`pageerror: ${e.message}`))
  p.on('console',m=>{ if(m.type()==='error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`console: ${m.text()}`) })
  return {c,p}
}
const go = async (p,h,wait=500)=>{ await p.goto(base+'#'+h); await p.waitForTimeout(wait) }
const snap = async (p,name,full=true)=>{ await p.waitForTimeout(args.settle?+args.settle:350); await p.screenshot({ path:`${out}/${vpName}-${name}.png`, fullPage:full }); console.log('  ',`${out}/${vpName}-${name}.png`) }
const tap = async (p,name,wait=500)=>{ await p.getByRole('button',{name}).first().click(); await p.waitForTimeout(wait) }
const shut = async p=>{ await p.keyboard.press('Escape'); await p.waitForTimeout(300) }
const copy = ()=>JSON.parse(JSON.stringify(seed))
const start = async p=>{ await go(p,'/home',800); await tap(p,/^Start workout/); const save = p.getByRole('button',{name:/^Save (&|and) start workout/}); if (await save.count()) await save.click(); await p.waitForTimeout(1300) }
const scenes = {
  async home(){ const {c,p}=await ctx(seed); await go(p,'/home',900); await snap(p,'home',false); await c.close() },
  async empty(){ const {c,p}=await ctx({}); for (const [n,r] of [['home-empty','/home'],['plan-empty','/plan'],['stats-empty','/stats'],['start-empty','/workout']]) { await go(p,r,700); await snap(p,n) } await c.close() },
  async rest(){ const s=copy(); s.week={}; const {c,p}=await ctx(s); await go(p,'/home',900); await snap(p,'home-rest',false); await c.close() },
  async plan(){ const {c,p}=await ctx(seed); for (const [n,r] of [['plan','/plan'],['routines','/plan/routines'],['routine','/plan/r/push'],['history','/history']]) { await go(p,r,900); await snap(p,n) } await tap(p,/^Calendar/); await snap(p,'sheet-calendar',false); await c.close() },
  async stats(){ const {c,p}=await ctx(seed); for (const [n,r] of [['lifts','/stats'],['weight','/stats?tab=weight'],['stats','/stats?tab=muscles']]) { await go(p,r,1200); await snap(p,n); await snap(p,n+'-fold',false) } await tap(p,/^Sets /); await snap(p,'sheet-show',false); await c.close() },
  async library(){ const {c,p}=await ctx(seed); await go(p,'/library',1400); await snap(p,'library',false); await go(p,'/library?group=Chest',1200); await snap(p,'library-group',false); await tap(p,'barbell bench press',900); await snap(p,'exercise',false); await tap(p,'How to do it',1200); await snap(p,'sheet-howto',false); await c.close() },
  async settings(){ const {c,p}=await ctx(seed); await go(p,'/settings',500); await snap(p,'settings'); await c.close() },
  async variants(){ const v=copy(); v.effort='rir'
    v.routines.push({id:'mix',name:'Upper Body Hypertrophy',icon:'arm',ex:[{id:'0025',sets:3,reps:8,weight:60,sg:'a'},{id:'0027',sets:3,reps:8,weight:50,sg:'a'},{id:'0662',sets:3,reps:12,weight:0},{id:'3544',sets:3,mode:'time',sec:45,weight:0,bodyweight:true},{id:'3672',sets:1,min:20,speed:9}]}); for (const d of Object.keys(v.week)) v.week[d]='mix'
    const {c,p}=await ctx(v); await go(p,'/home',800); await snap(p,'long-name',false); await start(p); await snap(p,'superset',false)
    for (const [i,n] of [[1,'bw'],[2,'timed'],[3,'cardio']]) { await p.getByRole('group',{name:'Exercises in this workout'}).getByRole('button').nth(i).click(); await p.waitForTimeout(700); await snap(p,'set-'+n,false) }
    await c.close() },
  async noart(){ const {c,p}=await ctx(seed,{noart:true}); await go(p,'/home',900); await snap(p,'noart-home',false); await go(p,'/library?group=Chest',1400); await snap(p,'noart-library',false); await start(p); await snap(p,'noart-workout',false); await c.close() },
  async workout(){ const {c,p}=await ctx(seed); await start(p); await snap(p,'workout',false)
    await tap(p,/^Set 1 of/); await snap(p,'sheet-sets',false); await shut(p)
    await tap(p,'Edit exercise'); await snap(p,'sheet-edit',false); await shut(p)
    await tap(p,'Log set',1300); await snap(p,'workout-rest',false); await tap(p,'Skip rest',1300)
    await tap(p,/^Exercise 1 of/); await snap(p,'sheet-overview',false)
    await tap(p,'Finish workout'); await snap(p,'finish-confirm',false)
    await p.getByRole('alertdialog').getByRole('button',{name:/Finish/}).first().click(); await p.waitForTimeout(900); await snap(p,'finish'); await c.close() },
}
for (const [k,f] of Object.entries(scenes)) { if (only && !only.includes(k)) continue; console.log(k); try { await f() } catch(e){ console.log('  SCENE FAILED',k,String(e).slice(0,300)); errors.push(`${k}: ${String(e).slice(0,300)}`) } }
await b.close()
console.log(errors.length? 'ERRORS:\n'+errors.join('\n') : 'no page errors')

const C=require('../frontend/bci-core.js'),assert=require('assert');
function run(state,sec){const sim=C.makeSim(7);sim.set(state);const ch=C.CH.map(()=>C.makeChain(50)),buf=C.CH.map(()=>[]);
 for(let i=0;i<C.FS*sec;i++){const s=sim.next();s.forEach((v,c)=>buf[c].push(C.runChain(ch[c],v)))}
 const o=[];for(let e=C.FS*12;e<=buf[0].length-256;e+=62)o.push(C.analyse(buf.map(b=>b.slice(e-256,e))));return o}
const P=C.psd(Array.from({length:256},(_,i)=>20*Math.sin(2*Math.PI*10*i/C.FS)));assert(C.bandPower(P,8,12)>160,'10 Hz 20uV sine ~200 uV^2');
const R=run('relaxed',40),F=run('focused',40),N=run('neutral',40);
console.log('engagement relaxed/neutral/focused',C.avg(R.map(o=>o.eng)).toFixed(2),C.avg(N.map(o=>o.eng)).toFixed(2),C.avg(F.map(o=>o.eng)).toFixed(2));
assert(C.avg(F.map(o=>o.eng))>3*C.avg(R.map(o=>o.eng)));
const L=run('left',50).map(o=>o.mi),Rt=run('right',50).map(o=>o.mi),mod=C.trainMI(L.slice(0,25),Rt.slice(0,25));
const aL=L.slice(25).filter(f=>C.decodeMI(mod,f).label==='LEFT hand').length/L.slice(25).length,aR=Rt.slice(25).filter(f=>C.decodeMI(mod,f).label==='RIGHT hand').length/Rt.slice(25).length;
console.log('MI held-out accuracy L',aL.toFixed(2),'R',aR.toFixed(2),'separability',mod.sep.toFixed(1));assert(aL>.8&&aR>.8);
const sim=C.makeSim(3),ch=C.CH.map(()=>C.makeChain(50)),buf=C.CH.map(()=>[]),bd=C.makeBlink(70);let n=0;
for(let i=0;i<C.FS*60;i++){sim.next().forEach((v,c)=>buf[c].push(C.runChain(ch[c],v)));if(i>300&&i%12===0&&bd(buf.map(b=>b.slice(-250)),i*4))n++}
console.log('blinks in 60 s',n);assert(n>8&&n<30);console.log('ALL CORE TESTS PASSED');
